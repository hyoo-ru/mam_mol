namespace $ {
	export type $mol_ts_slice_host = {
		usages_remove(sources: readonly $mol_file[]): void
		errors(): readonly $mol_ts_diag[]
		hints(): readonly $mol_ts_diag[]
	}

	export class $mol_ts_slice extends $mol_object {
		constructor(
			protected sources: readonly $mol_file[],
			protected host: $mol_ts_slice_host
		) {
			super()
		}

		override destructor() { this.host.usages_remove(this.sources) }

		errors() { return this.host.errors() }
		hints() { return this.host.hints() }
	}
}
