namespace $ {

	export class $mol_build2_source_deps extends Map< $mol_file, number > {

		add_prio( dep: $mol_file, priority: number ) {
			const existed = this.get( dep ) ?? Number.NEGATIVE_INFINITY
			if( existed < priority ) this.set( dep, priority )
		}

	}

}
