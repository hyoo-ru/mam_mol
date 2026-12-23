namespace $ {
	export type $mol_build_checker_slice_host = {
		remote(): $mol_build_checker_shared
		path_map: Map<$mol_file, [ usages: number, version: number | bigint ]>
		path_map_gc(): void
	}

	export class $mol_build_checker_slice extends $mol_object {
		sources() { return [] as readonly $mol_file[] }
		host(): $mol_build_checker_slice_host { return null! }

		protected remote() { return this.host().remote() }
		protected paths_map() { return this.host().path_map }

		override destructor() {
			const pm = this.paths_map()
			for (const source of this.sources()) {
				const rec = pm.get(source)
				if ( ! rec?.[0] ) continue
				--rec[0]
			}
			this.host().path_map_gc()
		}

		protected added = false

		@ $mol_mem
		state() {
			const sources = this.sources()
			const pm = this.paths_map()

			if (! this.added) {
				for (const source of sources) {
					let rec = pm.get(source)
					if (! rec) pm.set(source, rec = [0, 0])
					rec[0]++
				}
				this.added = true
			}

			const remote = this.remote()

			const changed = [] as string[]

			for (const source of sources) {
				const path = source.path()
				const version = source.version()

				const rec = pm.get(source)
				if (! rec || rec[1] === version) continue
				// rec[1] = source.version() // не идемпотентно, recheck - асинхронный
				changed.push(path)
			}

			if (! changed.length) return

			const result = remote.recheck(changed)

			for (const source of sources) {
				const rec = pm.get(source)
				const version = source.version()
				if (! rec || rec[1] === version) continue
				rec[1] = version
			}

			return result
		}

	}
}
