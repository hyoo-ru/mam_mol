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

		protected snapshot = undefined as undefined | $mol_build_checker_worker2_snapshot
		protected snapshot_roots = ''
		protected roots = new Set<string>()

		remove(to_remove: readonly string[]) {
			for (const path of to_remove) {
				this.roots.delete(path)
				delete this.errors[path]
			}
			delete this.errors['']
		}

		protected errors = {} as Record<string, string[]>

		protected update_snapshot(changed: readonly string[]) {
			const ts = this.ts()
			const config = this.config()
			const roots = [ ... this.roots ]
			const signature = roots.join('\n')

			if (! this.snapshot) {
				this.snapshot = this.api().createSnapshot({
					createPrograms: [{ rootFiles: roots, compilerOptions: config.options }],
				})
				this.snapshot_roots = signature
				return this.snapshot
			}

			// Список корней меняется только при добавлении новых файлов или при remove().
			if (this.snapshot_roots === signature) {
				this.snapshot = this.snapshot.update({
					fileNotifications: { changed: [ ... changed ] },
					ensurePrograms: true,
				})
				return this.snapshot
			}

			const project = this.snapshot.getProjects()[0]
			this.snapshot = this.snapshot.update({
				fileNotifications: { changed: [ ... changed ] },
				reconfigurePrograms: [{
					id: project.id as $mol_build_checker_worker2_project_id,
					rootFiles: roots,
					compilerOptions: config.options,
				}],
				ensurePrograms: true,
			})
			this.snapshot_roots = signature
			return this.snapshot
		}

		recheck(changed: readonly string[]) {
			const errors = this.errors
			delete errors['']

			const old_snapshot = this.snapshot
			const old_program = old_snapshot?.getProjects()[0]?.program

			for (const path of changed) {
				delete errors[path]
				this.roots.add(path)
			}

			const snapshot = this.update_snapshot(changed)
			const program = snapshot.getProjects()[0].program
			const queue = [ ... changed ]
			const checked = new Set<string>()

			while (true) {
				const path = queue.shift()
				if (path === undefined) break
				if (checked.has(path)) continue
				checked.add(path)

				const source_file = program.getSourceFile(path)
				if (! source_file) continue

				delete errors[path]

				for (const diagnostic of program.getSemanticDiagnostics(path)) {
					const name = diagnostic.fileName ?? ''
					if (! diagnostic.fileName) {
						errors[''] ??= []
						errors[''].push(this.ts().flattenDiagnosticMessage(diagnostic, '\n'))
						continue
					}

					if (! errors[name]) errors[name] = []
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
				for (const dependent of this.dependents(names, checked)) {
					queue.push(dependent)
				}
			}

			if (old_snapshot && old_snapshot !== snapshot) old_snapshot.dispose()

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

		protected dependents(names: Set<string>, checked: Set<string>) {
			const result = [] as string[]
			if (! names.size) return result

			// Зависимость — вхождение name как отдельного $...-идентификатора.
			// Контекст не важен: код, комментарий или строка — всё считается.
			// '$mol_a' матчится в '// $mol_a.extend($mol_b)' и '"$mol_a"', но не в '$mol_abc'.
			const patterns = [ ... names ].map(name => new RegExp(
				`(?:^|[^\\w$])${ name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') }(?![\\w$])`
			))

			for (const path of this.roots) {
				if (checked.has(path)) continue

				let text: string
				try {
					text = $node.fs.readFileSync(path, 'utf8')
				} catch {
					continue
				}

				for (const pattern of patterns) {
					if (pattern.test(text)) {
						result.push(path)
						break
					}
				}
			}

			return result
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
