namespace $ {

	type $mol_build_checker_worker2_sync = typeof import('typescript7/sync')
	type $mol_build_checker_worker2_ast = typeof import('typescript7/ast')
	type $mol_build_checker_worker2_api = InstanceType< $mol_build_checker_worker2_sync['API'] >
	type $mol_build_checker_worker2_snapshot = ReturnType< $mol_build_checker_worker2_api['createSnapshot'] >
	type $mol_build_checker_worker2_project = ReturnType< $mol_build_checker_worker2_snapshot['getProjects'] >[ number ]
	type $mol_build_checker_worker2_program = $mol_build_checker_worker2_project['program']
	type $mol_build_checker_worker2_config = ReturnType< $mol_build_checker_worker2_api['parseConfigFile'] >
	type $mol_build_checker_worker2_source_file = NonNullable< ReturnType< $mol_build_checker_worker2_program['getSourceFile'] > >
	type $mol_build_checker_worker2_node = Parameters< $mol_build_checker_worker2_ast['isIdentifier'] >[ 0 ]
	type $mol_build_checker_worker2_diagnostic = ReturnType< $mol_build_checker_worker2_program['getSemanticDiagnostics'] >[ number ]
	type $mol_build_checker_worker2_project_id = import('typescript7/sync').SyntheticProjectId

	export class $mol_build_checker_worker2 extends $mol_object implements $mol_build_checker_shared {
		root() { return this.worker_data().root ?? '' }

		started(id: string) {
			if ( ! this.$.$mol_rpc_worker.is_main() ) return false
			new $mol_wire_atom( id, ()=> this.start() ).fresh()
			return true
		}

		protected config_path() { return this.worker_data().config_path }

		protected config_file() {
			const path = this.config_path()
			return path
				? this.$.$mol_file.absolute(path)
				: this.$.$mol_file.absolute(this.root()).resolve('tsconfig.json')
		}

		protected ts() {
			return $node['typescript7/sync'] as $mol_build_checker_worker2_sync
		}

		protected ast() {
			return $node['typescript7/ast'] as $mol_build_checker_worker2_ast
		}

		protected api_cache = undefined as undefined | $mol_build_checker_worker2_api
		protected api() {
			if (this.api_cache) return this.api_cache
			const ts = this.ts()
			return this.api_cache = new ts.API({ cwd: this.root() || '.' })
		}

		protected config_cache = null as null | $mol_build_checker_worker2_config
		protected config() {
			if (this.config_cache) return this.config_cache

			const ts = this.ts()
			const api = this.api()
			const parsed = api.parseConfigFile(this.config_file().path())
			if (parsed.errors.length) throw new Error(ts.formatDiagnostics(parsed.errors, api))

			return this.config_cache = parsed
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

		protected roots = new Set<string>()
		protected roots_changed = false

		remove(to_remove: readonly string[]) {
			for (const path of to_remove) {
				if (this.roots.delete(path)) this.roots_changed = true
				delete this.errors[path]
			}
			delete this.errors['']
		}

		protected errors = {} as Record<string, string[]>

		protected snapshot_current = undefined as undefined | $mol_build_checker_worker2_snapshot

		protected snapshot(changed: readonly string[]) {
			const compilerOptions = this.config().options

			const prev = this.snapshot_current
			this.snapshot_current = ! this.snapshot_current
				? this.api().createSnapshot({ createPrograms: [{ rootFiles: [ ... this.roots ], compilerOptions }]})
				: this.snapshot_current.update({
					fileNotifications: { changed: changed as string[] },
					reconfigurePrograms: ! this.roots_changed ? undefined : [{
						id: this.snapshot_current.getProjects()[0].id as $mol_build_checker_worker2_project_id,
						rootFiles: [ ... this.roots ],
						compilerOptions,
					}],
					ensurePrograms: true,
				})

			this.roots_changed = false

			return [ prev, this.snapshot_current ] as const
		}

		recheck(changed: readonly string[]) {
			const start = Date.now()
			this.$.$mol_log3_come({
				place: this,
				message: 'Rechecking',
				changed: changed.length,
			})

			const errors = this.errors
			delete errors['']

			for (const path of changed) {
				delete errors[path]
				if (! this.roots.has(path)) {
					this.roots.add(path)
					this.roots_changed = true
				}
			}
			const [old_snapshot, snapshot] = this.snapshot(changed)

			const program = snapshot.getProjects()[0].program
			const old_program = old_snapshot?.getProjects()[0]?.program

			const queue = [ ... changed ]

			const dependents = new $mol_build_checker_dependents(this.roots)
			dependents.read = path => program.getSourceFile(path)?.text

			let path
			let errors_count = 0
			while ((path = queue.shift()) !== undefined) {
				if (dependents.is_checked(path)) continue

				const source_file = program.getSourceFile(path)
				if (! source_file) continue

				delete errors[path]

				for (const diagnostic of program.getSemanticDiagnostics(path)) {
					if (! diagnostic.fileName) {
						errors[''] ??= []
						errors[''].push(this.ts().flattenDiagnosticMessage(diagnostic, '\n'))
						errors_count++
						continue
					}

					const name = diagnostic.fileName
					if (! errors[name]) errors[name] = []
					errors_count++
					errors[name].push(this.format_diagnostic(diagnostic, program))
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

			old_snapshot?.dispose()

			this.$.$mol_log3_done({
				place: this,
				message: 'Rechecked',
				errors_count,
				duration: `${ Date.now() - start }ms`,
			})

			return { errors }
		}

		protected declaration_text(
			program: $mol_build_checker_worker2_program,
			source_file: $mol_build_checker_worker2_source_file,
		) {
			if (source_file.isDeclarationFile) return source_file.text

			for (const [ file_name, output ] of program.getDeclarationEmit([ source_file.fileName ]).outputFiles) {
				if (file_name.endsWith('.d.ts')) return output.text
			}

			return ''
		}

		protected export_names(source_file: $mol_build_checker_worker2_source_file) {
			const ast = this.ast()
			const names = new Set<string>()

			const add = (name: $mol_build_checker_worker2_node | undefined) => {
				if (name && ast.isIdentifier(name)) names.add(name.text)
			}
			const visit = (node: $mol_build_checker_worker2_node) => {
				if (ast.canHaveModifiers(node)) {
					const exported = node.getModifiers()?.some(mod => mod.kind === ast.SyntaxKind.ExportKeyword)
					if (exported) {
						if (
							ast.isClassDeclaration(node)
							|| ast.isInterfaceDeclaration(node)
							|| ast.isTypeAliasDeclaration(node)
							|| ast.isFunctionDeclaration(node)
							|| ast.isEnumDeclaration(node)
							|| ast.isModuleDeclaration(node)
						) {
							add(node.name)
						} else if (ast.isVariableStatement(node)) {
							for (const declaration of node.declarationList.declarations) add(declaration.name)
						}
					}
				}
				node.forEachChild(visit)
			}

			source_file.forEachChild(visit)
			return names
		}

		protected format_diagnostic(
			diagnostic: $mol_build_checker_worker2_diagnostic,
			host: Parameters< $mol_build_checker_worker2_sync['formatDiagnostics'] >[ 1 ],
		) {
			return this.ts().formatDiagnostics([ diagnostic ], host).replace(/\n$/, '')
		}

		transpile(name_text: Record<string, string>, is_module?: boolean) {
			const ts = this.ts()
			const api = this.api()
			const parsed = this.config()
			const compilerOptions = is_module
				? { ... parsed.options, module: ts.ModuleKind.CommonJS, noEmitHelpers: false }
				: parsed.options

			const result = {} as Record<string, $mol_build_checker_transpile_item>

			for (const name of Object.keys(name_text)) {
				const src = name_text[name]
				const fileName = name.replace(/\.d\.ts$/, '.ts')
				const res = api.transpileModule(src, { compilerOptions, fileName, reportDiagnostics: true })

				const map = JSON.parse(res.sourceMapText!) as $mol_sourcemap_raw
				const text = this.$.$mol_sourcemap_strip(res.outputText)
				const diagnostic = res.diagnostics?.[0]
				const message = diagnostic ? this.format_diagnostic(diagnostic, api) : undefined

				result[name] = message ? { error: { message } } : { map, text }
			}

			return result
		}
	}
}
