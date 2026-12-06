namespace $ {

	function stat_convert(stat: ReturnType<typeof $node.fs.statSync>): null | $mol_file_stat {
		
		if( !stat ) return null
		
		let type: $mol_file_type | undefined
		if (stat.isDirectory()) type = 'dir'
		if (stat.isFile()) type = 'file'
		if (stat.isSymbolicLink()) type = 'link'

		if (! type) return $mol_fail( new Error(`Unsupported file type`) )

		return {
			type, 
			size: Number(stat.size),
			atime: stat.atime,
			mtime: stat.mtime,
			mtimeMs: stat.mtimeMs,
			ctime: stat.ctime
		}
	}

	export function $mol_file_node_buffer_normalize(buf: Buffer< ArrayBuffer >): Uint8Array< ArrayBuffer > {
		return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)
	}

	export class $mol_file_node extends $mol_file {

		static relative<This extends typeof $mol_file>(this: This, path : string ) {
			return this.absolute<This>( $node.path.resolve( this.base, path ).replace( /\\/g , '/' ) )
		}

		protected watcher_error_count = 0

		protected watcher_error(error: Error & { code?: string }) {
			// что б не заспамить лог, логируем только первый error, счетчик обнуляется при успешном рестарте вотчера
			if ( this.watcher_error_count === 0) {
				error.message += '\n' + this.path()
				this.$.$mol_fail_log(error)
				this.watcher_error_count++
			}

			return this.watcher_reset_timer()
		}

		protected watcher_reset_timer() {
			return new $mol_after_timeout(this.watcher_timeout(), $mol_wire_async(() => this.watcher(null)))
		}

		protected watcher_timeout() { return 10_000 }

		@ $mol_mem
		override watcher(reset?: null): null | { destructor(): void } {
			// watcher запускается только на папках из-за вызова через parent
			const host = this.constructor as typeof $mol_file_base
			const path = this.path()
			const root = this.root()

			// Если папки/файла нет, watch упадет с ENOENT
			// Если папку удалить и тут же создать, watch умрет молча, перестанет посылать события
			// поэтому трекать надо версию
			try { this.version() } catch (e) {
				if ($mol_promise_like(e)) $mol_fail_hidden(e)
			}

			let watcher

			try {
				// Между exists и watch файл может удалиться, в любом случае надо обрабатывать ENOENT
				watcher = $node.fs.watch( path )
				this.watcher_error_count = 0
			} catch (error: any) {
				if ( ! (error instanceof Error) ) error = new Error('Unknown watch error',  {cause: error})
				// если папки нет - просто ничего не вотчим, когда появится - сменится version
				// Для root ENOENT = перезапуск вотчера, т.к. никто ему version не сбросит
				if (! root && error.code === 'ENOENT') return super.watcher()

				// Если root или создание упало с другой ошибкой
				// В фоне пытаемся с таймаутом ресетить вотчер
				// если вотчер перестали удерживать - таймер уничтожится
				return this.watcher_error(error)
			}

			// если ранее вотчер упал, то после перезапуска, т.к. могли произойти изменения,
			// надо вызвать reset и сбросить дочерние, unknown - сбросит и path каждый его sub
			if (reset === null) host.changed_add('unknown', path)

			watcher.on('change', (type: 'change' | 'rename', name) => {
				name = name?.toString() ?? ''
				// windows: снять namespaced-форму, иначе resolve вернёт её как есть и relative()
				// приклеит \\?\C:\… к base. \\?\UNC\ нельзя срезать целиком — останется UNC\srv\share,
				// а \\?\Volume{…}/GLOBALROOT не срезаем вовсе, чтоб не получить фантом внутри проекта
				if( $node.path.sep === '\\' ) name = name
					.replace( /^[\\\/]*\?[\\\/]UNC[\\\/]/i, '\\\\' )
					.replace( /^[\\\/]*\?[\\\/](?=[a-zA-Z]:[\\\/])/, '' )

		  		// windows может в некоторых версиях node вернуть абсолютный путь в name
				let full_path = $node.path.isAbsolute(name) ? name : $node.path.join(path, name)
				if( $node.path.sep === '\\' ) full_path = full_path.replace( /\\/g, '/' )
				full_path = full_path.replace(/\/$/, '')

				// за root никто не наблюдает, сброс version рута, если что-то похожее на самопереименование
				// т.к. точно самопереименование не определить, то full_path тоже добавляем в changed далее
				// Если для всех тут делать сброс, то будут лишние reset-ы у parent, если папка внутри поменялась с таким же именем
				if (type === 'rename' && root && name === this.name()) {
					host.changed_add(type, path)
				}

				// mv a/b a/b1
				// a.watcher: rename "b" , rename "b1"
				// b.watcher: rename "b", ловит собственное переименование перед смертью
				// Собственное не отличить от не собственного, любое с name считаем не собственным,
				// промах допускаем, parent отработает, кроме root, для него выше логика отработает
				//
				// name === '' в macOS kqueue, нельзя отличить собственное переименование и дочерние между собой
				// 'unknown' передаем во flush, что б отресетил все дочерние тоже, если это директория, там дальше разберутся
				host.changed_add(! name ? 'unknown' : type, full_path)
			})

			let error_timer: undefined | $mol_after_timeout

			watcher.on('error', (error: Error & { code?: string }) => {
				// В винде может асинхронно прийти error, в том числе и ENOENT
				if (error.code === 'ENOENT') {
					// в случае ENOENT - сразу же ресетим себя,
					// version точно поменяется, т.к. файл был (watcher запустился же), а теперь нет
					// watcher перевычислится
					host.changed_add('rename', path)
					return
				}
				// В остальных ошибках версия может остаться той же, поэтому создаем таймер с перезапуском watcher
				// который отменится, если отписались от watcher
				error_timer = error_timer ?? this.watcher_error(error)
			})

			return { destructor() {
				error_timer?.destructor()
				watcher.close()
			} }
		}

		@ $mol_action
		protected override info( path: string ) {
			try {
				return stat_convert($node.fs.statSync(path))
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
