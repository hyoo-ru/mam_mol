namespace $ {

	/**
	 * Клиент TypeScript 7 поверх долгоживущего LSP-процесса.
	 * LSP используется для запуска процесса и handshake; диагностика и транспиляция идут через API-сессию.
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

		protected memory_report() {
			const mem = process.memoryUsage()
			const mb = (bytes: number) => Math.round(bytes / 1024 / 1024)
			return {
				mem_rss_mb: mb(mem.rss),
				mem_heap_used_mb: mb(mem.heapUsed),
				mem_heap_total_mb: mb(mem.heapTotal),
				mem_external_mb: mb(mem.external),
				mem_buffers_mb: mb(mem.arrayBuffers),
			}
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
						// LSP-уведомления об изменении файлов не используются: изменения отслеживаются через file.text
						didChangeWatchedFiles: { dynamicRegistration: false },
					},
					textDocument: {
						// pull-диагностика LSP не используется: диагностика идёт через API-сессию
						diagnostic: {
							dynamicRegistration: false,
							relatedDocumentSupport: false,
						},
					},
				},
			})
			process.notify('initialized')

			this.diags.clear()
			this.error_diags.clear()
			this.hint_diags.clear()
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
			this.remove_frame?.destructor()
			this.remove_frame = null
			return 1 + ($mol_wire_probe(() => this.snap_ver()) ?? -1)
		}

		protected diags = new Map<$mol_file, $mol_ts_diag>()

		// action тут нельзя
		// вызывающая сторона должна получить список всех ts-ок бандла внутри mem-метода и вызвать add
		// если started() поменялся, она повторит эту логику, т.е. diags будет всегда актуальный
		@ $mol_action
		protected usages_add(files: Iterable<$mol_file>) {
			const diags = this.diags
			let count = 0

			for (const file of files) {
				let diag = diags.get(file)
				if (! diag) {
					diags.set(file, diag = new $mol_ts_diag(file))
					count++
				} else if (diag.usages === 0) {
					// удалили файл (usages === 0), запустили diag_task, не дождавшись его конца добавили тот же файл обратно
					// без этого инкремента не произойдет смена snap_ver и перезапуска diag_task с возвращенным файлом
					count++
				}

				// если еще выполняется diag_task, он уже мог захватить файл в deleted — usages всё равно увеличиваем
				diag.usages++
			}

			if (! count) return

			this.$.$mol_log3_rise({
				place: `${this}.usages_add`,
				message: 'Added',
				count,
				... this.memory_report(),
			})
			this.snap_ver(null)
		}

		protected remove_frame = null as null | $mol_after_frame

		usages_remove(files: Iterable<$mol_file>) {
			const diags = this.diags
			let count = 0

			for (const file of files) {
				const diag = diags.get(file)
				if (! diag?.usages) continue
				diag.usages--
				// diff меняется только когда diag становится неиспользуемым
				if (diag.usages === 0) count++
			}
			if (! count) return
			this.$.$mol_log3_rise({
				place: `${this}.usages_remove`,
				message: 'Removed',
				count,
			})
			this.remove_frame ??= new $mol_after_frame(() => this.snap_ver(null))
		}

		exports(diag: $mol_ts_diag) {
			return $mol_ts_exports(diag.text ?? '')
		}

		protected path_diag(path: string) {
			const file = this.$.$mol_file.absolute(path)
			return ! file ? null : this.diags.get(file)
		}

		// Обогащает rediagnoze (изменённые/новые файлы) их прямыми и косвенными reverse deps-ами.
		// Возвращает null, если замыкание превысило max_changed_diags — тогда нужен полный перезапрос roots.
		//
		// Перебор всех diags внутри цикла выгоден для обычного профиля работы в VSCode:
		// программист обычно меняет один файл, поэтому один changed даёт ~N дешёвых сканов
		// текста (порядка микросекунд на файл), а полный перезапрос диагностики стоил бы
		// миллисекунды на каждый файл. Для массовых изменений diag_diff заранее
		// переключается на полный перезапрос, не вызывая reverse_deps_enrich.
		//
		// Оценка сложности: N = diags.size, K = итоговый размер rediagnoze
		// (изменённые/новые + найденные прямые/косвенные зависимости, K <= N),
		// T = число идентификаторов в файле.
		// Внешний while выполняется K раз и на каждой итерации перебирает все N diag-ов:
		// O(K * N) проверок checked.has(path). Каждый ещё не помеченный diag может заново
		// сканироваться по идентификаторам на нескольких итерациях, поэтому худший случай —
		// O(K * N * T_max) (в среднем O(K * N * T_avg));
		// частый случай одного changed без зависимостей — O(N * T_avg).
		// Память: O(N) для rediagnoze в худшем случае + кэш exports в diag-ах.
		//
		// Если замыкание разрастается больше max_changed_diags, обход прерывается:
		// дальнейшие итерации всё равно дадут почти все diag-и, но каждая из них
		// стоит O(N * T_avg), что уже дороже полного перезапроса диагностики.
		reverse_deps_enrich(rediagnoze: string[]) {
			const diags = this.diags
			const max_changed_diags = this.max_changed_diags()
			// rediagnoze расширяем на месте: найденные зависимости дописываются в конец
			// и тоже попадают в обход, чтобы найти косвенные reverse deps
			let index = 0
			const checked = new Set(rediagnoze)
			while (index < rediagnoze.length) {
				const changed_diag = this.path_diag(rediagnoze[index++])
				if (! changed_diag) continue
				// старые exports хранятся в diag с прошлой проверки (null — ещё не сохранялись),
				// новые считаем по актуальному тексту файла
				const old_names = changed_diag.exports
				const new_names = this.exports(changed_diag)

				if (! old_names?.size && ! new_names.size) {
					changed_diag.exports = new_names
					continue
				}

				// ищем среди всех diag-ов файлы, которые ссылаются
				// на старые или новые экспорты changed_diag.file
				for (const diag of diags.values()) {
					const path = diag.file.path()
					// так же защищает от повторной обработки циклов
					if (diag === changed_diag) continue
					if (checked.has(path)) continue

					// ищем идентификаторы из exports, чтобы не словить совпадение по подстроке
					for (const match of diag.identifiers()) {
						const name = match[0]
						if (! new_names.has(name) && ! old_names?.has(name)) continue

						checked.add(path)
						rediagnoze.push(path)

						if (rediagnoze.length > max_changed_diags) return null
						break
					}
				}

				// обновляем кэш exports только после того, как по старым именам
				// нашли всех зависимых и добавили их в rediagnoze
				changed_diag.exports = new_names
			}
			return rediagnoze
		}

		// после этого числа изменённых diag-ов дешевле перепроверить все,
		// чем продолжать enrichment и запрашивать диагностику по частям
		// Почему 300: бенч на этом репо (~1.9к .ts) — скан идентификаторов ~11–22 мкс/файл
		// (весь репо ~20–40 мс), а полный перезапрос всех roots заметно дороже;
		// break-even ~10–100 changed, 300 — с запасом в сторону enrichment.
		// Профиль зависимостей (исходники без generated/.d.ts, ~1.2к файлов):
		// экспортируют имена ~640 файлов; прямых зависимых в среднем ~3,
		// медиана 0, p90 5, p99 39; хабы — $mol_object (~356), $mol_mem (~270),
		// $mol_assert (~175); у экспортирующих медиана транзитивного замыкания ~4,
		// p90 ~100, максимум ~790, глубина цепочек до 8 (p90 — 6).
		max_changed_diags() { return 300 }

		@ $mol_mem
		protected diag_diff() {
			this.config()
			this.api()
			this.snap_ver()

			const diags = this.diags
			const diff = new $mpk_ts_lsp_diff

			for (const diag of diags.values()) {
				const file = diag.file
				const path = file.path()

				if (diag.usages <= 0) {
					diff.deleted.push(path)
					continue
				}

				const current_text = file.text()
				const prev_text = diag.text

				diff.roots.push(path)
				if (prev_text === current_text) continue

				diag.text = current_text
				if (prev_text === null) diff.created.push(path)
				else diff.changed.push(path)
			}

			const max = Math.min(this.max_changed_diags(), diags.size)
			const changed_created_len = diff.changed.length + diff.created.length
			// диагностика всех roots через Program дорогая, поэтому если изменилась только часть файлов,
			// перепроверяем изменившиеся/новые и их прямые/косвенные reverse deps
			if (changed_created_len > 0 && changed_created_len < max) {
				const started_deps = Date.now()
				diff.rediagnoze = this.reverse_deps_enrich([ ... diff.changed, ... diff.created ])
				diff.duration = Date.now() - started_deps
			}

			if (! diff.rediagnoze) {
				diff.rediagnoze = changed_created_len ? diff.roots : []
				// при полной перепроверке roots обновляем кэш exports у изменившихся/новых файлов,
				// чтобы он был актуален для следующего запуска; если изменений нет, rediagnoze пуст

				for (const path of diff.changed) {
					const diag = this.path_diag(path)
					if ( diag ) diag.exports = this.exports(diag)
				}

				for (const path of diff.created) {
					const diag = this.path_diag(path)
					if ( diag ) diag.exports = this.exports(diag)
				}
			}

			return diff
		}

		protected async diag_task({ roots, changed, created, deleted, rediagnoze, duration }: $mpk_ts_lsp_diff) {
			this.$.$mol_log3_come({
				place: `${this}.diag_task()`,
				message: 'Start',
				... this.memory_report(),
			})

			rediagnoze = rediagnoze ?? []

			const diags = this.diags
			const started = Date.now()

			let program = await this.program_update({ roots, changed, created, deleted })
			if (! rediagnoze?.length) program = null

			const semantics = await program?.getSemanticDiagnostics(rediagnoze) ?? []

			// suggestions собираем, чтобы в редких случаях получить ворнинги при сборке
			const hints = await program?.getSuggestionDiagnostics(rediagnoze) ?? []

			for (const path of rediagnoze) {
				const diag = this.path_diag(path)
				if (! diag ) continue
				diag.rechecked()
				this.error_diags.delete(diag)
				this.hint_diags.delete(diag)
			}

			for (const path of deleted) {
				const diag = this.path_diag(path)
				if (! diag || diag.usages > 0 ) continue
				diags.delete(diag.file)
				this.error_diags.delete(diag)
				this.hint_diags.delete(diag)
			}

			for (const raw of semantics) {
				if (! raw.fileName ) continue
				const diag = this.path_diag(raw.fileName)
				if (! diag ) continue
				this.error_diags.add(diag)
				diag.errors($mol_ts_diag_item_from_ts(raw))
			}

			for (const raw of hints) {
				if (! raw.fileName ) continue
				const diag = this.path_diag(raw.fileName)
				if (! diag ) continue
				this.hint_diags.add(diag)
				diag.hints($mol_ts_diag_item_from_ts(raw))
			}

			this.$.$mol_log3_done({
				place: `${this}.diag_task()`,
				message: 'Done',
				overall_duration: `${Date.now() - started}ms`,
				diff_duration: duration,
				total: diags.size,
				new: created.length,
				changed: changed.length,
				deleted: deleted.length,
				diagnozed: rediagnoze?.length ?? 0,
				errors: this.error_diags.size,
				hints: this.hint_diags.size,
				... this.memory_report(),
			})
		}

		protected barrier = Promise.resolve()
		async diag_serial(diff: ReturnType<typeof this.diag_diff>) {
			this.remove_frame?.destructor()
			this.remove_frame = null

			let barrier
			do {
				barrier = this.barrier
				try { await barrier } catch {}
			} while( barrier !== this.barrier )

			try {
				return await (this.barrier = this.diag_task(diff))
			} finally {
				// diff больше не нужен (никто, кроме экшена diag_serial не юзал), освобождаем память
				// иначе закэшится в mem в diag_diff который нужен для снижения стоимости async рестарта в diag
				diff.free()
			}
		}

		protected error_diags = new Set<$mol_ts_diag>()
		protected hint_diags = new Set<$mol_ts_diag>()

		@ $mol_mem
		protected diag() {
			// нужно подписаться на изменения в file.text, поэтому diag_diff нельзя класть за action или за async
			// Если итерировать в diag_task, то не подпишется - т.к. он async action
			// Если не класть за mem - сломается идемпотентность, т.к. diag перезапускается после резолва diag_serial
			const diff = this.diag_diff()
			$mol_wire_sync(this).diag_serial(diff)
			// здесь нельзя вызывать псевдосинхронный код, т.к. diff уже очищен
			return { errors: [ ... this.error_diags ], hints: [ ... this.hint_diags ] }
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
			this.snapshot?.dispose().catch($mol_fail_log)
			this.snapshot = null
			this.program_id = null

			return Object.assign(api, { destructor: () => api.close().catch($mol_fail_log) })
		}

		auto() {
			this.api()
		}

		@ $mol_mem
		protected api() { return $mol_wire_sync(this.api_async()) }

		protected snapshot = null as null | ReturnType<ReturnType<typeof this.api>['createSnapshot']>

		protected program_id = null as null | NonNullable<ReturnType<ReturnType<typeof this.api>['createSnapshot']>['operation']['createdPrograms']>[number]['id']

		protected async program_update({ roots: rootFiles, changed, created, deleted }: {
			roots: readonly string[]
			changed?: string[]
			created?: string[]
			deleted?: string[]
		}) {
			const api = this.api_async()
			const current = this.snapshot
			const compilerOptions = this.config().options
			const id = this.program_id

			let next, program

			if (current && id) {
				next = ! rootFiles.length
					? null
					: ! changed?.length && ! created?.length && ! deleted?.length
						? current
						: await current.update({
							reconfigurePrograms: [{ id, rootFiles, compilerOptions }],
							fileNotifications: { changed, created, deleted },
						})
				program = next?.getProgram(id) ?? null
			} else {
				next = ! rootFiles.length ? null : await api.createSnapshot({
					createPrograms: [{ rootFiles, compilerOptions }]
				})
				program = next?.operation?.createdPrograms?.[0] ?? null
			}

			if (current !== next) current?.dispose().catch($mol_fail_log)
			this.snapshot = next

			this.program_id = ! next ? null : program?.id ?? null
			return program
		}

		ts_config_path() {
			return this.$.$mol_file.absolute(this.root()).resolve('tsconfig.json').path()
		}

		@ $mol_mem
		config() {
			const config_path = this.ts_config_path()
			const api = this.api()
			// parseConfigFile не используем: он обходит проект ради fileNames, которые дорого собирать
			// поэтому читаем текст через watched $mol_file и берём только compilerOptions
			const read = api.parseConfigFileTextToJson(
				config_path,
				this.$.$mol_file.absolute(config_path).text(),
			)

			const parsed = read.error ? null : api.parseJsonConfigFileContent({
				... read.config as Record<string, unknown>,
				// Отключаем, иначе TS обходит проект ради fileNames, которые нам не нужны
				include: undefined,
				exclude: undefined,
				// Непустой files избавляет от TS18002; файл не проверяется на существование
				files: [ '__dummy__.ts' ],
			}, { configFileName: config_path })
			if (parsed) parsed.fileNames = []

			const errors = parsed ? parsed.errors : read.error ? [ read.error ] : []

			if (errors.length) {
				const cause = errors.map(diag => this.$.$mol_ts_diag_item_from_ts(diag))
				const message = cause.map(( item, i ) => this.$.$mol_ts_diag_format(errors[i].fileName ?? '', item)).join('\n')
				throw new Error(message, { cause })
			}

			return parsed!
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


		// @return выходной массив такой же длины как и files с соответствующими значениями
		transpile(files: readonly $mol_file[], is_module?: boolean) {
			return $mol_wire_sync(this).transpile_async(files, is_module)
		}

		// mem_key будет не экономичен по памяти тут
		slice_make(sources: Iterable<$mol_file>) {
			this.started()

			// Парсер tsconfig.json при формировании fileNames (rootFiles для createSnapshot) не включает foo.d.ts, если рядом есть foo.ts
			// rootFiles для createSnapshot мы собираем сами из sources, которые передаются в slice_make
			//
			// В них могут быть оба файла — foo.ts и foo.d.ts, что может дать дубли глобальных объявлений (TS2451/TS2300)
			// Поэтому отбрасываем d.ts/mts/cts, если рядом в sources есть соответствующий ts/mts/cts
			//
			// Перечитывать конфиг на каждый новый список файлов дорого из-за IPC
			// Поэтому this.config().fileNames использовать нельзя: config() закэширован,
			// его fileNames остаются от первой версии (и мы их обнуляем)
			const filtered = new Set(sources)
			for (const file of sources) {
				const path = file.path()
				const source_path = path.replace(/\.d\.(ts|mts|cts)$/, '.$1')
				if (source_path === path) continue // это не d.ts
				// удаляем d.ts, если есть одноимённый ts
				const source = this.$.$mol_file.absolute(source_path)
				filtered.has(source) && filtered.delete(file)
			}
			const slice = new this.$.$mol_ts_slice(filtered, this)
			this.usages_add(filtered)
			return slice
		}
	}

	function error_proxy(error: Error) {
		return new Proxy({}, { get() { $mol_fail_hidden(error) }})
	}

	export class $mpk_ts_lsp_diff extends $mol_object {
		constructor(
			readonly created = [] as string[],
			readonly deleted = [] as string[],
			readonly changed = [] as string[],
			readonly roots = [] as string[],
			public rediagnoze = null as null | string[],
			public duration = 0

		) { super() }


		free() {
			this.created.length = 0
			this.deleted.length = 0
			this.changed.length = 0
			this.roots.length = 0
			if (this.rediagnoze) this.rediagnoze.length = 0
		}
	}

}
