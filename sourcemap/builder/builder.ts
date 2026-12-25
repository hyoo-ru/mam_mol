namespace $ {
	const path = $node.path

	export class $mol_sourcemap_builder {
		version: number = 3

		protected sourceRoot: string
		protected separator_count: number
		protected line = 0

		constructor( dir: string, readonly separator = '', readonly file?: string ) {
			this.sourceRoot = dir && dir !== '.' ? (dir + '/') : ''
			this.separator += '\n'
			this.separator_count = separator.split('\n').length - 2
		}

		protected chunks: string[] = []
		protected sections: $mol_sourcemap_section[] = []

		get content() {
			return this.chunks.join('')
		}

		get sourcemap(): $mol_sourcemap_raw {
			return {
				version: this.version,
				file: this.file,
				sections: this.sections,
			}
		}

		toJSON() {
			return this.sourcemap
		}

		toString() {
			return JSON.stringify(this.toJSON())
		}

		protected add_chunk(content: string) {
			const { chunks } = this
			if (chunks.length !== 0) {
				chunks.push(this.separator)
				this.line += this.separator_count
			}
			const offset = this.line
			chunks.push(content)
			this.line += content.split('\n').length
			return offset
		}

		protected add_section(offset: number, map: $mol_sourcemap_raw) {
			this.sections.push({ offset: { line: offset, column: 0 }, map })
		}

		protected add_content(content: string, file?: string) {
			const offset = this.add_chunk(content)
			if (!file) return

			const linesCount = content.split('\n').length
			let mappings = 'AAAA'
			for (let line = 1; line < linesCount; line++) mappings += ';AACA'

			this.add_section(offset, {
				version: this.version,
				sources: [ file ],
				names: [],
				mappings,
				sourcesContent: [ null ],
			})
		}

		add(content: string, file?: string, raw?: $mol_sourcemap_raw | string) {
			const bundleSourceRoot = this.sourceRoot
			if (!content) throw new Error(`No content: ${file}, ${raw}`)
			if (typeof raw === 'string') raw = JSON.parse(raw) as $mol_sourcemap_raw
			if (!raw || !raw.mappings || raw.mappings.length === 0) {
				this.add_content(content, file)
				return
			}

			const offset = this.add_chunk(content)

			let sourceRoot = file ? path.dirname(file) : (raw.sourceRoot || '')
			if (sourceRoot === '.') sourceRoot = ''
			else if (sourceRoot) sourceRoot += '/'

			const map: $mol_sourcemap_raw = {
				version: raw.version ?? this.version,
				sources: (raw.sources ?? []).map(source => bundleSourceRoot + sourceRoot + source),
				names: raw.names ?? [],
				mappings: raw.mappings,
			}
			if (raw.sourcesContent) map.sourcesContent = raw.sourcesContent

			this.add_section(offset, map)
		}
	}
}
