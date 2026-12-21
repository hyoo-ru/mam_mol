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

	type Context = { chain?: string[], original?: string, receiver?: string, member?: $mol_tree2, spread?: boolean }
	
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

		const decorate = ()=> {
			return prop.struct( '()', [
				prop.struct( key ? '$mol_mem_key' : '$mol_mem' ),
				prop.struct( '(,)', [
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
				] ),
			] )
		}
		const op = prop.kids[0]
		const is_delegate = op?.type === '<=>' || op?.type === '='
		if( ! is_delegate && next ) addons.push( decorate() )
		if( op?.type === '+' && ! next ) addons.push( decorate() )

		let serial = 0
		const unique = ( prefix: string ) => `${prefix}_${++serial}`
		const field = ( node: $mol_tree2, obj: string, key: string ) => node.struct( '()', [
			node.struct( obj ),
			node.struct( '[]', [ node.data( key ) ] ),
		] )
		const invoke = ( node: $mol_tree2, method: $mol_tree2, args: readonly $mol_tree2[] ) =>
			node.struct( '()', [ method, node.struct( '(,)', args ) ] )
		const extend = ( plus: $mol_tree2, belt: $mol_tree2_belt<Context>, context: Context ) => {
			const obj = unique( 'obj' )
			const original = context.original
			const parent_call = original
				? invoke( plus, field( plus, original, 'call' ), [
					plus.struct( context.receiver! ),
					... args_of.call( this, context.member ?? prop, false ).kids,
				] )
				: plus.struct( '()', [
					plus.struct( 'super' ),
					plus.struct( '[]', [ plus.data( name ) ] ),
					args_of.call( this, prop, false ),
				] )

			const body = [ plus.struct( 'const', [ plus.struct( obj ), parent_call ] ) ]
			for( const over of plus.kids ) {
				const over_name = name_of.call( this, over )
				const orig = unique( 'orig' )
				body.push( plus.struct( 'const', [ plus.struct( orig ), field( over, obj, over_name ) ] ) )

				const over_context: Context = {
					chain: [ ...context.chain ?? [], over_name ],
					original: orig,
					receiver: obj,
					member: over,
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
				if( ! delegate && ( parts.next || operator === '+' ) ) {
					body.push( invoke( over, over.struct( parts.key ? '$mol_mem_key' : '$mol_mem' ), [
						over.struct( obj ), over.data( over_name ),
					] ) )
				}
			}

			return [ ...body, plus.struct( obj ) ]
		}
		
		const val = prop.hack<Context>({

			'+': ( plus, belt, context ) => extend( plus, belt, context ),
			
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
				if( context.original ) {
					const value = ref.kids.length
						? invoke( ref, field( ref, 'this', name_of.call( this, ref.kids[0] ) ), args_of.call( this, ref.kids[0] ).kids )
						: invoke( ref, field( ref, context.original, 'call' ), [
						ref.struct( context.receiver! ),
						... args_of.call( this, context.member ?? prop, false ).kids,
					] )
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

						if( bind.type === '+' ) {
							const orig = unique( 'orig' )
							overrides.push( over.struct( 'const', [ over.struct( orig ), field( over, 'obj', over_name ) ] ) )
							const values = over.hack<Context>( belt, {
								chain: [ over_name ],
								original: orig,
								receiver: 'obj',
								member: over,
							} )
							overrides.push( over.struct( '=', [
								field( over, 'obj', over_name ),
								over.struct( '=>', [
									params_of.call( this, over ),
									over.struct( '{;}', [
										... values.slice( 0, -1 ),
										over.struct( 'return', values.slice( -1 ) ),
									] ),
								] ),
							] ) )
							if( this.$mol_view_tree2_prop_parts( over ).key ) {
								overrides.push( invoke( over, over.struct( '$mol_mem_key' ), [ over.struct( 'obj' ), over.data( over_name ) ] ) )
							} else {
								overrides.push( invoke( over, over.struct( '$mol_mem' ), [ over.struct( 'obj' ), over.data( over_name ) ] ) )
							}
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
