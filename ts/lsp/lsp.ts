namespace $ {

	enum Change_type {
		created = 1,
		changed = 2,
		deleted = 3,
	}

	type Change = {
		uri: string
		type: Change_type
	}

	type Message = {
		jsonrpc?: string
		id?: number | string
		method?: string
		params?: unknown
		result?: unknown
		error?: {
			code?: number
			message?: string
		}
	}

	/**
	 * Долгоживущий LSP-процесс TypeScript 7.
	 *
	 * Запускает `tsc --lsp --stdio`, проходит LSP-инициализацию,
	 * запрашивает `custom/initializeAPISession` и отдаёт путь к API-пайпу.
	 * По этому пайпу воркер подключается к тому же процессу через `API.fromLSPConnection`.
	 *
	 * @example
	 * const lsp = this.$.$mol_ts_lsp.make({ root: () => '/app' })
	 * const pipe = lsp.pipe() // '/tmp/typescript-api-123/socket'
	 */
	export class $mol_ts_lsp extends $mol_object implements $mol_ts_slice_host {

		root() { return '.' }

		protected buffer: Buffer = Buffer.alloc(0)
		protected next_id = 1

		protected pending = new Map< number, $mol_promise<unknown>>()

		tsc_path() {
			return this.$.$mol_file.absolute(this.root()).resolve('node_modules/typescript7/bin/tsc').path()
		}

		@ $mol_mem
		protected restarts(reset?: null): number {
			return 1 + ($mol_wire_probe(() => this.restarts()) ?? -1)
		}

		protected restart_timer: null | ReturnType<typeof setTimeout> = null

		override destructor() {
			this.restart_timer && clearTimeout(this.restart_timer)
		}

		exec_path() {
			return process.execPath
		}

		@ $mol_mem
		protected process(reset?: null) {
			this.restarts()
			const root = this.root()
			const bin = this.tsc_path()

			const args = [ bin, '--lsp', '--stdio' ]

			const log_object = {
				place: `${this}.process()`,
				message: 'Run',
				args,
				root ,
			}
			
			this.$.$mol_log3_rise(log_object)

			const sub = this.$.$mol_run_spawn(
				this.exec_path(),
				args,
				{
					cwd: root,
					env: this.$.$mol_env(),
					stdio: [ 'pipe', 'pipe', 'inherit' ],
				},
			)

			if (!sub.stdin || !sub.stdout) {
				sub.kill('SIGKILL')
				throw new Error('LSP stdio unavailable', { cause: { bin, root } })
			}

			const destructor = () => {
				this.fail()
				sub.stdin?.end()
				sub.kill('SIGKILL')
			}

			const instance = { sub, dead: false, destructor }

			sub.stdout.on('data', chunk => instance.dead ? null : this.handle_buffer(chunk))
			sub.on('exit', ( code, signal ) => instance.dead ? null : this.fail(new Error('LSP error exit', { cause: { bin, root, code, signal }})))
			sub.on('error', error => instance.dead ? null : this.fail(error))

			return instance
		}

		protected fail(error?: Error) {
			error && this.$.$mol_fail_log(error)

			const prev = $mol_wire_probe(() => this.process())
			if ( ! prev || prev.dead ) return

			prev.dead = true

			this.buffer = Buffer.alloc(0)

			const promise_error = error ?? new Error('LSP normal exit', { cause: { bin: this.tsc_path(), root: this.root() } })
			for (const waiter of this.pending.values()) waiter.fail(promise_error)
			this.pending.clear()
			if (! error) return

			this.restart_timer = setTimeout(() => this.restarts(null), this.restart_timeout())
		}

		restart_timeout() { return 2000 }

		protected handle_buffer(chunk: Buffer) {
			this.buffer = this.buffer.length
				? Buffer.concat([ this.buffer, chunk ])
				: chunk

			for (;;) {
				const header_end = this.buffer.indexOf('\r\n\r\n')
				if (header_end < 0) return

				const body_start = header_end + 4

				const header = this.buffer.subarray(0, header_end).toString('ascii')
				const match = /Content-Length:\s*(\d+)/i.exec(header)?.[1]
				const length = match ? Number(match) : null
				if (!length) {
					this.buffer = this.buffer.subarray(body_start)
					continue
				}

				if (this.buffer.length < body_start + length) return

				const body = this.buffer.subarray(body_start, body_start + length).toString('utf8')
				this.buffer = this.buffer.subarray(body_start + length)

				let message: undefined | Message

				try {
					message = JSON.parse(body)
				} catch (e) {
					this.fail(new $mol_error_mix('LSP message parse fail', { ts_paths: this.tsc_path(), root: this.root() }, e as Error))
					return
				}

				try {
					message && this.handle(message)
				} catch (e) {
					this.$.$mol_fail_log(e)
				}
			}
		}

		message_result(message: Message) {
			if (message.method === 'workspace/configuration') {
				// https://microsoft.github.io/language-server-protocol/specifications/lsp/3.17/specification/#workspace_configuration
				// Ответ — массив длины params.items; null означает настройки по умолчанию.
				const params = message.params as { items?: unknown[] }
				return (params?.items ?? []).map(() => null)
			}
			return null
		}

		protected handle(message: Message) {
			if (typeof message.method === 'string') {
				if (message.id === undefined) return
				this.response(message.id, this.message_result(message))
				return
			}

			if (typeof message.id !== 'number') return

			const waiter = this.pending.get(message.id)
			if (!waiter) return

			this.pending.delete(message.id)

			if (message.error) {
				waiter.fail(new Error(message.error.message ?? 'LSP message error', { cause: message }))
			} else {
				waiter.done(message.result)
			}
		}

		protected response(id: number | string, params: unknown) {
			return this.send(undefined, params, id)
		}

		protected send(method: string | undefined, params: unknown = {}, id?: number | string) {
			const process = this.process()
			if (process.dead || ! process.sub.stdin) return
	
			const data = {
				jsonrpc: '2.0',
				id,
				method,
				params: method ? params : undefined,
				result: method ? undefined : params,
			}

			const body = Buffer.from(JSON.stringify(data), 'utf8')
			const header = Buffer.from(`Content-Length: ${ body.length }\r\n\r\n`, 'ascii')

			try {
				process.sub.stdin.write(Buffer.concat([ header, body ]))
			} catch (e) {
				this.$.$mol_fail_log(e)
			}
		}

		request_async(method: string, params = {}) {
			const process = this.process()
			if (process.dead) throw new Error('LSP is dead', { cause: process })

			const id = this.next_id++
			const promise = new $mol_promise<unknown>()
			this.send(method, params, id)
			this.pending.set(id, promise)
			return promise
		}

		protected request(method: string, params = {}) {
			return $mol_wire_sync(this).request_async(method, params)
		}

		@ $mol_mem
		protected started() {
			const process = this.process()

			this.request('initialize', {
				processId: process.sub.pid,
				rootUri: file_uri(this.root()),
				capabilities: {},
			})
			this.send('initialized')
			this.diags.clear()
			this.error_diags.clear()
			return true
		}

		@ $mol_mem
		protected session() {
			this.started()
			return this.request('custom/initializeAPISession') as {
				pipe?: string
			}
		}

		@ $mol_mem
		pipe() { return this.session().pipe ?? '' }

		@ $mol_mem
		protected snap_ver(reset?: null): number {
			this.started()
			this.api()
			this.remove_frame?.destructor()
			this.remove_frame = null

			if (reset === undefined) {
				for (const file of this.diags.keys()) {
					try { file.version() } catch (e) {
						if ($mol_promise_like(e)) $mol_fail_hidden(e)
						this.$.$mol_fail_log(e)
					}
				}
			}

			return 1 + ( $mol_wire_probe(() => this.snap_ver()) ?? -1)
		}

		protected diags = new Map<$mol_file, $mol_ts_diag>()

		// action тут нельзя
		// вызывающая сторона должна получить список всех ts-ок бандла внутри mem-метода и вызвать add
		// если started() поменялся, она повторит эту логику, т.е. diags будет всегда актуальный
		protected usages_add(files: readonly $mol_file[]) {
			this.started()

			const diags = this.diags
			let changed = false

			for (const file of files) {
				let diag = diags.get(file)
				if (! diag) diags.set(file, diag = new $mol_ts_diag(file))
				diag.usages++
				changed = true
			}

			if (changed) this.snap_ver(null)
		}

		protected remove_frame = null as null | $mol_after_frame
		usages_remove(files: readonly $mol_file[]) {
			const diags = this.diags
			let changed = false
			for (const file of files) {
				const diag = diags.get(file)
				if (! diag?.usages) continue
				diag.usages--
				changed = true
			}
			if (! changed) return
			this.remove_frame ??= new $mol_after_frame(() => this.snap_ver(null))
		}

		exports(file: $mol_file) {
			return $mol_ts_exports(file.text())
		}

		// обогащает changed их прямыми и косвенными reverse deps-ами
		// может быть псевдосинхронным
		//
		// Перебор всех diags внутри цикла выгоден для обычного профиля работы в VSCode:
		// программист обычно меняет один файл, поэтому один changed даёт ~N дешёвых сканов
		// текста (порядка микросекунд на файл), а полный перезапрос diagnostic стоил бы
		// миллисекунды на каждый файл. Для массовых изменений diag_task заранее
		// переключается на полный перезапрос, не вызывая reverse_deps_enrich.
		reverse_deps_enrich(changed: $mol_file[]): null {
			const diags = this.diags

			// changed расширяем на месте: найденные зависимости дописываются в конец
			// и тоже попадают в обход, чтобы найти косвенные reverse deps
			let index = 0
			while (index < changed.length) {
				const file = changed[index++]
				const names = this.exports(file)
				if (! names.size) continue

				// ищем среди всех diag-ов файлы, которые ссылаются на экспорты file
				for (const [ dependant, diag ] of diags) {
					// need_rdeps=false значит, что файл уже добавлен или изначально изменён
					// так же защищает от повторной обработки циклов
					if (! diag.need_rdeps) continue
					if (dependant === file) continue

					// ищем идентификаторы из exports, чтобы не словить совпадение по подстроке
					for (const match of dependant.text().matchAll( /[$A-Za-z_][\w$]*/g )) {
						if (! names.has(match[0])) continue

						diag.need_rdeps = false
						changed.push(dependant)
						break
					}
				}
			}

			return null
		}

		protected async diag_task() {
			const diags = this.diags
			let changed_files = [] as $mol_file[]

			let cache_entries_count = 0

			for (const diag of diags.values()) {
				const file = diag.file
				const current_version = file.version()
				cache_entries_count++
				diag.need_rdeps = true
				if (diag.usages <= 0) {
					diags.delete(file)
					this.error_diags.delete(diag)
					continue
				}

				if (diag.version === current_version) continue

				diag.need_rdeps = false
				changed_files.push(file)
			}

			changed_files.length && this.send('workspace/didChangeWatchedFiles', { changes: changed_files.map(file => ({
				uri: file_uri(file.path()),
				type: Change_type.changed
			})) })

			// запрашивать textDocument/diagnostic для всех файлов дорого (2к файлов: 4с на ts7)
			// если все файлы поменялись (changed_files.size === cache_entries_count), диагностику надо запрашивать для всех
			// если часть поменялась - нужно запросить textDocument/diagnostic у поменявшихся и зависимых от них прямо или косвенно
			if (changed_files.length && changed_files.length !== cache_entries_count) {

				// reverse_deps_enrich в худшем случае сканирует ~changed_files * (diags - changed_files) файлов,
				// а пропуск enrichment добавляет ~diags - changed_files запросов textDocument/diagnostic
				// если changed_files больше ~10% diags (для 1к файлов это ~100 changed), полный перезапрос выгоднее
				if (changed_files.length * 10 > diags.size) {
					changed_files = [ ...diags.keys() ]
				} else {
					await $mol_wire_async(this).reverse_deps_enrich(changed_files)
				}
			}

			const request = ([uri, previousResultId]: [string, string | undefined]) => this.request_async(
				'textDocument/diagnostic',
				{ textDocument: { uri }, previousResultId }
			) as Promise<$mol_ts_diag_patch>

			const diags_raw = [] as $mol_ts_diag_patch[]

			let batch = [] as [uri: string, result_id: string | undefined][]

			for (const file of changed_files) {

				batch.push([
					file_uri(file.path()),
					diags.get(file)?.result_id
				] as const)

				if (batch.length < 100) continue
				diags_raw.push(...await Promise.all(batch.map(request)))
				batch = []
			}

			batch.length && diags_raw.push(...await Promise.all(batch.map(request)))

			let index = 0

			for (const file of changed_files) {
				const diag = diags.get(file)
				if (! diag ) throw new Error('LSP diags not found for file', { cause: { file } })
				diag.version = file.version()

				const patch = diags_raw[index++]
				if (patch.kind === 'unchanged') continue

				diag.result_id = patch.resultId

				diag.items(patch.items)

				if (patch.items.length) this.error_diags.add(diag)
				else this.error_diags.delete(diag)
			}

			return null
		}

		protected error_diags = new Set<$mol_ts_diag>()

		protected barrier = null as null | Promise<unknown>
		async diag_serial() {
			try { await this.barrier } catch {}
			return this.barrier = this.diag_task()
		}

		@ $mol_mem
		diag() {
			this.snap_ver()
			$mol_wire_sync(this).diag_serial()
			return [ ...this.error_diags ]
		}

		@ $mol_mem
		diag_formatted() {
			return this.diag().map(diag => diag.formatted())
		}

		// non-lsp ts specific api:

		protected ts() {
			return $node['typescript7/async'] as typeof import('typescript7/async')
		}

		protected ast() {
			return $node['typescript7/ast'] as typeof import('typescript7/ast')
		}

		@ $mol_mem
		protected api_async() {
			const ts = this.ts()
			const pipe = this.pipe()
			const api = $mol_wire_sync(ts.API).fromLSPConnection({ pipe })
			return Object.assign(api, { destructor: () => api.close() })
		}

		@ $mol_mem
		protected api() { return $mol_wire_sync(this.api_async()) }

		@ $mol_mem
		protected snap() {
			this.snap_ver()
			const snap = this.api().getCurrentLanguageServerSnapshot()
			return Object.assign(snap, { destructor: () => snap.dispose() })
		}

		@ $mol_mem
		protected project() {
			const snap = this.snap()
			const path = this.ts_config_path()
			const project = this.snap().getConfiguredProject(path)
			if (! project) throw new Error('LSP project not ready', { cause: { snap, path }})
			return Object.assign(project, { destructor: () => project?.dispose() })
		}

		@ $mol_mem
		protected program() {
			const program = this.project().program
			return Object.assign($mol_wire_sync(program), { destructor: () => program.dispose() })
		}

		@ $mol_action
		diag_ts(files: readonly string[]) {
			return this.program().getSemanticDiagnostics(files.map(name => ({ uri: file_uri(name)})))
		}

		ts_config_path() {
			return this.$.$mol_file.absolute(this.root()).resolve('tsconfig.json').path()
		}

		@ $mol_mem
		protected config() {
			const path = this.ts_config_path()
			const parsed = this.api().parseConfigFile(path)
			if (parsed.errors.length) throw new Error(this.format_diagnostic(parsed.errors), { cause: { path }})
			return parsed
		}

		protected format_diagnostic(
			diagnostic: Parameters< ReturnType<typeof this.ts>['formatDiagnostics'] >[0],
		) {
			return this.ts().formatDiagnostics(diagnostic, this.api()).replace(/\n$/, '')
		}

		async transpile_async(files: readonly $mol_file[], is_module?: boolean) {
			const ts = this.ts()
			const api = this.api_async()
			const parsed = this.config()

			const compilerOptions = is_module
				? { ... parsed.options, module: ts.ModuleKind.CommonJS, noEmitHelpers: false }
				: parsed.options

			const request = ([ name, text]: [string, string]) => api.transpileModule(text, {
				compilerOptions,
				fileName: name.replace(/\.d\.ts$/, '.ts'),
				reportDiagnostics: true
			})

			const result = [] as ReturnType<ReturnType<typeof this.api>['transpileModule']>[]
			let batch = [] as [name: string, text: string][]

			for (const file of files) {
				batch.push([ file.path(), file.text() ])
				if (batch.length < 100) continue
				result.push(...await Promise.all(batch.map(request)))
				batch = []
			}
			batch.length && result.push(...await Promise.all(batch.map(request)))

			const normalized = [] as $mol_ts_lsp_transpiled[]

			for (let i = 0; i < result.length; i++) {
				const src = files[i]
				const raw = result[i]

				if (raw.diagnostics?.length) {
					const error = new Error(this.format_diagnostic(raw.diagnostics), { cause: raw })
					normalized.push( error_proxy(error) as $mol_ts_lsp_transpiled )
					continue
				}

				try {
					const file = src.relate()
					const map_raw = JSON.parse(raw.sourceMapText!) as $mol_sourcemap_raw
					const text = this.$.$mol_sourcemap_strip(raw.outputText)
					normalized.push({ map: { ... map_raw, file, sources: [ file ] }, text })
				} catch (e) {
					const error = new $mol_error_mix('LSP transpile returns garbage', raw, e as Error)
					normalized.push( error_proxy(error) as $mol_ts_lsp_transpiled )
				}
			}

			return normalized
		}


		// @return выходной массив такой же длинны как и files с соответствующими значениями
		transpile(files: readonly $mol_file[], is_module?: boolean) {
			return $mol_wire_sync(this).transpile_async(files, is_module)
		}

		// mem_key будет не экономичен по памяти тут
		slice_make(sources: readonly $mol_file[]) {
			const slice = new this.$.$mol_ts_slice(sources, this)
			this.usages_add(sources)
			return slice
		}
	}

	function error_proxy(error: Error) {
		return new Proxy({}, { get() { $mol_fail_hidden(error) }})
	}

	function file_uri(path: string) {
		const url = new URL('file:')
		url.pathname = path
		return url.href
	}

}
