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

	/**
	 * LSP-клиент TypeScript 7 поверх долгоживущего процесса.
	 */
	export class $mol_ts_lsp extends $mol_object implements $mol_ts_slice_host {

		root() { return '.' }

		@ $mol_mem
		protected process() {
			return this.$.$mol_ts_process.make({
				root: () => this.root(),
				message_result: message => this.message_result(message),
			})
		}

		message_result(message: $mol_ts_process_message) {
			if (message.method === 'workspace/configuration') {
				// https://microsoft.github.io/language-server-protocol/specifications/lsp/3.17/specification/#workspace_configuration
				// Ответ — массив длины params.items; null означает настройки по умолчанию.
				const params = message.params as { items?: unknown[] }
				return (params?.items ?? []).map(() => null)
			}
			return null
		}

		@ $mol_mem
		protected started() {
			const process = this.process()
			const processId = process.process().sub.pid
			const rootUri = $mol_ts_diag_uri(this.root())
			process.request('initialize', {
				processId,
				rootUri,
				capabilities: {
					workspace: {
						// watched files отправляем сами, динамическую регистрацию не поддерживаем
						didChangeWatchedFiles: { dynamicRegistration: false },
					},
					textDocument: {
						// используем pull-диагностику через textDocument/diagnostic
						diagnostic: {
							dynamicRegistration: false,
							relatedDocumentSupport: false,
						},
					},
				},
			})
			process.notify('initialized')

			this.$.$mol_log3_rise({
				place: `${this}.started`,
				message: 'initialized',
				processId,
				rootUri,
			})

			this.diags.clear()
			this.config_version = 0
			return true
		}

		@ $mol_mem
		protected session() {
			this.started()
			const session = this.process().request('custom/initializeAPISession') as {
				pipe?: string
			}
			this.$.$mol_log3_rise({
				place: `${this}.session`,
				message: 'requested',
				pipe: session.pipe,
			})

			return session
		}

		@ $mol_mem
		protected pipe() { return this.session().pipe ?? '' }

		@ $mol_mem
		protected snap_ver(reset?: null): number {
			this.$.$mol_file.absolute(this.ts_config_path()).text() // watched, перечитываем при изменении
			return 1 + ($mol_wire_probe(() => this.snap_ver()) ?? -1)
		}

		protected diags = new Map<$mol_file, $mol_ts_diag>()
		protected config_version = 0

		// action тут нельзя
		// вызывающая сторона должна получить список всех ts-ок бандла внутри mem-метода и вызвать add
		// если started() поменялся, она повторит эту логику, т.е. diags будет всегда актуальный
		@ $mol_action
		protected usages_add(files: readonly $mol_file[]) {
			const diags = this.diags
			let changed = 0

			for (const file of files) {
				let diag = diags.get(file)
				if (! diag) diags.set(file, diag = new $mol_ts_diag(file))
				diag.usages++
				changed++
			}

			if (changed) {
				this.$.$mol_log3_rise({
					place: `${this}.usages_add`,
					message: 'Added',
					changed,
				})
			}

			if (! changed ) return
			this.snap_ver(null)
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
		//
		// Оценка сложности: N = diags.size, K = итоговый размер changed
		// (изменённые + найденные прямые/косвенные зависимости, K <= N),
		// T = число идентификаторов в файле.
		// Внешний while выполняется K раз и на каждой итерации перебирает все N diag-ов:
		// O(K * N) проверок need_rdeps. Каждый ещё не помеченный diag может заново
		// сканироваться по идентификаторам на нескольких итерациях, поэтому худший случай —
		// O(K * N * T_max) (в среднем O(K * N * T_avg));
		// частый случай одного changed без зависимостей — O(N * T_avg).
		// Память: O(N) для changed в худшем случае + кэш exports в diag-ах.
		//
		// Если замыкание разрастается больше max_changed_diags, обход прерывается:
		// дальнейшие итерации всё равно дадут почти все diag-и, но каждая из них
		// стоит O(N * T_avg), что уже дороже полного перезапроса диагностики.
		reverse_deps_enrich(changed: $mol_ts_diag[]) {
			const diags = this.diags
			const max_changed_diags = this.max_changed_diags()
			// changed расширяем на месте: найденные зависимости дописываются в конец
			// и тоже попадают в обход, чтобы найти косвенные reverse deps
			let index = 0
			while (index < changed.length) {
				const changed_diag = changed[index++]
				// старые exports хранятся в diag с прошлой проверки (null — ещё не сохранялись),
				// новые считаем по актуальному тексту файла
				const old_names = changed_diag.exports
				const new_names = this.exports(changed_diag.file)

				if (! old_names?.size && ! new_names.size) {
					changed_diag.exports = new_names
					continue
				}

				// ищем среди всех diag-ов файлы, которые ссылаются
				// на старые или новые экспорты changed_diag.file
				for (const diag of diags.values()) {
					// need_rdeps=false значит, что файл уже добавлен или изначально изменён
					// так же защищает от повторной обработки циклов
					if (! diag.need_rdeps) continue
					if (diag === changed_diag) continue

					// ищем идентификаторы из exports, чтобы не словить совпадение по подстроке
					for (const match of diag.identifiers()) {
						const name = match[0]
						if (! new_names.has(name) && ! old_names?.has(name)) continue

						diag.need_rdeps = false
						changed.push(diag)

						if (changed.length > max_changed_diags) return
						break
					}
				}

				// обновляем кэш exports только после того, как по старым именам
				// нашли всех зависимых и добавили их в changed
				changed_diag.exports = new_names
			}
		}

		// после этого числа изменённых diag-ов дешевле перепроверить все,
		// чем продолжать enrichment и запрашивать диагностику по частям
		// Почему 100: бенч на этом репо (~1.9к .ts) — скан идентификаторов ~11–22 мкс/файл
		// (весь репо ~20–40 мс), а textDocument/diagnostic ~0.5–2 мс/файл
		// (полный перезапрос 2к файлов ~4 с; синтетический warm-бенч ~0.1 мс/файл);
		// break-even ~10–100 changed, 100 — с запасом в сторону enrichment.
		// Профиль зависимостей (исходники без generated/.d.ts, ~1.2к файлов):
		// экспортируют имена ~640 файлов; прямых зависимых в среднем ~3,
		// медиана 0, p90 5, p99 39; хабы — $mol_object (~356), $mol_mem (~270),
		// $mol_assert (~175); у экспортирующих медиана транзитивного замыкания ~4,
		// p90 ~100, максимум ~790, глубина цепочек до 8 (p90 — 6).
		max_changed_diags() { return 300 }

		protected ts_config_uri() { return $mol_ts_diag_uri(this.ts_config_path()) }

		protected async diag_task() {
			this.$.$mol_log3_come({
				place: `${this}.diag_task()`,
				message: 'Start',
			})

			const process = this.process()
			const diags = this.diags
			const started = Date.now()

			this.remove_frame?.destructor()
			this.remove_frame = null

			const changed_diags = [] as $mol_ts_diag[]
			let added = 0
			let removed = 0
			let invalidated = 0
			for (const diag of diags.values()) {
				const file = diag.file
				const current_version = file.version()
				diag.need_rdeps = true

				if (diag.usages <= 0) {
					diags.delete(file)
					removed++
				}
				if (diag.version === current_version) continue
				if (diag.version === 0) added++
				diag.need_rdeps = false
				invalidated++
				changed_diags.push(diag)
			}


			if (diags.size === 0 || added || removed) {
				// если есть изменеия в составе файлов - подменяем tsconfig.json
				// иначе lsp будет сканить весь корень в соответствии с оригинальным tsconfig.json
				// даже при получении диагностики одного файла - это будет долго ~3сек на один запрос diagnostics

				const uri = this.ts_config_uri()
				const root = this.$.$mol_file.relative(this.root())
				const config = diags.size === 0 ? null : await $mol_wire_async(this).config()
				// diags — это файлы слайса, а не проекта TS: в них могут попасть файлы вне tsconfig
				// (например mam.ts и mam.d.ts). Если включить их в overlay files, tsc начнёт
				// считать их корневыми и упадёт с дублями объявлений, поэтому пересекаем
				// состав слайса с исходным списком файлов проекта.
				const known = new Set<string>(config?.fileNames)
				const files = [] as string[]

				for (const file of diags.keys()) {
					if (! known.has(file.path())) continue
					files.push(file.relate(root))
				}

				if (files.length === 0 && this.config_version) {
					process.notify('textDocument/didClose', { textDocument: { uri } })
					this.config_version = 0
				} else if (files.length && config) {
					const text = JSON.stringify({ ... config.raw ?? { compilerOptions: config.options }, include: undefined, exclude: undefined, files })
					const version = ++ this.config_version
					if (version <= 1) process.notify('textDocument/didOpen', { textDocument: { uri, version, languageId: 'json', text } })
					else process.notify('textDocument/didChange', { textDocument: { uri, version }, contentChanges: [ { text } ] })
				}

			}

			changed_diags.length && process.notify('workspace/didChangeWatchedFiles', {
				changes: changed_diags.map(diag => ({
					uri: diag.uri(),
					type: diag.file.version() ? Change_type.changed : Change_type.deleted
				}))
			})

			let reverse_deps_duration = 0

			// запрашивать textDocument/diagnostic для всех файлов дорого (2к файлов: 4с на ts7)
			// если часть поменялась - нужно запросить textDocument/diagnostic у поменявшихся и зависимых от них прямо или косвенно
			if (changed_diags.length && changed_diags.length <= this.max_changed_diags()) {
				const started_deps = Date.now()
				await $mol_wire_async(this).reverse_deps_enrich(changed_diags)
				reverse_deps_duration = Date.now() - started_deps
			}

			let changed: MapIterator<$mol_ts_diag> | readonly $mol_ts_diag[] = changed_diags
			if (changed_diags.length > this.max_changed_diags()) {
				// все diag-и будут перепроверены, поэтому старые exports уже не нужны;
				// обновляем их только у изменившихся файлов, чтобы кэш был актуален для следующего запуска
				for (const diag of changed_diags) diag.exports = this.exports(diag.file)
				changed = diags.values()
			}

			const request = (diag: $mol_ts_diag) => process.request_async(
				'textDocument/diagnostic',
				{ textDocument: { uri: diag.uri() }, previousResultId: diag.result_id }
			) as Promise<$mol_ts_diag_patch>

			let batch = [] as $mol_ts_diag[]

			const flush = async () => {
				const patches = await Promise.all(batch.map(request))
				for (let i = 0; i < batch.length; i++) {
					const diag = batch[i]
					const patch = patches[i]

					diag.version = diag.file.version()

					if (patch.kind === 'unchanged') continue

					diag.result_id = patch.resultId

					diag.items(patch.items)
				}
				batch = []
			}

			let diagnozed = 0
			for (const diag of changed) {
				if (! diags.has(diag.file)) continue
				diagnozed++
				batch.push(diag)
				if (batch.length < 100) continue
				await flush()
			}

			batch.length && await flush()

			this.$.$mol_log3_done({
				place: `${this}.diag_task()`,
				message: 'Done',
				overall_duration: `${Date.now() - started}ms`,
				reverse_deps_duration,
				total: diags.size,
				added,
				removed,
				invalidated,
				diagnozed
			})

			return null
		}

		protected barrier = null as null | Promise<unknown>
		async diag_serial() {
			try { await this.barrier } catch {}
			return this.barrier = this.diag_task()
		}

		@ $mol_mem
		protected diag() {
			this.started()
			this.snap_ver()
			// прогрев sync wire API до входа в async diag_task
			this.config()

			this.remove_frame?.destructor()
			this.remove_frame = null

			$mol_wire_sync(this).diag_serial()

			const errors = [] as $mol_ts_diag[]
			const hints = [] as $mol_ts_diag[]

			for (const diag of this.diags.values()) {

				try { diag.file.version() } catch (e) {
					if ($mol_promise_like(e)) $mol_fail_hidden(e)
					this.$.$mol_fail_log(e)
				}

				if (diag.has_error()) errors.push(diag)
				else hints.push(diag)
			}

			return { errors, hints }
		}

		errors() { return this.diag().errors }

		hints() { return this.diag().hints }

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
			return Object.assign(api, {
				destructor: () => { api.close().catch(error => this.$.$mol_fail_log(error)) },
			})
		}

		auto() {
			this.api()
		}

		@ $mol_mem
		protected api() { return $mol_wire_sync(this.api_async()) }

		@ $mol_mem
		protected snap() {
			this.snap_ver()
			const snap = this.api().getCurrentLanguageServerSnapshot()
			return Object.assign(snap, {
				destructor: () => { snap.dispose().catch(error => this.$.$mol_fail_log(error)) },
			})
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
			return Object.assign($mol_wire_sync(program), {
				destructor: () => { program.dispose().catch(error => this.$.$mol_fail_log(error)) },
			})
		}

		@ $mol_action
		diag_ts(files: readonly string[]) {
			return this.program().getSemanticDiagnostics(files.map(name => ({ uri: $mol_ts_diag_uri(name)})))
		}

		ts_config_path() {
			return this.$.$mol_file.absolute(this.root()).resolve('tsconfig.json').path()
		}

		@ $mol_mem
		config() {
			this.snap_ver()
			const parsed = this.api().parseConfigFile(this.ts_config_path())
			if (parsed.errors.length) {
				const cause = parsed.errors.map(diag => this.$.$mol_ts_diag_item_from_ts(diag))
				const message = cause.map(( item, i ) => this.$.$mol_ts_diag_format(parsed.errors[i].fileName ?? '', item)).join('\n')
				throw new Error(message, { cause })
			}
			return parsed
		}

		async transpile_async(files: readonly $mol_file[], is_module?: boolean) {
			const ts = this.ts()
			const api = this.api_async()
			const parsed = this.config()

			const compilerOptions = is_module
				? { ... parsed.options, module: ts.ModuleKind.CommonJS, noEmitHelpers: false }
				: parsed.options

			const request = (file: $mol_file) => api.transpileModule(file.text(), {
				compilerOptions,
				fileName: file.path().replace(/\.d\.ts$/, '.ts'),
				reportDiagnostics: true
			})

			const normalized = [] as $mol_ts_lsp_transpiled[]
			let batch = [] as $mol_file[]

			const flush = async () => {
				const raws = await Promise.all(batch.map(request))
				for (let i = 0; i < batch.length; i++) {
					const src = batch[i]
					const raw = raws[i]

					if (raw.diagnostics?.length) {
						const cause = raw.diagnostics.map(diag => this.$.$mol_ts_diag_item_from_ts(diag))
						const message = cause.map(( item, i ) => this.$.$mol_ts_diag_format(raw.diagnostics![i].fileName ?? '', item)).join('\n')
						const error = new Error(message, { cause })
						normalized.push( error_proxy(error) as $mol_ts_lsp_transpiled )
						continue
					}

					try {
						const file = src.relate()
						const map_raw = JSON.parse(raw.sourceMapText!) as $mol_sourcemap_raw
						const text = this.$.$mol_sourcemap_strip(raw.outputText)
						normalized.push({ map: { ... map_raw, file, sources: [ file ] }, text })
					} catch (e) {
						const error = new $mol_error_mix('LSP transpileModule returns garbage', raw, e as Error)
						normalized.push( error_proxy(error) as $mol_ts_lsp_transpiled )
					}
				}
				batch = []
			}

			for (const file of files) {
				batch.push(file)
				if (batch.length < 100) continue
				await flush()
			}

			batch.length && await flush()

			return normalized
		}


		// @return выходной массив такой же длинны как и files с соответствующими значениями
		transpile(files: readonly $mol_file[], is_module?: boolean) {
			return $mol_wire_sync(this).transpile_async(files, is_module)
		}

		// mem_key будет не экономичен по памяти тут
		slice_make(sources: readonly $mol_file[]) {
			this.started()
			const slice = new this.$.$mol_ts_slice(sources, this)
			this.usages_add(sources)
			return slice
		}
	}

	function error_proxy(error: Error) {
		return new Proxy({}, { get() { $mol_fail_hidden(error) }})
	}

}
