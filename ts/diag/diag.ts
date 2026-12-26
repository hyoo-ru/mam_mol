namespace $ {
	export type $mol_ts_diag_pos = {
		line: number
		character: number
	}

	export type $mol_ts_diag_range = {
		start: $mol_ts_diag_pos
		end: $mol_ts_diag_pos
	}

	export type $mol_ts_diag_item = {
		range: $mol_ts_diag_range
		severity?: 1 | 2 | 3 | 4
		code?: number | string
		source?: string
		message: string
		tags?: readonly number[]
		relatedInformation?: readonly unknown[]
	}

	export type $mol_ts_lsp_transpiled = {
		map: $mol_sourcemap_raw,
		text: string
	}

	export type $mol_ts_diag_patch = {
		kind: 'full' | 'unchanged'
		resultId?: string
		items: readonly $mol_ts_diag_item[]
	}

	export class $mol_ts_diag extends $mol_object {
		constructor(
			readonly file: $mol_file,
			public result_id: string | undefined = undefined,
			public usages: number = 0,
			public version: number | bigint = file.version()
		) { super() }

		need_rdeps = false

		@ $mol_mem
		formatted() {
			const name = this.file.path()
			return this.items().map(diag => $mol_ts_diag_format(name, diag))
		}

		toString() {
			return this.formatted().join('\n')
		}

		@ $mol_mem
		items(next?: readonly $mol_ts_diag_item[]) {
			return next ?? []
		}
	}

	function severity_name(severity: number | undefined) {
		return severity === 2 ? 'warning'
			: severity === 3 ? 'info'
			: severity === 4 ? 'hint'
			: 'error'
	}

	function $mol_ts_diag_format(file: string, diag: $mol_ts_diag_item) {
		const { line, character } = diag.range.start
		const code = diag.code === undefined ? '' : ` TS${diag.code}`
		return `${file}(${line + 1},${character + 1}): ${severity_name(diag.severity)}${code}: ${diag.message}`
	}

}
