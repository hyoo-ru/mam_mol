namespace $ {

	export class $mol_build2_source_js extends $mol_build2_source {

		static override match( file: $mol_file ): boolean {
			return /\.js$/.test( file.ext() )
		}

		@ $mol_mem
		override resolved() {
			const file_deps = new Map< $mol_file, number >()

			const result = this.root().resolve(
				this.file().text(),
				event => this.event_add( file_deps, event ),
			)

			return { ... result, file_deps }
		}

		@ $mol_mem
		override deps() {
			const deps = new Map< $mol_file, number >()
			const file = this.file()
			const root = this.root()
			const root_dir = root.dir()

			if( /(^|\/)node_modules\//.test( file.relate( root_dir ) ) ) return deps

			for( const [ dep, priority ] of this.resolved().file_deps ) {
				this.dep_add( deps, dep, priority )
			}

			return deps
		}

	}

}
