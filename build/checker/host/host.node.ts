namespace $ {
	export class $mol_build_checker_host extends $mol_object implements $mol_build_checker_slice_host {
		static worker_uri() { return __filename }

		checker_max_mem() {
			return Number( this.$.$mol_env().MOL_BUILD_CHECKER_MAX_MEM || this.checker_max_mem_default() )
		}

		checker_max_mem_default() { return 2560 }

		root() { return '.' }

		@ $mol_mem
		protected lsp() {
			return this.$.$mol_build_checker_lsp.make({
				root: () => this.root(),
			})
		}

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
						root: this.root(),
						pipe: this.lsp().pipe(),
					}
				}),
				uri: () => this.worker_uri(),
			})
		}

		remote() { return this.checker().remote() }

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
			const batch = { [path]: text} //$mol_wire_sync(this).batch_add(text, path)

			const all = remote.transpile(batch)
			const item  = all?.[path]
			if (item.error) throw new Error(item.error.message, { cause: item.error.cause })

			const file = src.relate()

			return { text: item.text, map: { ... item.map, file, sources: [ file ] } }

		}

		readonly path_map = new Map<$mol_file, [ usages: number, version: number | bigint ]>()

		protected path_map_gc_apply() {
			const remote = this.remote()

			const to_remove = [] as string[]
			for (const [file, [ usages ] ] of this.path_map) {
				if (usages > 0) continue
				to_remove.push(file.path())
				this.path_map.delete(file)
			}

			if (! to_remove.length) return
			$mol_wire_async(remote).remove(to_remove)
		}

		path_map_gc() {
			new $mol_after_frame(() => this.path_map_gc_apply())
		}

		// mem_key будет не экономичен по памяти тут
		// нельзя перезапускать - сломается счетчик ссылок в slice
		slice(sources: readonly $mol_file[]) {
			return this.$.$mol_build_checker_slice.make({
				sources: $mol_const(sources),
				host: () => this,
			})
		}

	}
}
