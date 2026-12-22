namespace $ {

	export class $mol_build2_source_ts extends $mol_build2_source_js {

		static override match( file: $mol_file ): boolean {
			return /tsx?$/.test( file.ext() )
		}

		@ $mol_mem
		override deps() {
			const deps = new Map< $mol_file, number >()

			for( const [ dep, priority ] of this.resolved().file_deps ) {
				this.dep_add( deps, dep, priority )
			}

			const file = this.file()
			const name = file.name()
			const root = this.root()
			const root_dir = root.dir()

			if( /\.tsx$/.test( name ) ) this.dep_add( deps, this.lookup( 'mol/jsx' ), 0 )

			if( /\.test\.tsx?$/.test( name ) && file.relate( root_dir ) !== 'mol/test/test.test.ts' ) {
				this.dep_add( deps, this.lookup( 'mol/test' ), 0 )
			}

			return deps
		}

		@ $mol_mem
		module() {
			return this.resolved().module
		}

	}

}
