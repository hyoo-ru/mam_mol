namespace $ {
	export type $mol_ts_diag_pos = {
		line: number
		character: number
	}

	export type $mol_ts_diag_range = {
		start: $mol_ts_diag_pos
		end: $mol_ts_diag_pos
	}

	export enum $mol_ts_diag_severity {
		error = 1,
		warning = 2,
		info = 3,
		hint = 4,
	}

	export enum $mol_ts_diag_tag {
		unnecessary = 1,
		deprecated = 2,
	}

	export type $mol_ts_diag_item = {
		range: $mol_ts_diag_range
		severity?: $mol_ts_diag_severity | undefined
		code?: number | string | undefined
		source?: string | undefined
		message: string
		tags?: readonly $mol_ts_diag_tag[] | undefined
		relatedInformation?: readonly unknown[] | undefined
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

	export function $mol_ts_diag_uri(path: string) {
		const url = new URL('file:')
		url.pathname = path
		return url.href
	}

	export class $mol_ts_diag extends $mol_object {
		constructor(
			readonly file: $mol_file,
			public result_id: string | undefined = undefined,
			public usages = 0,
			// file.text() нужно запомнить на момент diag_diff, чтобы отслеживать изменения
			// и не запускать повторную диагностику для того же текста
			public text: string | null = null,
		) { super() }

		rechecked() {
			this.hints(null)
			this.errors(null)
		}

		// Кэш имён экспорта файла с прошлой проверки; null — ещё не вычислялся.
		// Нужен, чтобы при удалении или переименовании экспорта
		// перепроверить все файлы, которые ссылались на старые имена.
		exports = null as null | Set<string>

		uri() { return $mol_ts_diag_uri(this.file.path()) }

		identifiers() { return this.file.text().matchAll( /[$A-Za-z_][\w$]*/g ) }

		protected hint_items = null as null | $mol_ts_diag_item[]

		@ $mol_mem
		hints(next?: null | $mol_ts_diag_item) {
			if (next === null) this.hint_items = null
			if (next) (this.hint_items ??= []).push(next)
			return this.hint_items ?? []
		}

		protected error_items = null as null | $mol_ts_diag_item[]

		@ $mol_mem
		errors(next?: null | $mol_ts_diag_item) {
			if (next === null) this.error_items = null
			if (next) (this.error_items ??= []).push(next)
			return this.error_items ?? []
		}
	}

	function severity_name(severity: $mol_ts_diag_severity | undefined) {
		return severity === $mol_ts_diag_severity.warning ? 'warning'
			: severity === $mol_ts_diag_severity.info ? 'info'
			: severity === $mol_ts_diag_severity.hint ? 'hint'
			: 'error'
	}

	export function $mol_ts_diag_format(file: string, diag: $mol_ts_diag_item) {
		const { line, character } = diag.range.start
		const code = diag.code === undefined ? '' : ` TS${diag.code}`
		return `${file}(${line + 1},${character + 1}): ${severity_name(diag.severity)}${code}: ${diag.message}`
	}

	export function $mol_ts_diag_item_from_ts(
		diag: Parameters< typeof import('typescript7/async')['formatDiagnostics'] >[0][number],
	): $mol_ts_diag_item {
		const ts = $node['typescript7/async'] as typeof import('typescript7/async')
		const start = diag.startPosition ?? { line: 0, character: 0 }
		const end = diag.endPosition ?? start
		const tags = [] as $mol_ts_diag_tag[]
		if (diag.reportsUnnecessary) tags.push($mol_ts_diag_tag.unnecessary)
		if (diag.reportsDeprecated) tags.push($mol_ts_diag_tag.deprecated)

		const severity = diag.category === ts.DiagnosticCategory.Error ? $mol_ts_diag_severity.error
			: diag.category === ts.DiagnosticCategory.Warning ? $mol_ts_diag_severity.warning
			: diag.category === ts.DiagnosticCategory.Message ? $mol_ts_diag_severity.info
			: $mol_ts_diag_severity.hint

		return {
			range: {
				start: { line: start.line, character: start.character },
				end: { line: end.line, character: end.character },
			},
			severity,
			code: diag.code,
			source: diag.source,
			message: ts.flattenDiagnosticMessage(diag, '\n'),
			tags: tags.length ? tags : undefined,
			relatedInformation: diag.relatedInformation?.length ? diag.relatedInformation : undefined,
		}
	}

}
