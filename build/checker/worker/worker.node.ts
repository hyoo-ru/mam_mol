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

		protected options() {
			if (this._options) return this._options

			const res = $node.typescript.parseJsonConfigFileContent( this.config_json() , $node.typescript.sys, '.' )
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
			try {
				this.host()
				$mol_wire_async(this.remote()).status('ok')
			} catch(error) {
				if ($mol_promise_like(error)) $mol_fail_hidden(error)
				this.$.$mol_fail_log(error)
				process.exit(1)
			}
		}

		protected run() {}

		protected watchers = {} as Record<string, ( path : string , kind : number )=> void>
		protected errors = {} as Record<string, string[]>

		remove(to_remove: readonly string[]) { this.host_paths([], to_remove) }

		// Do not place async logic here, to prevent recheck calls race
		recheck(changed: readonly string[]) {
			this.host_paths(changed)

			for (const path of changed) {
				const mark_changed = this.watchers[path]
				if (! mark_changed) continue
				delete this.errors[path]
				mark_changed(path, 2)
			}

			this.run()

			console.log('recheck done, len=', Object.keys(this.errors))

			const errors = this.errors

			return { errors }
		}

		transpile(name_text: Record<string, string>, is_module?: boolean) {
			const opts = this.options()
			const ts = $node.typescript
			const compilerOptions = is_module
				? { ...opts, module: ts.ModuleKind.CommonJS, noEmitHelpers: false }
				: opts
			const root = this.root()

			const result = {} as Record<string, $mol_build_checker_transpile_item>

			const reportDiagnostics = true
			for (const name of Object.keys(name_text)) {
				const src = name_text[name]
				const fileName = name.replace( /\.d\.ts$/, '.ts' )
				const res = ts.transpileModule( src , { compilerOptions, fileName, reportDiagnostics } )

				const map = JSON.parse( res.sourceMapText! ) as $mol_sourcemap_raw
				const text = this.$.$mol_sourcemap_strip(res.outputText)
				const message = ! res.diagnostics?.length ? undefined : ts.formatDiagnostic( res.diagnostics[0] , {
					getCurrentDirectory : ()=> root ,
					getCanonicalFileName : ( path : string )=> path.toLowerCase() ,
					getNewLine : ()=> '\n' ,
				})

				result[name] = message ? { error: { message } } : { map, text }
			}

			return result
		}

		@ $mol_mem
		protected host() {
			const options = this.options()
			const root = this.root()
			const host = $node.typescript.createWatchCompilerHost(
				[],
				
				{
					... options,
					emitDeclarationOnly : true,
				},
				
				{
					... $node.typescript.sys ,
					watchDirectory: ( path, cb ) => ({ close() {} }),
					writeFile : (path , data )=> {},
					setTimeout : ( cb : any )=> {
						this.run = cb
					} ,
					watchFile : (path:string, cb:(path:string,kind:number)=>any )=> {
						this.watchers[path] = cb
						return { close(){ } }
					},
				},
				
				$node.typescript.createEmitAndSemanticDiagnosticsBuilderProgram,

				( diagnostic )=> {

					if( diagnostic.file ) {

						const error = $node.typescript.formatDiagnostic( diagnostic , {
							getCurrentDirectory : ()=> root ,
							getCanonicalFileName : ( path : string )=> path.toLowerCase() ,
							getNewLine : ()=> '\n' ,
						})
						const name = diagnostic.file.getSourceFile().fileName
						if (!this.errors[name]) this.errors[name] = []
						this.errors[name].push(error)
					} else {
						const text = diagnostic.messageText
						this.$.$mol_log3_fail({
							place : `${this}.host()` ,
							message: typeof text === 'string' ? text : text.messageText ,
						})
					}
					
				} ,

				()=> {}, //watch reports
				
				[], // project refs
				
				{ // watch options
					synchronousWatchDirectory: true,
					watchFile: 5,
					watchDirectory: 0,
				},
				
			)

			const service = $node.typescript.createWatchProgram( host )

			return { service, host, destructor: () => service.close() }
		}

		protected host_paths(add?: readonly string[], remove?: readonly string[]) {
			const { service, host } = this.host()
			const prev = host.rootFiles

			let next: undefined | string[]

			if (remove?.length) {
				const remove_set = new Set(remove)
				for (const add_path of add ?? []) remove_set.delete(add_path)

				next = remove_set.size === 0 ? prev : prev.filter(path => ! remove_set.has(path))
				if (next.length === prev.length) next = undefined

				for (const path of remove_set) {
					delete this.watchers[path]
					delete this.errors[path]
				}
			}

			if (add?.length) {
				const add_set = new Set(add)
				for (const path of (next ?? prev)) add_set.delete(path)
				next = add_set.size === 0 ? next : [ ...(next ?? prev), ... add_set]
			}

			if (next) service.updateRootFileNames(next)

			return host.rootFiles
		}
	}

}
