namespace $ {
	export class $mol_build_checker_worker extends $mol_object {
		static worker_uri() { return __filename }

		checker_max_mem() {
			return Number( this.$.$mol_env().MOL_BUILD_CHECKER_MAX_MEM || this.checker_max_mem_default() )
		}

		checker_max_mem_default() { return 2560 }

		root() { return '.' }
		protected worker_uri() { return this.$.$mol_build_checker_worker.worker_uri() }

		paths() { return [] as readonly string[] }
		@ $mol_mem
		protected checker() {
			const handlers: $mol_build_checker_remote = {
				changes: changes => this.add(changes),
				status: () => {},
			}
			const paths = this.paths()

			const root = this.root()
			const checker = this.$.$mol_rpc_worker.make<typeof $mol_rpc_worker<$mol_build_checker_shared>>({
				options: $mol_const({
					resourceLimits: {
						maxOldGenerationSizeMb: this.checker_max_mem(),
					},
					workerData: {
						paths,
						root,
					}
				}),
				uri: () => this.worker_uri(),
				handlers: () => handlers,
			})

			return checker
		}

		remote() { return this.checker().remote() }

		transpile(txt: string, is_module?: boolean, file_name?: string) {
			return this.remote().transpile(txt, is_module, file_name)
		}

		add(changes: $mol_build_checker_changes) {}

	}
}
