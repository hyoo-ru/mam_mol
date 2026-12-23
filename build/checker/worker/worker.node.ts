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
			delete this.errors['']
			for (const path of changed) {
				delete this.errors[path]
				this.roots.add(path)
				this.file_cache[path] = null
			}

			const builder = this.make_builder()

			for (const path of changed) {
				const sourceFile = builder.getSourceFile(path)
				if (! sourceFile) continue
				for (const diagnostic of builder.getSemanticDiagnostics(sourceFile)) {
					this.diagnostic_add(diagnostic)
				}
			}

			return { errors: this.errors }
		}

		protected diagnostic_add(
			diagnostic: Parameters<typeof $node.typescript.formatDiagnostic>[0]
		) {
			const errors = this.errors

			if (! diagnostic.file) {
				errors[''] ??= []
				errors[''].push(this.diagnostic_text(diagnostic))
				return
			}

			const root = this.root()
			const error = this.ts().formatDiagnostic(diagnostic, {
				getCurrentDirectory: () => root,
				getCanonicalFileName: (path: string) => path.toLowerCase(),
				getNewLine: () => '\n',
			})
			const name = diagnostic.file.fileName
			if (!errors[name]) errors[name] = []
			errors[name].push(error)
		}

		protected diagnostic_text(diagnostic: Parameters<typeof $node.typescript.formatDiagnostic>[0]) {
			return this.ts().flattenDiagnosticMessageText(diagnostic.messageText, '\n')
		}

		protected make_builder() {
			const ts = this.ts()
			const root = this.root()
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
					getCurrentDirectory() { return root },
					getCanonicalFileName(fileName) { return fileName.toLowerCase() },
					useCaseSensitiveFileNames() { return false },
					getNewLine() { return '\n' },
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
			const root = this.root()

			const result = {} as Record<string, $mol_build_checker_transpile_item>

			for (const name of Object.keys(name_text)) {
				const src = name_text[name]
				const fileName = name.replace(/\.d\.ts$/, '.ts')
				const res = ts.transpileModule(src, { compilerOptions, fileName, reportDiagnostics: true })

				const map = JSON.parse(res.sourceMapText!) as $mol_sourcemap_raw
				const text = this.$.$mol_sourcemap_strip(res.outputText)
				const message = !res.diagnostics?.length ? undefined : ts.formatDiagnostic(res.diagnostics[0], {
					getCurrentDirectory: () => root,
					getCanonicalFileName: (path: string) => path.toLowerCase(),
					getNewLine: () => '\n',
				})

				result[name] = message ? { error: { message } } : { map, text }
			}

			return result
		}
	}
}
