namespace $ {

	export class $mol_build2_source_view_tree extends $mol_build2_source {

		static override match( file: $mol_file ): boolean {
			return /\.view\.tree$/.test( file.name() )
		}

		@ $mol_mem
		override deps() {
			const deps = super.deps()
			deps.set( this.lookup( 'mol/type/enforce' ), 0 )
			return deps
		}

	}

}
