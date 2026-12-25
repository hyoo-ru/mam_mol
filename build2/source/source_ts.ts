namespace $ {

	export class $mol_build2_source_ts extends $mol_build2_source_js {

		static override match( file: $mol_file ): boolean {
			return /tsx?$/.test( file.ext() )
		}

		@ $mol_mem
		override deps() {
			const deps = new $mol_build2_source_deps()

			for( const [ dep, priority ] of this.resolved().file_deps ) {
				deps.add_prio( dep, priority )
			}

			const file = this.file()
			const name = file.name()
			const root = this.root()
			const root_dir = root.dir()

			if( /\.tsx$/.test( name ) ) deps.add_prio( this.lookup( 'mol/jsx' ), 0 )

			if( /\.test\.tsx?$/.test( name ) && file.relate( root_dir ) !== 'mol/test/test.test.ts' ) {
				deps.add_prio( this.lookup( 'mol/test' ), 0 )
			}

			return deps
		}

		@ $mol_mem
		module() {
			return this.resolved().module
		}

	}

}
