namespace $ {

	function version_make(time: number | bigint = Date.now()) {
		return time.toString( 36 ).toUpperCase()
	}

	function safe<Result>(cb: () => Result) {
		try { return cb() } catch (error) {
			if ($mol_fail_catch(error)) $mol_fail_log(error)
		}
	}

	type Change_type = 'change' | 'rename' | 'unknown'

	export class $mol_file_base extends $mol_object {
		
		@ $mol_mem_key
		static absolute<This extends typeof $mol_file_base>(this: This, path : string ) {
			return this.make<typeof $mol_file_base>({
				path : $mol_const( path )
			}) as InstanceType< This >
		}

		static relative<This extends typeof $mol_file_base>(this: This, path : string ) : InstanceType<This> {
			throw new Error( 'Not implemented yet' )
		}
		
		static base = ''
		
		path() {
			return '.'
		}
		
		parent() {
			return this.resolve( '..' )
		}

		@ $mol_action
		exists_cut() { return this.exists() }

		protected root() {
			const path = this.path()
			const base = (this.constructor as typeof $mol_file_base).base

			// Если путь выше или равен base или если parent такойже как и this - считаем это корнем
			return base.startsWith(path) || this == this.parent()
		}

		@ $mol_mem
		protected stat(next? : $mol_file_stat | null, virt?: 'virt') {
			const path = this.path()

			// Отслеживать проверку наличия родительской папки не стоит до корня диска, только до root
			// a/b
			// rm -rf a; mkdir a # watcher пересоздался, у детей сбросился stat
			// новый вотчер - всегда сброс stat у дочерних
			if (! this.root()) this.parent().watcher()

			if( virt ) return next ?? null
			if (next) return next

			return this.info(path)
		}

		protected static changed = new Map<$mol_file_base, Change_type>

		protected static frame = null as null | undefined | $mol_after_timeout
		protected static watching = true

		// type: 'unknown' - надо отресетить path и все его дочерние, т.к. вотчер точно не смог определить
		// path - полный путь к измененной папке, всегда с unix слешами, на конце слеша нет
		protected static changed_add(type: Change_type, path: string) {
			const file = this.relative( path )
			// add (change): добавился файл - у parent надо обновить список sub, если он был заюзан
			// change, unlink (rename): обновился или удалился файл - ресетим
			// addDir (change), добавилась папка, у parent обновляем список директорий в sub
			// дочерние ресетим

			// unlinkDir (rename), удалилась папка, ресетим ее
			// stat у всех дочерних обновится сам, т.к. связан с parent.version()

			let next_type = this.changed.get(file) ?? type
			// приоритет: change < rename < unknown
			// нельзя затереть тип с высшим приоритетом, если уже был записан в changed
			if (next_type === 'change' && type !== 'change') next_type = type
			if (next_type === 'rename' && type === 'unknown') next_type = type
			this.changed.set(file, next_type)

			if (! this.watching) return

			// Если каждый watch_debounce приходит хотя бы одно сообщение от вотчера,
			// то flush никогда не выполнится, игнорим этот случай
			//
			// Однако, если тут сделать throttle и просто каждый 500 мс флашить - будут лишние рефреши,
			// например, когда большой проект пулится внешней (внутренние вызовы юзают unwatched и в них нет такой проблемы)
			// командой из гита и не консистентен
			// Бандл будет пытаться пересобираться, в браузере будут рефреши и ошибки от сборки
			this.frame?.destructor()
			this.frame = new this.$.$mol_after_timeout(this.watch_debounce(), () => {
				if (! this.watching) return
				this.watching = false
				$mol_wire_async(this).flush()
			} )
		}

		/**
		 * Должно быть больше, чем время между событиями от вотчера при записи внешним процессом.
		 * Иначе запуск ресетов паралельно с изменением может привести к неконсистентности.
		 */
		static watch_debounce() { return 500 }

		@ $mol_action
		static flush() {
			// Пока flush работает, вотчер сюда не заходит, но может добавлять новые изменения
			// на каждом перезапуске они применятся
			// Пока run выполняется, изменения накапливаются, в конце run вызывается flush
			// Пока применяются изменения, run должен ожидать конца flush

			const resub = new Set<$mol_file_base>()

			const rewatch = new Set<$mol_file_base>()

			for (const [file, type] of this.changed) {
				safe(() => file.version(null))

				// надо отресетить sub у родителей, только если файл создали/удалили
				// rename, unknown - возможно создали/удалили
				// change - точно нет
				if (type === 'change') continue

				const parent = file.parent() // parent не бросит exception, простой код

				// возможно самоудаление parent, вотчер не отличает, пришлет как подпапку,
				// далее надо сбросить watcher и version
				// a/a
				// rm -r a/a # rename a
				// или 
				// rm -r a # rename a
				if ( parent.name() === file.name() ) rewatch.add(parent)

				// если кто-то удерживает sub, mol_wire_probe вернет не undefined, только тогда и перечитываем
				// reset нужно вызывать до parent.sub(null), т.к.
				// если не создать file, а сразу вытянуть его exists
				// в этом же тике создать его
				// и сбросить file.parent.sub(null) до file.reset
				// то parent.sub вернет старый список
				//
				// sub же поменяется на следующем тике, т.к. exists у file поменяется после reset
				// при выполнении одного action, мы об этом не узнаем
				if ( $mol_wire_probe(() => parent.sub()) ) resub.add(parent)

				if (type === 'rename') continue

				// неизвестно что случилось, может и самопереименование - ресетим watch
				rewatch.add(file)
				// для unknown непонятно какой путь изменился, перечитываем всех чилдов
				const subs = safe(() => file.sub()) ?? []
				for (const sub of subs) {
					safe(() => sub.version(null))
				}
			}

			for (const parent of rewatch) parent.watcher(null)

			// если файл добавили, а parent.sub где-то вытянули ранее, то parent никак не узнает про этот kid
			// надо перечитать parent.sub
			// отдельным циклом, что б не делать лишние sub(null) для одних и тех же путей
			for (const parent of resub) {
				safe( () => parent.sub(null) )
			}

			this.changed.clear()
			this.watching = true
		}

		protected static lock = new $mol_lock

		@ $mol_action
		protected static watch_off(path: string) {
			this.watching = false
			// run должен ожидать конца flush
			this.flush()
			this.watching = false

			/*
			watch запаздывает и событие может прилететь через 3 сек после окончания сайд эффекта
			поэтому добавляем папку, которую меняет side_effect
			Когда дойдет до выполнения flush, он ресетнет ее
			
			Иначе будут лишние срабатывания
			Например, удалили hyoo/board, watch ресетит и exists начинает отдавать false, срабатывает git clone
			Сразу после него событие addDir еще не успело прийти,
			на следующем перезапуске вызывается git pull, т.к.
			с точки зрения реактивной системы hyoo/board еще не существует.
			*/
			this.changed.set(this.absolute(path), 'rename')
		}
	
		// protected static watch_wd = null as null | $mol_after_timeout

		static unwatched<Result>(side_effect: () => Result, affected_dir: string) {
			// ждем, пока выполнится предыдущий unwatched
			const unlock = this.lock.grab()
			this.watch_off(affected_dir)

			try {
				const result = side_effect()
				this.flush()
				unlock()
				return result
			} catch(e) {
				if (! $mol_promise_like(e)) {
					this.flush()
					unlock()
				}
				$mol_fail_hidden(e)
			}
		}

		@ $mol_mem
		created() {
			const stat = this.stat()
			if (! stat) return null
			// в linux ctime - change time, типа mtime, только без возможности повлиять со стороны юзера
			// в других фс, где нет btime, юзаем ctime, скорее всего это время создания
			// допускаем, что теряется точность btime
			return new Date(Number(stat.created))
		}

		@ $mol_mem
		modified() {
			const stat = this.stat()
			if (! stat) return null
			// допускаем, что теряется точность mtime
			return new Date(Number(stat.modified))
		}

		// version нужен, что б перечитывать buffer у файла, если данные поменялись
		// перечитывать папку, если добавились/удалились файлы в ней (возможен промах, если файл только изменился, никак иначе)
		// перезапускать watcher, если created поменялся с последнего запуска watcher
		@ $mol_mem
		version(reset?: null): string {
			const stat = this.stat(reset === undefined ? reset : null)
			const next = stat?.modified ? version_make(stat.modified) : ''
			if (reset === undefined) return next

			const prev = $mol_wire_probe(() => this.version())
			if (prev !== next) return next

			// не знаем точно, поменялась папка/файл или нет из-за низкого разрешения mtime на некоторых системах
			// разрешение у mtime: exfat - 10ms, fat32 - 2s, hfs+, ext3 - 1s

			// если reset === null - это скорее всего сброс от вотчера в результате rename или change
			// и скорее всего что-то поменялось в папке, поэтому вместо mtime, берем текущее время, возвращаем новую версию

			// a/b, watcher на a
			// t1 = b.mtime
			// mkdir a/b; rm -r a/b
			// t2 = b.mtime
			// может ли t1 === t2?

			return version_make()
		}

		protected info( path: string ) { return null as null | $mol_file_stat }
		protected ensure() {}
		protected drop() {}
		protected copy(to: string) {}
		protected read(): Uint8Array<ArrayBuffer> { return new Uint8Array }
		protected write(buffer: Uint8Array<ArrayBuffer>) { }
		protected kids() {
			return [] as readonly this[]
		}

		@ $mol_mem_key
		readable(opts: { start?: number, end?: number }) {
			return new ReadableStream<Uint8Array<ArrayBuffer>>
		}

		@ $mol_mem_key
		writable(opts: { start?: number }) {
			return new WritableStream<Uint8Array<ArrayBuffer>>
		}

		// open( ... modes: readonly $mol_file_mode[] ) { return 0 }

		@ $mol_mem
		buffer( next? : Uint8Array<ArrayBuffer> ): Uint8Array<ArrayBuffer> {

			// Если версия пустая - возвращаем пустой буфер
			let readed: Uint8Array<ArrayBuffer> = new Uint8Array()

			if( next === undefined ) {
				// Если меняется версия файла, буфер надо перечитать
				if ( this.version() ) readed = this.read()
			}

			const prev = $mol_mem_cached( ()=> this.buffer() )
			const changed = prev === undefined || ! $mol_compare_array( prev, next ?? readed)

			if( prev !== undefined && changed ) {
				// Логируем, если повторно читаем/пишем и буфер поменялся
				this.$.$mol_log3_rise({
					place: `$mol_file_node.buffer()`,
					message: 'Changed' ,
					path: this.relate() ,
				})
			}

			if (next === undefined) return changed ? readed : prev

			// Если буфер при записи не поменялся и файл не удаляли перед этим - не записываем новую версию.
			// Если записывать, это приведет к смене mtime и вотчер снова триггернется, даже если содержимое файла не поменялось.

			// В этом алгоритме есть изъян.
			// Если файл записали, потом отключили вотчер, кто-то из вне его поменял, потом включили вотчер, снова записали тот же буфер,
			// то буфер не запишется на диск, т.к. кэш не консистентен с диском.
			
			if (! changed && this.exists()) return prev
			
			this.parent().exists( true )
			this.stat( this.stat_make(next.length), 'virt' )

			this.write(next)

			return next

		}

		@ $mol_action
		stat_make(size: number, now = new Date().getTime()): $mol_file_stat {
			return {
				type: 'file',
				size,
				modified: now,
				created: now,
			}
		}

		@ $mol_mem_key
		clone(to: string) {
			if (! this.exists() ) return null

			const target = (this.constructor as typeof $mol_file_base).absolute(to) as this

			try {
				this.version()
				target.parent().exists(true)
				this.copy(to)
				target.version(null)
				return target
			} catch (error) {
				if ( $mol_fail_catch(error)) {
					console.error(error)
				}
			}
			return null
		}

		watcher(reset?: null): null | { created: number | bigint, destructor(): void } {
			return null
		}
		
		@ $mol_mem
		exists( next? : boolean ) {
			
			const exists = Boolean( this.stat() )

			// console.log('exists current', exists, 'next', next, this.path())
			if( next === undefined ) return exists
			if( next === exists ) return exists

			if( next ) {
				this.parent().exists( true )
				this.ensure()
			} else {
				this.drop()
			}

			this.version(null)

			return next
		}
		
		@ $mol_mem
		type() {
			return this.stat()?.type ?? ''
		}
		
		name() {
			return this.path().replace( /^.*\//, '' )
		}
		
		ext() {
			const match = /((?:\.\w+)+)$/.exec( this.path() )
			return match ? match[ 1 ].substring( 1 ) : ''
		}

		text(next?: string, virt?: 'virt') {
			// Если записываем text, и вотчер ресетнул записанный файл,
			// то надо снова его обновить, вызвать логику, которая делала пуш в text.
			// Например файл удалили, потом снова создали, версия поменялась - перезаписываем
			// Если использовать version, то вновь созданный файл, через вотчер запустит свое пересоздание
			if (next !== undefined) this.exists()
			return this.text_int(next, virt)
		}

		@ $mol_mem
		text_int(next?: string, virt?: 'virt') {
			if( virt ) {
				this.stat( this.stat_make(0), 'virt' )
				return next!
			}

			if( next === undefined ) {
				return $mol_charset_decode( this.buffer( ) )	
			} else {
				const buffer = $mol_charset_encode( next )
				this.buffer( buffer )
				return next
			}
		}

		@ $mol_mem
		sub(reset?: null) {
			// reset - null, если какой-то дочерний переименовался и родительской вотчер (т.е. текущий файл) это задетектил
			if (! this.exists() ) return []
			if ( this.type() !== 'dir') return []

			// подготовка: mkdir a; a.sub()
			// mkdir a/b # a.watcher: rename b -> flush -> b.reset -> b.parent().sub(null)
			// в a (b.parent()) нужно обновить version, т.к. новая подпапка - смена mtime у родительской папки
			// version тут нужен, что б если родительский вотчер задетектил изменения в a - заставил его перечитать sub
			this.version(reset)

			// если запросили a.sub и он пустой, без watcher будет некому мониторить изменения в a
			// watcher может не запустится или пропустить события, тогда перечитывать kids будет только после смены version выше
			this.watcher()

			// Если дочерний file удалился (exists станет false), список надо обновить
			// через watcher тоже сработает, но одного этого мало, т.к. watcher сработает асинхронно
			return this.kids().filter(file => file.exists())
		}

		resolve(path: string): this {
			throw new Error('implement')
		}

		relate( base = ( this.constructor as typeof $mol_file_base ).relative( '.' )): string {
			const base_path = base.path()
			const path = this.path()
			return path.startsWith(base_path) ? path.slice(base_path.length) : path
		}

		find(
			include? : RegExp ,
			exclude? : RegExp
		) {
			const found = [] as typeof this[]
			const sub = this.sub()

			for (const child of sub) {
				const child_path = child.path()

				if( exclude && child_path.match( exclude ) ) continue

				if( !include || child_path.match( include ) ) found.push( child )

				if( child.type() === 'dir' ) {
					const sub_child = child.find( include , exclude )
					for (const child of sub_child) found.push(child)
				}
			}

			return found
		}

		@ $mol_mem
		size() {
			switch( this.type() ) {
				case 'file': return this.stat()?.size ?? 0
				default: return 0
			}
		}
		
		toJSON() {
			return this.path()
		}
		
		@ $mol_action
		open( ... modes: readonly $mol_file_transaction_mode[] ) {
			return this.$.$mol_file_transaction.make({
				path: () => this.path(),
				modes: () => modes
			})
		}
	}

}
