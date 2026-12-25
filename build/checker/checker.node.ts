namespace $ {

	export type $mol_build_checker_transpile_item = {
		error: {
			message: string
			cause?: unknown
		}
		map?: undefined
		text?: undefined
	} | {
		error?: undefined
		map: $mol_sourcemap_raw,
		text: string
	}

	export type $mol_build_checker_shared = {
		recheck(next?: readonly string[]): $mol_build_checker_changes | null
		remove(next?: readonly string[]): void
		transpile(files: Record<string, string>, is_module?: boolean): Record<string, $mol_build_checker_transpile_item>
	}

	export type $mol_build_checker_shared_api = {
		status(ok: 'ok'): void
	}

	export type $mol_build_checker_changes = {
		errors: Record<string, string[]>
	}

	export type $mol_build_checker_shared_data = {
		root: string
		config_path?: string
		pipe?: string
	}


}
