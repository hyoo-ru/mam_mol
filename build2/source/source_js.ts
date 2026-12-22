namespace $ {

	export class $mol_build2_source_js extends $mol_build2_source {

		static override match( file: $mol_file ): boolean {
			return /\.js$/.test( file.ext() )
		}

		@ $mol_mem
		resolved() {
			const deps = new Map< $mol_file, number >()

			const result = this.root().resolve(
				this.file().text(),
				event => this.event_add( deps, event ),
			)

			return { ... result, deps }
		}

		@ $mol_mem
		override deps() {
			const deps = super.deps()
			const file = this.file()

			if( /(^|\/)node_modules\//.test( file.relate( this.root().dir() ) ) ) return deps

			for( const [ dep, priority ] of this.resolved().deps ) {
				this.dep_add( deps, dep, priority )
			}

			return deps
		}

	}

}
