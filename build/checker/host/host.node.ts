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

		protected file_usages = new Map<$mol_file, $mol_build_checker_slice_usage>()

		protected usages_update() {
			const remote = this.remote()

			const to_remove = [] as string[]
			for (const [file, [ usages ] ] of this.file_usages) {
				if (usages > 0) continue
				to_remove.push(file.path())
				this.file_usages.delete(file)
			}

			if (! to_remove.length) return

			$mol_wire_async(remote).remove(to_remove)
		}

		usages_remove(sources: readonly $mol_file[]) {
			const usages = this.file_usages
			let changed = false
			for (const source of sources) {
				const usage = usages.get(source)
				if ( ! usage?.[0] ) continue
				changed = true
				--usage[0]
			}

			if (! changed) return

			new $mol_after_frame(() => this.usages_update())
		}

		state(sources: readonly $mol_file[]) {
			const changed = [] as string[]
			const usages = this.file_usages

			for (const source of sources) {
				const path = source.path()
				const version = source.version()

				let usage = usages.get(source)
				if (! usage) usages.set(source, usage = [1, 0])
				if (usage[1] === version) continue
				// rec[1] = source.version() // не идемпотентно, recheck - асинхронный
				changed.push(path)
			}

			const result = this.remote().recheck(changed)

			if (! changed.length) return result

			for (const source of sources) {
				const usage = usages.get(source)
				if (usage) usage[1] = source.version()
			}

			return result
		}

		// mem_key будет не экономичен по памяти тут
		// нельзя перезапускать - сломается счетчик ссылок в slice
		slice_make(sources: readonly $mol_file[]) { return new this.$.$mol_build_checker_slice(sources, this) }

	}
}
