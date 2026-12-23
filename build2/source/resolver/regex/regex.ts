namespace $ {

	export class $mol_build2_source_resolver_regex {

		static refs = (()=> {
			const { repeat_greedy, word_break_only, or, space_only } = $mol_regexp

			const word = repeat_greedy( /[a-zA-Z0-9]/, 1 )
			const lower_word = [ /[a-z]/, repeat_greedy( /[a-zA-Z0-9]/, 0 ) ] as const
			const spaces = repeat_greedy( space_only )
			const spaces_req = repeat_greedy( space_only, 1 )
			const string_single = repeat_greedy( /[^']/ )
			const string_double = repeat_greedy( /[^"]/ )
			const path = [ "'", { path: string_single }, "'", or, '"', { path: string_double }, '"' ] as const
			const pkg_path = [ "'", { pkg: string_single }, "'", or, '"', { pkg: string_double }, '"' ] as const

			return $mol_regexp.from({
				string: [ "'", string_single, "'", or, '"', string_double, '"' ],
				bracket: [ '$', { pack: lower_word }, spaces, '[', spaces, pkg_path, spaces, ']' ],
				fqn: [ '$', { name: [ lower_word, repeat_greedy([ /[._]/, word ]) ] } ],
				req: [ word_break_only, 'require', spaces, '(', spaces, path, spaces, ')' ],
				imp: [ word_break_only, 'import', word_break_only, [ spaces, '(', spaces, path, spaces, ')', or, spaces_req, repeat_greedy( /[^'"]/, 0 ), path ] ],
			})
		})()

		static remarks = (()=> {
			const { repeat, char_any, line_end } = $mol_regexp

			return $mol_regexp.from({
				inline: [ '//', repeat( char_any ), line_end ],
				block: [ '/*', repeat( char_any ), '*/' ],
			})
		})()

		static commonjs = /typeof +exports|module\.exports|\bexports\.\w+\s*=/

		module_of( source: string ) {
			const code = this.mask_templates( source )
			const is_id = /[A-Za-z0-9_$]/
			let depth = 0
			let i = 0

			while( i < code.length ) {
				const ch = code[ i ]

				if( ch === '/' && code[ i + 1 ] === '/' ) {
					i += 2
					while( i < code.length && code[ i ] !== '\n' ) i ++
					continue
				}
				if( ch === '/' && code[ i + 1 ] === '*' ) {
					i += 2
					while( i < code.length && !( code[ i ] === '*' && code[ i + 1 ] === '/' ) ) i ++
					i += 2
					continue
				}

				if( ch === "'" || ch === '"' ) {
					i ++
					while( i < code.length ) {
						if( code[ i ] === '\\' ) { i += 2; continue }
						if( code[ i ] === ch ) { i ++; break }
						i ++
					}
					continue
				}

				if( ch === '`' ) {
					i ++
					while( i < code.length && code[ i ] !== '`' ) i ++
					i ++
					continue
				}

				if( ch === '{' ) { depth ++; i ++; continue }
				if( ch === '}' ) { if( depth > 0 ) depth --; i ++; continue }

				if( depth === 0 && ( ch === 'i' || ch === 'e' ) ) {
					const word = ch === 'i' ? 'import' : 'export'
					if( code.startsWith( word, i )
						&& !is_id.test( code[ i - 1 ] ?? '' )
						&& !is_id.test( code[ i + word.length ] ?? '' )
					) return true
				}

				i ++
			}

			return false
		}

		priority( line: string ) {
			const indent = /^([\s\t]*)/.exec( line )!
			return - indent[ 0 ].replace( /\t/g, '    ' ).length / 4
		}

		mask_templates( source: string ) {

			const mask_code = ( start: number, stop_at_brace: boolean ): [ string, number ] => {
				let out = ''
				let i = start
				let depth = 0

				while( i < source.length ) {
					const ch = source[ i ]

					if( stop_at_brace && ch === '}' ) {
						if( depth === 0 ) return [ out, i ]
						depth --
						out += ch
						i ++
						continue
					}
					if( stop_at_brace && ch === '{' ) depth ++

					if( ch === "'" || ch === '"' ) {
						out += ch
						i ++
						while( i < source.length ) {
							const c = source[ i ]
							out += c
							i ++
							if( c === '\\' ) {
								if( i < source.length ) out += source[ i ++ ]
								continue
							}
							if( c === ch ) break
						}
						continue
					}

					if( ch === '`' ) {
						out += ch
						i ++
						while( i < source.length ) {
							const c = source[ i ]

							if( c === '`' ) {
								out += c
								i ++
								break
							}

							if( c === '\\' ) {
								out += ' '
								i ++
								if( i < source.length ) {
									out += source[ i ] === '\n' ? '\n' : ' '
									i ++
								}
								continue
							}

							if( c === '$' && source[ i + 1 ] === '{' ) {
								out += '  '
								i += 2
								const [ expr, next ] = mask_code( i, true )
								out += expr
								i = next
								if( i < source.length ) {
									out += ' '
									i ++
								}
								continue
							}

							out += ( c === '\n' || c === '\r' ) ? c : ' '
							i ++
						}
						continue
					}

					out += ch
					i ++
				}

				return [ out, i ]
			}

			return mask_code( 0, false )[ 0 ]
		}

		resolve(
			text: string,
			callback: ( event: $mol_build2_source_resolver_event )=> readonly $mol_file[],
		): { deps: Set< string >, file_deps: $mol_build2_source_deps, module: boolean } {

			const deps = new Set< string >()
			const file_deps = new $mol_build2_source_deps()

			const add = ( event: $mol_build2_source_resolver_event, priority: number )=> {
				for( const dep of callback( event ) ) {
					file_deps.add_prio( dep, priority )
				}
			}

			const module = this.module_of( text )

			const scan = ( source_text: string )=> {
				for( const line of this.mask_templates( source_text ).split( '\n' ) ) {

					const priority = this.priority( line )

					for( const token of line.matchAll( $mol_build2_source_resolver_regex.refs ) ) {
						if( !token.groups ) continue

						const path_found = token.groups.path
						if( path_found ) {
							let path = path_found
							path = path.replace( /(\/[^\/.]+)$/, '$1.js' ).replace( /\/$/, '/index.js' )

							add({ path }, priority)
						}

						const pack = token.groups.pack
						const pkg = token.groups.pkg
						if( pack && pkg ) {
							if( pack !== 'node' && pack !== 'npm' ) {
								add({ fqn: `${ pack }/${ pkg }` }, priority)
							} else {
								add({ fqn: pack }, priority)
								deps.add( pkg )

								if( pkg !== 'internal' && !$node_internal_check( pkg ) ) {
									add({
										path: `node_modules/${ pkg }/package.json`,
									}, priority)
								}
							}
						}

						const name = token.groups.name
						if( name && /^[A-Za-z_][A-Za-z0-9_.]*$/.test( name ) ) {
							const parts = name.split( '.' )

							if( parts[ 0 ] !== 'node' && parts[ 0 ] !== 'npm' ) {
								add({ fqn: name }, priority)
							} else {
								add({ fqn: parts[ 0 ] }, priority)

								const pkg = parts[ 1 ]
								if( pkg ) {
									deps.add( pkg )

									if( !$node_internal_check( pkg ) && pkg !== 'internal' ) {
										add({
											path: `node_modules/${ pkg }/package.json`,
										}, priority)
									}

								}
							}
						}
					}
				}
			}

			for( const token of text.matchAll( $mol_build2_source_resolver_regex.remarks ) ) {
				if( token.groups ) {
					const remark = token[0]
					if( /@jsx(?:Frag)?\s+\$/.test( remark ) ) scan( remark )
				} else {
					scan( token[0] )
				}
			}

			return { deps, file_deps, module }
		}

	}

}
