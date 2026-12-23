namespace $ {

	$mol_test({
		'Equal repeated overrides are applied once'($) {
			const d = '$'
			const classes = $mol_view_tree2_to_js_test_run( `
				${d}item ${d}mol_object
					list / \\first
				${d}page ${d}mol_object
					Item ${d}item
				${d}app ${d}page
					Item ^
						list /
							^
							\\last
						list /
							^
							\\last
			` )
			$mol_assert_equal( classes[ d + 'app' ].make({ $: classes }).Item().list(), [ 'first', 'last' ] )
		},

		'Multiline super rejects implicit nested overrides'($) {
			const d = '$'
			const tree = $mol_tree2_from_string.call( $, `${d}app ${d}page\n\tItem ^\n\t\tButton title \\Hello\n` )
			const error = $mol_assert_fail( () => $mol_view_tree2_class_props.call( $, tree.kids[0] ), Error )
			$mol_assert_equal( /Expected override properties at/.test( error.message ), true )
		},

		'Only capture original methods when used'($) {
			const d = '$'
			const source = `
				${d}item ${d}mol_object
					title \\original
					list / \\first
				${d}page ${d}mol_object
					Item ${d}item
				${d}app ${d}page
					Item ^
						title \\Item
						list /
							^
							\\last
			`
			const tree = $mol_tree2_from_string.call( $, source )
			const js = $mol_tree2_text_to_string_mapped_js.call( $, $mol_tree2_js_to_text.call( $, $mol_view_tree2_to_js.call( $, tree ) ) )
			$mol_assert_equal( /const title\s*=/.test( js ), false )
			$mol_assert_equal( /const list\s*=/.test( js ), true )
			const classes = $mol_view_tree2_to_js_test_run( source )
			const item = classes[ d + 'app' ].make({ $: classes }).Item()
			$mol_assert_equal( item.title(), 'Item' )
			$mol_assert_equal( item.list(), [ 'first', 'last' ] )
		},

		'Locale keys match generated methods'($) {
			const d = '$'
			const source = `
				${d}logo ${d}mol_object
					title \\original
					description \\original
				${d}head ${d}mol_object
					Logo ${d}logo
				${d}page ${d}mol_object
					Head ${d}head
					Item*? ${d}logo
				${d}app ${d}page
					title @ \\Root
					Standalone ${d}logo
						title? @ \\Writable
						description*? @ \\Indexed
					Head ^
						Logo ^
							title @ \\Nested
					Item*? ^
						description @ \\Keyed
					config *
						label @ \\Dictionary
						nested *
							label @ \\Deep
			`
			const locales = $mol_view_tree2_to_locale.call( $, $mol_tree2_from_string.call( $, source ) )
			const classes = $mol_view_tree2_to_js_test_run( source )
			const keys = [] as string[]
			Object.assign( classes, { $mol_locale: { text: ( key: string ) => { keys.push( key ); return key } } } )
			const app = classes[ d + 'app' ].make({ $: classes })
			app.title()
			app.Standalone().title()
			app.Standalone().description('a')
			app.Head().Logo().title()
			app.Item('a').description()
			app.config()
			$mol_assert_equal( keys.sort(), Object.keys( locales ).sort() )
			$mol_assert_equal( Object.values( locales ).sort(), [ 'Root', 'Writable', 'Indexed', 'Nested', 'Keyed', 'Dictionary', 'Deep' ].sort() )
		},

		'Inline super property'($) {
			const d = '$'
			const classes = $mol_view_tree2_to_js_test_run( `
				${d}logo ${d}mol_object
					dom_name \\span
				${d}page ${d}mol_object
					Logo ${d}logo
				${d}app ${d}page
					Logo ^ dom_name \\div
			` )
			const app = classes[ d + 'app' ].make({ $: classes })
			$mol_assert_equal( app.Logo().dom_name(), 'div' )
		},

		'Inline super rejects a property without a value'($) {
			const d = '$'
			const tree = $mol_tree2_from_string.call( $, `${d}child ${d}parent\n\tFoo ^ bar\n` )
			const error = $mol_assert_fail( () => $mol_view_tree2_class_props.call( $, tree.kids[0] ), Error )
			$mol_assert_equal( /Expected override value/.test( error.message ), true )
		},

		'Alias through nested super properties'($) {
			const d = '$'
			const classes = $mol_view_tree2_to_js_test_run( `
				${d}logo ${d}mol_object
					title \\logo
				${d}head ${d}mol_object
					Logo ${d}logo
				${d}page ${d}mol_object
					Head ${d}head
				${d}app ${d}page
					Head ^
						Logo ^
							title => title
			` )
			const app = classes[ d + 'app' ].make({ $: classes })
			$mol_assert_equal( app.title(), 'logo' )
			$mol_assert_equal( app.title(), app.Head().Logo().title() )
			$mol_assert_equal( Object.hasOwn( classes[ d + 'app' ].prototype, 'Head' ), false )
		},

		'Aliases at different depths share inherited factories'($) {
			const d = '$'
			const classes = $mol_view_tree2_to_js_test_run( `
				${d}logo ${d}mol_object
					title \\logo
					uri \\original
				${d}head ${d}mol_object
					title \\head
					Logo ${d}logo
				${d}page ${d}mol_object
					Head ${d}head
				${d}app ${d}page
					Head ^
						title => head_title
						Logo ^
							title => logo_title
							uri => logo_uri
			` )
			const app = classes[ d + 'app' ].make({ $: classes })
			$mol_assert_equal( app.head_title(), app.Head().title() )
			$mol_assert_equal( app.logo_title(), app.Head().Logo().title() )
			$mol_assert_equal( app.logo_uri(), app.Head().Logo().uri() )
			$mol_assert_equal( Object.hasOwn( classes[ d + 'app' ].prototype, 'Head' ), false )
		},

		'Aliases follow overridden nested factories'($) {
			const d = '$'
			const classes = $mol_view_tree2_to_js_test_run( `
				${d}logo ${d}mol_object
					title \\original
					uri \\original
				${d}head ${d}mol_object
					Logo ${d}logo
				${d}page ${d}mol_object
					Head ${d}head
				${d}app ${d}page
					Head ^
						Logo ^
							title => logo_title
							uri \\changed
			` )
			const app = classes[ d + 'app' ].make({ $: classes })
			$mol_assert_equal( app.logo_title(), app.Head().Logo().title() )
			$mol_assert_equal( app.Head().Logo().uri(), 'changed' )
			$mol_assert_equal( app.Head(), app.Head() )
			$mol_assert_equal( app.Head().Logo(), app.Head().Logo() )
		},

		'Reject a named property after a caret'($) {
			const d = '$'
			for( const declaration of [ 'Foo ^ bar', 'Foo ^ Button title \\Override' ] ) {
				const error = $mol_assert_fail( () => {
					const tree = $mol_tree2_from_string.call( $, `${d}child ${d}parent\n\t${declaration}\n` )
					$mol_view_tree2_class_props.call( $, tree.kids[0] )
				}, Error )
				$mol_assert_equal( /Expected override value|Expected override properties/.test( error.message ), true )
			}
		},

		'Caret inherits values and spreads named properties'($) {
			const d = '$'
			const classes = $mol_view_tree2_to_js_test_run( `
				${d}parent ${d}mol_object
					title \\original
				${d}child ${d}parent
					title ^
					defaults *
						key \\value
					attr *
						^ defaults
						other \\extra
			` )
			const child = classes[ d + 'child' ].make({ $: classes })
			$mol_assert_equal( child.title(), 'original' )
			$mol_assert_equal( child.attr(), { key: 'value', other: 'extra' } )
		},

		'Extend factories inside a component'($) {
			const d = '$'
			const classes = $mol_view_tree2_to_js_test_run( `
				${d}logo ${d}mol_object
					dom_name \\span
				${d}head ${d}mol_object
					Logo ${d}logo
				${d}page ${d}mol_object
					Head ${d}head
				${d}app ${d}mol_object
					spreads *
						foo <= Page ${d}page
							Head ^
								Logo ^ dom_name \\div
			` )
			const app = classes[ d + 'app' ].make({ $: classes })
			const page = app.spreads().foo
			const head = page.Head()
			$mol_assert_equal( head.Logo().dom_name(), 'div' )
			$mol_assert_equal( page.Head(), head )
			$mol_assert_equal( head.Logo(), head.Logo() )
			$mol_assert_equal( classes[ d + 'logo' ].make({ $: classes }).dom_name(), 'span' )
		},

		'Extend keyed factories inside a component'($) {
			const d = '$'
			const classes = $mol_view_tree2_to_js_test_run( `
				${d}item ${d}mol_object
					title \\original
					attr *
						stable \\keep
				${d}page ${d}mol_object
					Item*? ${d}item
				${d}app ${d}mol_object
					Page ${d}page
						Item*? ^
							title \\changed
							attr *
								^
								extra \\value
			` )
			const page = classes[ d + 'app' ].make({ $: classes }).Page()
			const first = page.Item('a')
			$mol_assert_equal( first.title(), 'changed' )
			$mol_assert_equal( first.attr(), { stable: 'keep', extra: 'value' } )
			$mol_assert_equal( page.Item('a'), first )
			$mol_assert_unique( page.Item('b'), first )
			const replacement = classes[ d + 'item' ].make({ $: classes })
			$mol_assert_equal( page.Item('a', replacement), replacement )
			$mol_assert_equal( page.Item('a'), replacement )
		},

		'Types of extended factories'($) {
			const d = '$'
			const tree = $mol_tree2_from_string.call( $, `
				${d}child ${d}parent
					Button*? ^
						Logo ^
							title \\Hello
			` )
			const types = $mol_tree2_text_to_string.call( $, $mol_view_tree2_to_dts.call( $, tree ) )

			$mol_assert_equal( types.includes( "ReturnType< " + d + "parent['Button'] >" ), true )
			$mol_assert_equal( types.includes( "ReturnType< ReturnType< " + d + "parent['Button'] >['Logo'] >" ), true )
			$mol_assert_equal( types.includes( 'next?: ReturnType<' ), true )
		},

		'Conflicting extended factories'($) {
			const d = '$'
			for( const declarations of [
				'Button \\plain\n\tButton ^\n\t\ttitle \\Hello',
				'Button ^\n\t\ttitle \\Hello\n\tButton \\plain',
				'Button ^\n\t\ttitle \\one\n\t\ttitle \\two',
			] ) {
				const error = $mol_assert_fail( () => {
					const tree = $mol_tree2_from_string.call( $, `${d}child ${d}parent\n\t${declarations}\n` )
					$mol_view_tree2_class_props.call( $, tree.kids[0] )
				}, Error )
				$mol_assert_equal( /Need an equal default values|Conflicting declarations|Override properties|override properties|Need equal override values/.test( error.message ), true )
			}
		},

		'Extend inherited factories'($) {
			const d = '$'
			const classes = $mol_view_tree2_to_js_test_run( `
				${d}logo ${d}mol_object
					uri \\original
					title \\logo
				${d}button ${d}mol_object
					dom_name \\div
					title \\foo
					value*? \\old
					list /
						1
						2
					attr *
						title \\old
						stable \\keep
					Logo ${d}logo
				${d}parent ${d}mol_object
					Button ${d}button
					Item*? ${d}button
				${d}child ${d}parent
					state*? \\initial
					Button ^
						dom_name \\button
						title \\Hello
						attr *
							^
							title \\Hello
						list /
							^
							3
						Logo ^
							uri ^
							title \\Nested
						value*? <=> state*?
					Item*? ^
						title \\keyed
			` )
			const parent = classes[ d + 'parent' ].make({ $: classes })
			const child = classes[ d + 'child' ].make({ $: classes })
			const button = child.Button()

			$mol_assert_equal( button.dom_name(), 'button' )
			$mol_assert_equal( button.title(), 'Hello' )
			$mol_assert_like( button.attr(), { title: 'Hello', stable: 'keep' } )
			$mol_assert_equal( button.list(), [ 1, 2, 3 ] )
			$mol_assert_equal( button.Logo().uri(), 'original' )
			$mol_assert_equal( button.Logo().title(), 'Nested' )
			$mol_assert_equal( button.Logo(), button.Logo() )
			$mol_assert_equal( button.value('a'), 'initial' )
			$mol_assert_equal( button.value('a', 'changed'), 'changed' )
			$mol_assert_equal( child.state('a'), 'changed' )
			$mol_assert_equal( button.value('b'), 'initial' )
			$mol_assert_equal( child.Item('a').title(), 'keyed' )
			$mol_assert_equal( child.Item('a'), child.Item('a') )
			$mol_assert_equal( parent.Button().title(), 'foo' )
			$mol_assert_equal( parent.Button().Logo().title(), 'logo' )
			$mol_assert_equal( parent.Button().dom_name(), 'div' )
		},
	})

}
