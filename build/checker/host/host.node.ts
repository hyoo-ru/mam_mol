namespace $ {
	export class $mol_build_checker_host extends $mol_object {
		static worker_uri() { return __filename }

		checker_max_mem() {
			return Number( this.$.$mol_env().MOL_BUILD_CHECKER_MAX_MEM || this.checker_max_mem_default() )
		}

		checker_max_mem_default() { return 2560 }

		root() { return '.' }

		protected worker_uri() { return this.$.$mol_build_checker_host.worker_uri() }

		@ $mol_mem
		protected checker() {
			const handlers: $mol_build_checker_shared_api = {
				status: () => {}
			}

			return this.$.$mol_rpc_worker.make<typeof $mol_rpc_worker<$mol_build_checker_shared>>({
				handlers: () => handlers,
				options: $mol_const({
					resourceLimits: {
						maxOldGenerationSizeMb: this.checker_max_mem(),
					},
					workerData: {
						root: this.root()
					}
				}),
				uri: () => this.worker_uri(),
			})
		}

		protected remote() { return this.checker().remote() }

		protected batch = {} as Record<string, string>
		protected batch_waiter = null as null | Promise<Record<string, string>>

		batch_add(text: string, name: string) {
			this.batch[name] = text
			this.batch_waiter = this.batch_waiter ?? new Promise<Record<string, string>>(done => setTimeout(() => {
				const batch = this.batch
				this.batch = {}
				this.batch_waiter = null
				done(batch)
			}, 60))

			return this.batch_waiter.then(batch => batch)
		}

		@ $mol_mem_key
		transpiled(src: $mol_file) {
			const text = src.text()
			const path = src.path()

			if( ! /\.tsx?$/.test( src.name() ) ) return {
				text: this.$.$mol_sourcemap_strip(text),
				map: this.$.$mol_sourcemap_from_file(src)
			}

			const remote = this.remote()
			const batch = $mol_wire_sync(this).batch_add(text, path)

			const all = remote.transpile(batch)
			const item  = all?.[path]
			if (item.error) throw new Error(item.error.message, { cause: item.error.cause })

			const file = src.relate()

			return { text: item.text, map: { ... item.map, file, sources: [ file ] } }

		}

		// mem_key будет не экономичен по памяти тут
		// нельзя перезапускать - сломается счетчик ссылок в slice
		slice(sources: readonly $mol_file[]) {
			return this.$.$mol_build_checker_slice.make({
				sources: $mol_const(sources),
				remote: () => this.remote(),
			})
		}

	}
}
