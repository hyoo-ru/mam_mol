namespace $ {

	export function $mol_file_node_stat_convert(stat: ReturnType<typeof $node.fs.statSync>): null | $mol_file_stat {
		
		if( !stat ) return null
		
		let type: $mol_file_type | undefined
		if (stat.isDirectory()) type = 'dir'
		if (stat.isFile()) type = 'file'
		if (stat.isSymbolicLink()) type = 'link'

		if (! type) return $mol_fail( new Error(`Unsupported file type`, { cause: { stat } }) )

		return {
			type, 
			size: stat.size,
			// на FAT32 mtimeMs — это счётчик с дискретностью 2с !
			modified: stat.mtimeMs,
			// на FAT32 birthtimeMs — это счётчик с дискретностью 10/100 мс
			created: stat.birthtimeMs || stat.ctimeMs,
		}
	}

	export function $mol_file_node_buffer_normalize(buf: Buffer< ArrayBuffer >): Uint8Array< ArrayBuffer > {
		return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)
	}

	export class $mol_file_node extends $mol_file {

		static relative<This extends typeof $mol_file>(this: This, path : string ) {
			return this.absolute<This>( $node.path.resolve( this.base, path ).replace( /\\/g , '/' ) )
		}

		// reset = null - безусловно пересоздаем watcher
		@ $mol_mem
		override watcher(reset?: null): null | { created: number | bigint, destructor(): void } {
			// watcher запускается только на папках из-за вызова через parent
			// не бросает exception
			const host = this.constructor as typeof $mol_file_base
			const path = this.path()
			const root = this.root()

			const prev = $mol_wire_probe(() => this.watcher())

			let watcher
			let created = 0 as number | bigint

			try {
				// вотчер надо менять при переименовании папки
				// пересоздание вотчера на каждое изменение stat не желательно, т.к. приведет к сбросу stat дочерних папок
				// смена mtime - не значит, что вотчер надо пересоздавать
				// смена версии != переименование, т.к. она может смениться по событию от вотчера, когда на диске не поменялось (плохая фс)
				//
				// если явно не передали reset = null, переименование детектится по смене birthtimeMs в stat
				const stat = this.stat(reset)
				// если не нашли, делаем поведение как при watch ниже, что б реюзать логику в catch
				if (! stat) throw Object.assign(new Error('Not found'), { code: 'ENOENT' } )

				created = stat.created

				// если reset - null, то точно надо пересоздавать вотчер, т.к. ресет от события самопереименования
				// если created === 0 - ФС не отдаёт время создания (procfs, FUSE, NFS, ядро без statx), тоже надо пересоздавать
				// стараемся лишний раз не пересоздавать watcher, что б stat не сбрасывался у множества детей
				if (reset === undefined && created && prev?.created === created) return prev

				watcher = $node.fs.watch( path )
			} catch (error: any) {
				error.message += '\n' + this.path()
				if (root || error.code !== 'ENOENT') this.$.$mol_fail_log(error)

				// для рута при ошибке - навсегда мертвый watcher
				// юзер увидит ошибку в консоли и сам перезапустит
				//
				// для не рута, a/b: a.watcher -> flush -> b.reset() -> b.stat(null) -> вотчер перевычислится
				return super.watcher()
			}

			const state = { created, destructor: () => watcher.close() }

			watcher.on('change', (type: 'change' | 'rename', name) => {
				name = name?.toString() ?? ''
				// windows: снять namespaced-форму, иначе resolve вернёт её как есть и relative()
				// приклеит \\?\C:\… к base. \\?\UNC\ нельзя срезать целиком — останется UNC\srv\share,
				// а \\?\Volume{…}/GLOBALROOT не срезаем вовсе, чтоб не получить фантом внутри проекта
				if( $node.path.sep === '\\' ) name = name
					.replace( /^[\\\/]*\?[\\\/]UNC[\\\/]/i, '\\\\' )
					.replace( /^[\\\/]*\?[\\\/](?=[a-zA-Z]:[\\\/])/, '' )
					.replace( /\\/g, '/' )

				name = name.replace(/\/$/, '')

				// если name === '', нельзя отличить собственное переименование и дочерние между собой
				// 'unknown' передаем во flush, что б отресетил все дочерние тоже, если это директория, там дальше разберутся
				if (! name) return host.changed_add('unknown', path)

				// windows может в некоторых версиях node вернуть абсолютный путь в name
				const full_path = $node.path.isAbsolute(name) ? name : path + '/' + name

				host.changed_add(type, full_path)
			})

			watcher.on('error', (error: Error & { code?: string }) => {
				error.message += '\n' + this.path()
				if (error.code !== 'ENOENT' || root) this.$.$mol_fail_log(error)
				const name = this.name()
				// base name добавляем, что б было как change выше с full_path в change
				// в flush такие случаи - возможное самопереименование со сбросом watch
				host.changed_add('rename', ! name ? path : path + '/' + name)
			})

			return state
		}

		@ $mol_action
		protected override info( path: string ) {
			try {
				return $mol_file_node_stat_convert($node.fs.statSync(path))
			} catch( error: any ) {
				if (this.$.$mol_fail_catch(error)) {
					if (error.code === 'ENOENT') return null
					if (error.code === 'EPERM') return null
					error.message += '\n' + path
					this.$.$mol_fail_hidden(error)
				}
			}
			return null
		}

		@ $mol_action
		protected override ensure() {
			const path = this.path()
			try {
				$node.fs.mkdirSync( path, { recursive: true } )
				return null
			} catch( e: any ) {
				if (this.$.$mol_fail_catch(e)) {
					if (e.code === 'EEXIST') return null
					e.message += '\n' + path
					this.$.$mol_fail_hidden(e)
				}
			}

		}

		@ $mol_action
		protected override copy(to: string) {
			$node.fs.copyFileSync(this.path(), to)
		}
		
		@ $mol_action
		protected override drop() {
			$node.fs.unlinkSync( this.path() )
		}

		@ $mol_action
		protected override read() {
			const path = this.path()

			try {
				return $mol_file_node_buffer_normalize($node.fs.readFileSync( path ) as Buffer< ArrayBuffer >)
			} catch( error: any ) {
				if (! $mol_promise_like(error)) {
					error.message += '\n' + path
				}

				$mol_fail_hidden( error )
			}
		}

		@ $mol_action
		protected override write(buffer: Uint8Array< ArrayBuffer >) {
			const path = this.path()

			try {

				$node.fs.writeFileSync( path, buffer )

			} catch( error: any ) {
				if (this.$.$mol_fail_catch(error)) {
					error.message += '\n' + path
				}
				return this.$.$mol_fail_hidden( error )
			}

		}

		protected override kids() {
			const path = this.path()

			try {
				const kids = $node.fs.readdirSync( path )
					.filter( name => !/^\.+$/.test( name ) )
					.map( name => this.resolve( name ) )

				return kids
			} catch( e: any ) {
				if (this.$.$mol_fail_catch(e)) {
					if (e.code === 'ENOENT') return []
					e.message += '\n' + path
				}
				$mol_fail_hidden(e)
			}
		}
		
		override resolve( path : string ) {
			return ( this.constructor as typeof $mol_file )
				.relative( $node.path.join( this.path() , path ) ) as this
		}
		
		override relate( base = ( this.constructor as typeof $mol_file ).relative( '.' )) {
			return $node.path.relative( base.path() , this.path() ).replace( /\\/g , '/' )
		}

		@ $mol_mem_key
		override readable(opts: { start?: number, end?: number }) {
			const { Readable } = $node['node:stream'] as typeof import('node:stream')
			const stream = $node.fs.createReadStream(this.path(), {
				flags: 'r',
				autoClose: true,
				start: opts?.start,
				end: opts?.end,
				encoding: 'binary',
			})

			return Readable.toWeb(stream) as ReadableStream<Uint8Array<ArrayBuffer>>
		}

		@ $mol_mem
		override writable(opts?: { start?: number }) {
			const { Writable } = $node['node:stream'] as typeof import('node:stream')
			const stream = $node.fs.createWriteStream(this.path(), {
				flags: 'w+',
				autoClose: true,
				start: opts?.start,
				encoding: 'binary',
			})

			return Writable.toWeb(stream) as WritableStream<Uint8Array<ArrayBuffer>>
		}

	}


	$.$mol_file = $mol_file_node
}
