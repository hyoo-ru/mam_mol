namespace $ {
	export class $mol_build_checker_slice extends $mol_object {
		constructor() {
			super()
			this.slice_add()
		}

		sources() { return [] as readonly $mol_file[] }
		remote() { return null! as $mol_build_checker_shared }
		override destructor() { this.slice_remove() }

		protected static readonly paths_map = {} as Record<string, [ usages: number, version: number | bigint ]>
		protected get paths_map() { return this.$.$mol_build_checker_slice.paths_map }

		protected slice_remove() {
			const sources = this.sources()
			const remote = this.remote()
			const pm = this.paths_map
			const to_remove = [] as string[]

			for (const source of sources) {
				const path = source.path()

				if ( ! pm[path] ) continue
				if (--pm[path][0] > 0) continue

				delete pm[path]
				to_remove.push(path)
			}

			if (! to_remove.length) return

			const task = $mol_wire_async(() => remote.remove(to_remove))
			task()
		}

		@ $mol_mem
		state() {
			const remote = this.remote()
			const pm = this.paths_map

			const changed = [] as string[]
			const versions = [] as (number | bigint)[]

			for (const source of this.sources()) {
				const path = source.path()
				const version = source.version()

				if (! pm[path] || pm[path][1] === version) continue
				changed.push(path)
				versions.push(version)
			}

			if (! changed.length) return

			const result = remote.recheck(changed)

			for (let i = 0; i < changed.length; i++) {
				pm[changed[i]][1] = versions[i]
			}

			return result
		}

		protected slice_add() {
			const sources = this.sources()
			const pm = this.paths_map
			const added = [] as string[]

			for (const source of sources) {
				const path = source.path()
				if ( ! (path in pm) ) {
					pm[path] = [0, 0]
					added.push(path)
				}
				pm[path][0]++
			}
		}

	}
}
