namespace $ {
	const err = $mol_view_tree2_error_str
	type Context = { factory?: $mol_tree2, extension?: $mol_tree2, path?: $mol_tree2[] }
	const is_writable = (input: $mol_tree2) => input.type.includes('?')

	export function $mol_view_tree2_class_props(
		this: $,
		klass : $mol_tree2,
	) {
		let props = this.$mol_view_tree2_class_super( klass )
		
		// ! syntax to * and ?val syntax to ?
		props = props.clone(
			props.hack({
				'': ( node, belt )=> {
					const next = node.type.indexOf('?')
					const id = node.type.indexOf('!')
					let normal = node.type
					const ch = node.type[id + 1]
					if (id !== -1 && ch?.toUpperCase() !== ch?.toLowerCase())
						normal = `${normal.substring(0, id)}*${next === -1 ? '' : '?'}`
					else if (next !== -1) normal = normal.substring(0, next + 1)
					if( node.type === normal ) return [ node.clone( node.hack( belt ) ) ]
					console.warn(`Syntax ${node.type} at ${node.span} is deprecated. Use ${normal} instead`)
					return [ node.struct( normal, node.hack( belt ) ) ]
				}
			})
		)

		const props_inner = {} as Record<string, $mol_tree2>

		const add_inner = ( prop: $mol_tree2 ) => {
			const { name } = this.$mol_view_tree2_prop_parts(prop)
			const prev = props_inner[name]
			if( prev ) {
				const override = [ prev, prop ].some( item => item.kids[0]?.type === '^' && item.kids[0].kids.length > 0 )
				const equal = override
					? prev.toString() === prop.toString()
					: prev.kids[0]?.toString() === prop.kids[0]?.toString()
				if( ! equal ) this.$mol_fail( override
					? err`Conflicting declarations at ${prev.span} vs ${prop.span}`
					: err`Need an equal default values at ${prev.span} vs ${prop.span}`
				)
			}
			props_inner[name] = prop
		}

		const upper = (operator: $mol_tree2, belt: $mol_tree2_belt<Context>, context: Context) => {
			const prop = this.$mol_view_tree2_child( operator )
			const defs = prop.hack( belt, { factory: prop } )
			if( defs.length ) add_inner( prop.clone( defs ) )

			return [ operator.clone([ prop.clone([]) ]) ]
		}

		const props_root = props.hack({
			'<=': upper,

			'<=>': upper,

			'^': ( operator, belt, context) => {
				if( operator === context.extension ) {
					const kids = operator.hack( belt, { factory: context.factory, path: context.path } )
					return [ operator.clone( kids.filter( kid => kid.kids[0]?.type !== '=>' ) ) ]
				}
				if (operator.kids.length === 0) return [ operator ]
				return upper(operator, belt, context)
			},

			'': (left, belt, context) => {
				let right
				const operator = left.kids[0]

				if( /^[A-Za-z]/.test( left.type ) && operator?.type === '^' && operator.kids.length ) {
					if( operator.kids.some( kid => kid.span.row === operator.span.row && (
						operator.kids.length !== 1 || kid.kids.length > 1 ||
						( /^[A-Za-z]/.test( kid.kids[0]?.type ?? '' ) && kid.kids[0].kids.length > 0 )
					) ) ) {
						this.$mol_fail(err`Expected override properties at ${operator.span}`)
					}
					if( left.kids.length !== 1 || ! operator.kids.length ) {
						this.$mol_fail(err`Expected override properties at ${operator.span}`)
					}
					const names = new Set<string>()
					for( const over of operator.kids ) {
						const { name } = this.$mol_view_tree2_prop_parts( over )
						if( names.has( name ) ) this.$mol_fail(err`Duplicate override ${name} at ${over.span}`)
						if( ! over.kids.length ) this.$mol_fail(err`Expected override value at ${over.span}`)
						names.add( name )
					}
					context = {
						factory: left.clone([]),
						extension: operator,
						path: [ ...context.path ?? ( context.factory ? [ context.factory ] : [] ), left.clone([]) ],
					}
				}

				if (operator?.type === '=>' && context.factory) {
					right = operator.kids[0]
					if (! right) this.$mol_fail(err`Need a child ${operator.span}`)
					if (! context.factory) this.$mol_fail(err`Need a parent ${left.span}`)
					if ( is_writable( left ) !== is_writable( right ) )
						this.$mol_fail(err`Left and right operands are not compatible at ${operator.span}`)

					let source = left.clone([])
					for( const member of [ ...context.path ?? [ context.factory ] ].reverse() ) {
						source = member.struct( member.type.replace( /\*.*/, '*' ), [ source ] )
					}
					add_inner(right.clone([
						right.struct('=', [
							source,
						]),
					]))
				} else if (operator?.type === "<=>") {
					const right = operator.kids[0]
					if (! right) this.$mol_fail(err`Need a child ${operator.span}`)
					if (! is_writable(left)) this.$mol_fail(err`Expected writable at ${left.span}`)
					if (! is_writable(right)) this.$mol_fail(err`Expected writable at ${right.span}`)
				} else if (context.factory && operator?.type === "<=" && is_writable(left)) {
					this.$mol_fail(err`Expected readonly at ${left.span}`)
				}

				if (right) context = { factory: right.clone([]) }
				else if( operator && ! context.factory && $mol_view_tree2_class_match( operator ) ) {
					context = { factory: left.clone([]) }
				}
				
				const hacked = left.clone( left.hack( belt, context ) )
				if( operator?.type === '^' && operator.kids.length && ! hacked.kids[0]?.kids.length ) return []

				return [ hacked ]
			}

		}, { factory: undefined } as Context)

		for (const prop of props_root ) add_inner(prop)
		
		return Object.values(props_inner)
	}

}
