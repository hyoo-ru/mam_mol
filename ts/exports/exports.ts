namespace $ {

	const spaces = $mol_regexp.repeat_greedy( $mol_regexp.space_only, 1 )
	const ident = [ /[A-Za-z_$]/, $mol_regexp.repeat_greedy( /[\w$]/, 0 ) ] as const
	const named_ident = { name: ident } as const
	const declared = $mol_regexp.optional([ 'declare', spaces ])
	const modifiers = $mol_regexp.repeat_greedy( [ $mol_regexp.vary([ 'abstract', 'async' ]), spaces ], 0 )
	const prefix = $mol_regexp.from([ 'export', spaces, declared ])

	const declaration = $mol_regexp.from({
		declaration: [
			prefix,
			modifiers,
			$mol_regexp.vary([
				'class',
				'interface',
				'type',
				'function',
				'enum',
				'namespace',
				'module',
			]),
			spaces,
			named_ident,
		],
	})

	const const_enum = $mol_regexp.from({
		const_enum: [
			prefix,
			'const',
			spaces,
			'enum',
			spaces,
			named_ident,
		],
	})

	const variable = $mol_regexp.from({
		variable: [
			prefix,
			$mol_regexp.vary([ 'const', 'let', 'var' ]),
			spaces,
			$mol_regexp.forbid_after([ 'enum', $mol_regexp.word_break_only ]),
			named_ident,
		],
	})

	const default_export = $mol_regexp.from({
		default: [
			'export',
			spaces,
			'default',
			spaces,
			modifiers,
			$mol_regexp.vary([ 'class', 'function' ]),
			spaces,
			named_ident,
		],
	})

	const star_export = $mol_regexp.from({
		star: [
			'export',
			spaces,
			'*',
			spaces,
			'as',
			spaces,
			named_ident,
		],
	})

	const decl = $mol_regexp.from([
		$mol_regexp.word_break_only,
		$mol_regexp.vary([
			declaration,
			const_enum,
			variable,
			default_export,
			star_export,
		]),
	])

	const named = $mol_regexp.from({
		named_export: [
			$mol_regexp.word_break_only,
			'export',
			spaces,
			$mol_regexp.optional([ 'type', spaces ]),
			'{',
			{ names: $mol_regexp.repeat_greedy( $mol_regexp.char_except( '}' ), 0 ) },
			'}',
		],
	})

	export function $mol_ts_exports(source: string): Set< string > {
		const names = new Set< string >()

		// Комментарии могут содержать примеры кода, их нельзя считать экспортами.
		const code = source
			.replace( /\/\*[\s\S]*?\*\//g , '' )
			.replace( /\/\/.*$/gm , '' )

		for (const match of code.matchAll(decl)) {
			if (match.groups) names.add(match.groups.name)
		}

		for (const match of code.matchAll(named)) {
			for (const item of match.groups?.names.split(',') ?? []) {
				const parts = item.trim().replace( /^type\s+/ , '' ).split(/\s+as\s+/)
				const name = parts[parts.length - 1]?.trim()
				if (name && /^[A-Za-z_$][\w$]*$/.test(name) && name !== 'default') names.add(name)
			}
		}

		return names
	}

}
