namespace $ {
	export class $mol_ts_ensure_npm extends $mol_object implements $mol_ts_ensure_plugin {
		root() { return $mol_file.absolute('') }

		@ $mol_mem_key
		version(path: string) {
			if (! this.ensure(path)) return null
			const name = this.mod_name(path)
			if (! name) return null

			const dir = this.$.$mol_file.absolute( path ).path()

			return this.$.$node_version(name, dir)
		}

		@ $mol_mem_key
		protected mod_name(path: string) {
			const mod = this.$.$mol_file.absolute( path )
			const parent = mod.parent()
			const node = this.root().resolve( 'node' )
			const node_modules = this.root().resolve( 'node_modules' )
			const name = mod.name()

			if (
				[ node, node_modules ].includes( parent )
				&& name !== 'node'
				&& ! name.startsWith('@')
			) return name

			const parent_name = parent.name()

			if (
				[ node, node_modules ].includes( parent.parent() )
				&& parent_name.startsWith('@')
			) return `${parent_name}/${name}`

			return null
		}

		@ $mol_mem_key
		ensure( path : string ) {
			const mod_name = this.mod_name(path)
			if (! mod_name ) return false
			this.$.$mol_file.unwatched( ()=> this.$.$node_autoinstall(mod_name), '.' )
			return true
		}

	}
}

