namespace $ {

	export class $mol_build2_source_ts extends $mol_build2_source {

		static override match( file: $mol_file ): boolean {
			return /tsx?$/.test( file.ext() )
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

			for( const [ dep, priority ] of this.resolved().deps ) {
				this.dep_add( deps, dep, priority )
			}

			this.implicit_deps_add( deps )
			return deps
		}

		@ $mol_mem
		module() {
			return this.resolved().module
		}

		implicit_deps_add( deps: Map< $mol_file, number > ) {
			const file = this.file()

			if( /\.tsx$/.test( file.name() ) ) this.dep_add( deps, this.lookup( 'mol/jsx' ), 0 )

			if( /\.test\.tsx?$/.test( file.name() ) && file.relate( this.root().dir() ) !== 'mol/test/test.test.ts' ) {
				this.dep_add( deps, this.lookup( 'mol/test' ), 0 )
			}
		}

	}

}
