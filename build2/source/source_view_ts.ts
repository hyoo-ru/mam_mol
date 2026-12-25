namespace $ {

	export class $mol_build2_source_view_ts extends $mol_build2_source {

		static override match( file: $mol_file ): boolean {
			return /\.view(?:\.css)?\.tsx?$/.test( file.name() )
		}
		
		@ $mol_mem
		override deps() {
			const deps = super.deps()
			
			const file = this.file()
			
			const tree = this.$.$mol_file.absolute( file.path().replace( /(?:\.css)?\.tsx?$/ , '\.tree' ) )
			deps.set( tree, 0 )

			return deps
		}

	}

}
