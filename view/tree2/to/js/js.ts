namespace $ {

	const err = $mol_view_tree2_error_str

	function name_of(this: $, prop: $mol_tree2 ) {
		return this.$mol_view_tree2_prop_parts(prop).name
	}
	
	function params_of( this: $, prop: $mol_tree2, bidi = true ) {
		
		const { key, next } = this.$mol_view_tree2_prop_parts(prop)

		return prop.struct( '(,)', [
			... key
				? [ prop.struct( 'id' ) ]
				: [],
			... ( bidi && next ) ? [ prop.struct( 'next' ) ] : [],
		] )
		
	}
	
	function args_of( this: $, prop: $mol_tree2, bidi = true ) {
		
		const { key, next } = this.$mol_view_tree2_prop_parts(prop)

		return prop.struct( '(,)', [
			... key
				? key.length > 1
					? [ prop.data( key.slice(1) ) ]
					: [ prop.struct( 'id' ) ]
				: [],
			... ( bidi && next ) ? [ prop.struct( 'next' ) ] : [],
		] )
		
	}

	function call_method_name(this: $, child: $mol_tree2, optional: boolean) {
		return child.struct( optional ? '?.[]' : '[]', [
			child.data( name_of.call( this, child ) )
		] )
	}

	function call_of(this: $, bind: $mol_tree2, bidi = true) {
		if( bind.kids.length === 0 ) {
			return this.$mol_fail(
				err`Required one child at ${bind.span}`
			)
		}

		const chain = [ bind.struct( 'this' ) ]

		for (const child of bind.kids) {
			chain.push(
				call_method_name.call(this, child, chain.length > 1),
				args_of.call(this, child, bidi),
			)
		}

		return bind.struct( '()', chain )
	}

	type Context = {
		chain?: string[]
		parent?: { name: string, receiver: string, member: $mol_tree2 }
		spread?: boolean
	}

	function field( node: $mol_tree2, obj: string, key: string ) {
		return node.struct( '()', [
			node.struct( obj ),
			node.struct( '[]', [ node.data( key ) ] ),
		] )
	}

	function invoke( node: $mol_tree2, method: $mol_tree2, args: readonly $mol_tree2[] ) {
		return node.struct( '()', [ method, node.struct( '(,)', args ) ] )
	}
	
	const localized_string = $$.$mol_tree2_from_string(`
		()
			this
			[] \\$
			[] \\$mol_locale
			[] \\text
			(,) #key
	`, 'localized_string' )

	function klass_body(
		this: $,
		acc: {
			klass: $mol_tree2
			addons: $mol_tree2[]
			members: $mol_tree2[]
		},
		prop: $mol_tree2
	) {
		const { klass, members, addons } = acc
		const { name, key, next } = this.$mol_view_tree2_prop_parts(prop)

		const memo = ( node: $mol_tree2, host: $mol_tree2, member: $mol_tree2 ) => invoke(
			node,
			node.struct( this.$mol_view_tree2_prop_parts( member ).key ? '$mol_mem_key' : '$mol_mem' ),
			[ host, node.data( name_of.call( this, member ) ) ],
		)
		const call_original = ( node: $mol_tree2, parent: NonNullable<Context['parent']> ) => invoke(
			node, field( node, parent.name, 'call' ),
			[ node.struct( parent.receiver ), ... args_of.call( this, parent.member, false ).kids ],
		)

		const decorate = ()=> {
			return invoke(
				prop,
				prop.struct( key ? '$mol_mem_key' : '$mol_mem' ),
				[
					prop.struct( '()', [
						klass.struct( '$' ),
						prop.struct( '[]', [
							klass.data( klass.type ),
						] ),
						prop.struct( '[]', [
							prop.data( 'prototype' ),
						] ),
					] ),
					prop.data( name ),
				],
			)
		}
		const op = prop.kids[0]
		const is_delegate = op?.type === '<=>' || op?.type === '='
		if( ! is_delegate && next ) addons.push( decorate() )
		if( op?.type === '^' && op.kids.length && ! next ) addons.push( decorate() )

		const override = ( over: $mol_tree2, obj: string, belt: $mol_tree2_belt<Context>, chain: string[] ) => {
			const over_name = name_of.call( this, over )
			const body = [] as $mol_tree2[]
			body.push( over.struct( 'const', [ over.struct( over_name ), field( over, obj, over_name ) ] ) )

			const over_context: Context = {
				chain: chain,
				parent: { name: over_name, receiver: obj, member: over },
			}
			const over_val = over.hack<Context>( belt, over_context )
			const parts = this.$mol_view_tree2_prop_parts( over )
			const operator = over.kids[0]?.type
			const delegate = operator === '<=>' || operator === '='
			const statements = [
				... parts.next && ! delegate ? [
					over.struct( 'if', [
						over.struct( '(!==)', [ over.struct( 'next' ), over.struct( 'undefined' ) ] ),
						over.struct( 'return', [ over.struct( 'next' ) ] ),
					] ),
				] : [],
				... over_val.slice( 0, -1 ),
				over.struct( 'return', over_val.slice( -1 ) ),
			]
			body.push( over.struct( '=', [
				field( over, obj, over_name ),
				over.struct( '=>', [
					params_of.call( this, over ),
					over.struct( '{;}', statements ),
				] ),
			] ) )
			if( ! delegate && ( parts.next || operator === '^' && over.kids[0].kids.length ) ) {
				body.push( memo( over, over.struct( obj ), over ) )
			}
			return body
		}

		const extend = ( super_op: $mol_tree2, belt: $mol_tree2_belt<Context>, context: Context ) => {
			const chain = context.chain ?? []
			const obj = [ 'obj', name, ...chain ].join( '_' )
			const parent_call = context.parent
				? call_original( super_op, context.parent )
				: super_op.struct( '()', [
					super_op.struct( 'super' ),
					super_op.struct( '[]', [ super_op.data( name ) ] ),
					args_of.call( this, prop, false ),
				] )

			const body = [ super_op.struct( 'const', [ super_op.struct( obj ), parent_call ] ) ]
			for( const over of super_op.kids ) {
				if( over.kids[0]?.type === '=>' ) continue
				const over_name = name_of.call( this, over )
				body.push( ... override( over, obj, belt, [ ...chain, over_name ] ) )
			}

			return [ ...body, super_op.struct( obj ) ]
		}
		
		const val = prop.hack<Context>({

			'@': ( locale, belt, context )=> {
				const chain = context.chain?.join('_')

				return localized_string.hack({
					'#key': key => [ locale.data( `${ klass.type }_${ name }${ chain ? `_${chain}` : '' }` ) ],
				})
			},
			
			'<=': bind => [ call_of.call(this, bind, false) ],

			'<=>': bind => [ call_of.call(this, bind, true) ],
			
			'=>': bind => [],
			
			'^': ( ref, belt, context )=> {
				if( ref.kids.length && ! context.spread && ref.kids[0].kids.length ) {
					return extend( ref, belt, context )
				}
				if( ! context.parent && ! context.chain && ! context.spread && ! ref.kids.length ) {
					return [ ref.struct( '()', [
						ref.struct( 'super' ),
						ref.struct( '[]', [ ref.data( name ) ] ),
						args_of.call( this, prop, false ),
					] ) ]
				}
				if( context.parent ) {
					const value = ref.kids.length
						? invoke( ref, field( ref, 'this', name_of.call( this, ref.kids[0] ) ), args_of.call( this, ref.kids[0] ).kids )
						: call_original( ref, context.parent )
					return [ context.spread ? ref.struct( '...', [ value ] ) : value ]
				}
				return [ ref.struct( '...', [
					
					// prop ^ foo
					ref.kids[0]?.type
					? ref.struct( '()', [
						ref.struct( 'this' ),
						ref.struct( '[]', [ ref.data( name_of.call(this, ref.kids[0]) ) ] ),
						args_of.call(this, ref.kids[0])
					] )
					
					// Having $having foo / ^
					: context.chain
					? ref.struct( '()', [
						ref.struct( 'this' ),
						ref.struct( '[]', [ ref.data( '$' ) ] ),
						ref.struct( '[]', [ ref.data( op.type ) ] ),
						ref.struct( '[]', [ ref.data( 'prototype' ) ] ),
						ref.struct( '[]', [ ref.data( context.chain[0] ) ] ),
						ref.struct( '[]', [ ref.data( 'call' ) ] ),
						ref.struct( '(,)', [ ref.struct( 'obj' ) ] ),
						... context.chain.slice(1).map( field => ref.struct( '[]', [ ref.data( field ) ] ) )
					] )
					
					// prop ^
					: ref.struct( '()', [
						ref.struct( 'super' ),
						ref.struct( '[]', [ ref.data( name ) ] ),
						ref.struct( '(,)' )
					] ),
					
				] ) ]
			},

			'=': bind => [ bind.struct( '()', [
				bind.struct( 'this' ),
				... bind.hack({ '': ( method, belt, ctx )=> [
					call_method_name.call( this, method, (ctx.item_index++) > 0 ),
					args_of.call( this, method ),
					... method.hack( belt ),
				] }, { item_index: 0 }),
			] ) ],
				
			'': ( input, belt, context )=> {

				if( input.type[0] === '*' ) {
					return [
						input.struct('{,}',
							input.kids.map( field => {
								
								if( field.type === '^' ) return field.list([ field ]).hack( belt, { ...context, spread: true } )[0]
								const field_name = (field.type || field.value).replace(/\?\w*$/, '')

								return field.struct( ':', [
									field.data( field_name ),
									field.kids[0].type === '<=>'
										? field.struct( '=>', [
											params_of.call(this, field ),
											... field.hack( belt ),
										] )
										: field.hack<Context>( belt, {... context, chain: [...context.chain ?? [], field_name] })[0],
								] )
								
							} ).filter( this.$mol_guard_defined )
						)
					]
				}
				
				if( input.type[0] === '/' ) return [
					input.struct( '[,]', input.hack( belt, { ...context, spread: true } ) ),
				]
				if( input.type && $mol_tree2_js_is_number(input.type) ) return [
					input
				]

				if( $mol_view_tree2_class_match( input ) ) {
					if( ! next ) addons.push( decorate() )
					
					const overrides = [] as $mol_tree2[]
					
					for( const over of input.kids ) {
						
						if( over.type[0] === '/' ) continue
						const bind = over.kids[0]
						if( bind.type === '=>' ) continue

						if( $mol_view_tree2_class_match( bind ) ) return this.$mol_fail(
							err`Sub component must be named at ${bind.span}, use ${ over.type } <= Name ${ bind.type }`
						)

						const over_name = name_of.call(this, over )

						if( bind.type === '^' && bind.kids.length ) {
							overrides.push( ... override( over, 'obj', belt, [ over_name ] ) )
							continue
						}

						const body = [
							args_of.call(this, over ),
							over.struct( '()', over.hack( belt, { chain: [ over.type ] } )),
						]

						overrides.push(
							over.struct( '=', [
								over.struct( '()', [
									over.struct( 'obj' ),
									over.struct( '[]', [
										over.data( over_name ),
									] ),
								] ),
								over.struct( '=>', body ),
							] ),
						)
					}
						
					return [
						input.struct( 'const', [
							input.struct( 'obj' ),
							input.struct( 'new', [
								input.struct( 'this' ),
								input.struct('[]', [
									input.data( '$' ),
								]),
								input.struct('[]', [
									input.data( input.type.replace(/<.+>/g, '') ),
								]),
								input.struct( '(,)', input.select( '/', null ).hack( belt ) ),
							] ),
						] ),
						... overrides,
						input.struct( 'obj' ),
					]
					
				}
				
				return [ input ]
				
			},
			
		})

		members.push(
			prop.struct( '.', [
				prop.data( name ),
				params_of.call(this, prop ),
				prop.struct( '{;}', [
					... next && ! is_delegate ? [
						prop.struct( 'if', [
							prop.struct( '(!==)', [
								prop.struct( 'next' ),
								prop.struct( 'undefined' ),
							] ),
							prop.struct( 'return', [
								prop.struct( 'next' ),
							] ),
						] ),
					] : [],
					... val.slice( 0, -1 ),
					prop.struct( 'return', val.slice( -1 ) ),
				] ),
			] )
		)

		return acc
	}

	export function $mol_view_tree2_to_js( this: $, descr: $mol_tree2 ) {
		
		descr = $mol_view_tree2_classes( descr )
		
		const definitions = [] as $mol_tree2[]
		
		for( const klass of descr.kids ) {

			const parent = klass.kids[0]
			const props = this.$mol_view_tree2_class_props( klass )
			const addons = [] as $mol_tree2[]
			const members = [] as $mol_tree2[]
			const acc = { klass, addons, members }

			for( const prop of props ) {
				try {
					klass_body.call( this, acc, prop )
				} catch (e: any) {
					e.message += ` at ${prop.span}`
					$mol_fail_hidden(e)
				}
			}

			definitions.push(
				klass.struct( '=', [
					klass.struct( '()', [
						klass.struct( '$' ),
						klass.struct( '[]', [
							klass.data( klass.type ),
						] ),
					] ),
					klass.struct( 'class', [
						klass.struct( klass.type ),
						parent.struct( 'extends', [
							parent.struct( '()', [
								parent.struct( '$' ),
								parent.struct( '[]', [
									parent.data( parent.type ),
								]),
							] ),
						] ),
						klass.struct( '{}', members ),
					] ),
				] ),
				... addons,
			)
			
		}

		return descr.list([
			descr.struct( ';', definitions )
		])
		
	}
}
