namespace $ {

	export type $mol_sourcemap_segment = [number] | [number, number, number, number] | [number, number, number, number, number]
	export type $mol_sourcemap_line = $mol_sourcemap_segment[]
	export type $mol_sourcemap_mappings = $mol_sourcemap_line[]

	export interface $mol_sourcemap_section {
		offset: { line: number, column: number }
		map: $mol_sourcemap_raw
	}

	export interface $mol_sourcemap_raw {
		version: number
		sources?: string[]
		names?: string[]
		sourceRoot?: string
		sourcesContent?: (string | null)[]
		mappings?: string
		sections?: $mol_sourcemap_section[]
		file?: string
	}

}

