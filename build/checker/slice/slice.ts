namespace $ {
	export type $mol_build_checker_slice_usage = [ usages: number, version: number | bigint ]

	export type $mol_build_checker_slice_host = {
		usages_remove(sources: readonly $mol_file[]): void
		state(source: readonly $mol_file[]): $mol_build_checker_changes | null
	}

	export class $mol_build_checker_slice extends $mol_object {
		constructor(
			protected sources: readonly $mol_file[],
			protected host: $mol_build_checker_slice_host
		) { super() }

		override destructor() { this.host.usages_remove(this.sources) }

		@ $mol_mem
		state() { return this.host.state(this.sources) }

	}
}
