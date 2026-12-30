namespace $ {
	export type $mol_ts_slice_host = {
		usages_remove(sources: Iterable<$mol_file>): void
		errors(): Iterable<$mol_ts_diag>
		hints(): Iterable<$mol_ts_diag>
	}

	export class $mol_ts_slice extends $mol_object {
		constructor(
			protected sources: ReadonlySet<$mol_file>,
			protected host: $mol_ts_slice_host
		) {
			super()
		}

		override destructor() { this.host.usages_remove(this.sources) }

		errors() {
			const sources = this.sources
			const result = []
			for (const diag of this.host.errors()) if ( sources.has(diag.file) ) result.push(diag)

			return result
		}

		hints() {
			const sources = this.sources
			const result = []
			for (const diag of this.host.hints()) if ( sources.has(diag.file) ) result.push(diag)

			return result
		}
	}
}
