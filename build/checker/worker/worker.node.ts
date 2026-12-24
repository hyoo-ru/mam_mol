namespace $ {
	export class $mol_build_checker_worker extends $mol_object implements $mol_build_checker_shared {
		root() { return this.worker_data().root ?? '' }

		started(id: string) {
			if ( ! this.$.$mol_rpc_worker.is_main() ) return false
			new $mol_wire_atom( id, ()=> this.start() ).fresh()
			return true
		}

		protected config_path() { return this.worker_data().config_path }

		protected config_json() {
			const path = this.config_path()
			const config_file = path
				? this.$.$mol_file.absolute(path)
				: this.$.$mol_file.absolute(this.root()).resolve('tsconfig.json')

			const text = config_file.text()
			return JSON.parse(text)
		}

		protected _options = null as null | ReturnType<typeof $node.typescript.getDefaultCompilerOptions>

		protected ts() {
			return $node.typescript
		}
		protected options() {
			if (this._options) return this._options

			const res = this.ts().parseJsonConfigFileContent( this.config_json(), this.ts().sys, '.' )
			if( res.errors.length ) throw res.errors
			this._options = res.options
			return res.options
		}

		@ $mol_mem
		protected rpc() {
			return this.$.$mol_rpc_worker.make<typeof $mol_rpc_worker<$mol_build_checker_shared_api>>({
				handlers: () => this as $mol_rpc_methods<this>,
			})
		}

		protected worker_data() { return this.rpc().worker_data() as Partial<$mol_build_checker_shared_data> }
		protected remote() { return this.rpc().remote() }

		start() {
			$mol_wire_async(this.remote()).status('ok')
		}

		protected builder: undefined | ReturnType<typeof $node.typescript.createSemanticDiagnosticsBuilderProgram>
		protected file_cache = {} as Record<string, ReturnType<typeof $node.typescript.createSourceFile> | null>
		protected roots = new Set<string>()

		remove(to_remove: readonly string[]) {
			for (const path of to_remove) {
				this.roots.delete(path)
				delete this.file_cache[path]
				delete this.errors[path]
			}
			delete this.errors['']
		}

		protected errors = {} as Record<string, string[]>
		recheck(changed: readonly string[]) {
			const start = Date.now()
			this.$.$mol_log3_come({
				place: this,
				message: 'Rechecking',
				changed: changed.length,
			})

			const errors = this.errors
			delete errors['']

			// Старая программа нужна, чтобы получить .d.ts файла до изменения.
			const old_program = this.builder?.getProgram()

			for (const path of changed) {
				delete errors[path]
				this.roots.add(path)
				this.file_cache[path] = null
			}

			const builder = this.make_builder()
			const program = builder.getProgram()
			const queue = [ ... changed ]
			const dependents = new $mol_build_checker_dependents(this.roots)
			dependents.read = path => builder.getSourceFile(path)?.text

			let path
			let errors_count = 0
			while ((path = queue.shift()) !== undefined) {
				if (dependents.is_checked(path)) continue

				const source_file = builder.getSourceFile(path)
				if (! source_file) continue

				delete errors[path]

				for (const diagnostic of program.getSemanticDiagnostics(source_file)) {
					if (! diagnostic.file) {
						errors[''] ??= []
						errors[''].push(this.diagnostic_text(diagnostic))
						errors_count++
						continue
					}

					const error = this.ts().formatDiagnostic(diagnostic, this.format_host())
					const name = diagnostic.file.fileName
					if (!errors[name]) errors[name] = []
					errors_count++
					errors[name].push(error)
				}

				if (! old_program) continue

				// Сравниваем старый и новый .d.ts: если публичный API файла не изменился,
				// то из-за него ошибки в других файлах появиться не могли — зависимых не проверяем.
				const old_source_file = old_program.getSourceFile(path)
				const old_text = old_source_file ? this.declaration_text(old_program, old_source_file) : ''
				const new_text = this.declaration_text(program, source_file)
				if (old_text === new_text) continue

				// .d.ts изменился — ищем файлы, использующие его экспорты.
				// Старые имена тоже берём, если экспорт переименовали или удалили.
				const names = this.export_names(source_file)
				if (old_source_file) {
					for (const name of this.export_names(old_source_file)) names.add(name)
				}

				// Проверяем зависимые рекурсивно: если у них тоже изменится .d.ts,
				// их зависимые попадут в очередь на следующей итерации.
				for (const dependent of dependents.find(names)) {
					queue.push(dependent)
				}
			}

			this.$.$mol_log3_done({
				place: this,
				message: 'Rechecked',
				errors_count,
				duration: `${ Date.now() - start }ms`,
			})

			return { errors }
		}

		protected declaration_text(
			program: ReturnType<typeof $node.typescript.createProgram>,
			source_file: ReturnType<typeof $node.typescript.createSourceFile>,
		) {
			if (source_file.isDeclarationFile) return source_file.text

			let text = ''
			program.emit(source_file, (file_name, data) => {
				if (file_name.endsWith('.d.ts')) text = data
			}, undefined, true)
			return text
		}

		protected export_names(source_file: ReturnType<typeof $node.typescript.createSourceFile>) {
			const ts = this.ts()
			const names = new Set<string>()

			const add = (name: Parameters<typeof ts.isIdentifier>[0] | undefined) => {
				if (name && ts.isIdentifier(name)) names.add(name.text)
			}
			const visit = (node: Parameters<typeof ts.forEachChild>[0]) => {
				if (ts.canHaveModifiers(node)) {
					const exported = ts.getModifiers(node)?.some(mod => mod.kind === ts.SyntaxKind.ExportKeyword)
					if (exported) {
						if (
							ts.isClassDeclaration(node)
							|| ts.isInterfaceDeclaration(node)
							|| ts.isTypeAliasDeclaration(node)
							|| ts.isFunctionDeclaration(node)
							|| ts.isEnumDeclaration(node)
							|| ts.isModuleDeclaration(node)
						) {
							add(node.name)
						} else if (ts.isVariableStatement(node)) {
							for (const declaration of node.declarationList.declarations) add(declaration.name)
						}
					}
				}
				ts.forEachChild(node, visit)
			}

			ts.forEachChild(source_file, visit)
			return names
		}

		protected diagnostic_text(diagnostic: Parameters<typeof $node.typescript.formatDiagnostic>[0]) {
			return this.ts().flattenDiagnosticMessageText(diagnostic.messageText, '\n')
		}

		protected format_host(): Parameters<typeof $node.typescript.formatDiagnostic>[1] {
			const root = this.root()
			return {
				getCurrentDirectory: () => root,
				getCanonicalFileName: (file_name: string) => file_name.toLowerCase(),
				getNewLine: () => '\n',
			}
		}

		protected make_builder() {
			const ts = this.ts()
			const file_cache = this.file_cache

			return this.builder = ts.createSemanticDiagnosticsBuilderProgram(
				[ ... this.roots ],
				{ ...this.options(), emitDeclarationOnly: true },
				{
					...ts.sys,
					getSourceFile(fileName, languageVersion) {
						const cached = file_cache[fileName]
						if (cached) return cached

						const text = ts.sys.readFile(fileName)
						if (text === undefined) return undefined
						const sf = ts.createSourceFile(fileName, text, languageVersion, true)
						;(sf as { version?: string }).version = text
						file_cache[fileName] = sf
						return sf
					},
					getSourceFileByPath(fileName, _path, languageVersion) {
						return this.getSourceFile(fileName, languageVersion)
					},
					getDefaultLibFileName(options) {
						return ts.getDefaultLibFilePath(options)
					},
					writeFile() {},
					...this.format_host(),
					useCaseSensitiveFileNames() { return false },
				},
				this.builder,
			)
		}

		transpile(name_text: Record<string, string>, is_module?: boolean) {
			const opts = this.options()
			const ts = this.ts()
			const compilerOptions = is_module
				? { ...opts, module: ts.ModuleKind.CommonJS, noEmitHelpers: false }
				: opts

			const result = {} as Record<string, $mol_build_checker_transpile_item>

			for (const name of Object.keys(name_text)) {
				const src = name_text[name]
				const fileName = name.replace(/\.d\.ts$/, '.ts')
				const res = ts.transpileModule(src, { compilerOptions, fileName, reportDiagnostics: true })

				const map = JSON.parse(res.sourceMapText!) as $mol_sourcemap_raw
				const text = this.$.$mol_sourcemap_strip(res.outputText)
				const message = !res.diagnostics?.length
					? undefined
					: ts.formatDiagnostic(res.diagnostics[0], this.format_host())

				result[name] = message ? { error: { message } } : { map, text }
			}

			return result
		}
	}
}
