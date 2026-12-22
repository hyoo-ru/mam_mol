namespace $ {

	$mol_test({
		'Reject a named property after a caret'() {
			const d = '$'
			const error = $mol_assert_fail( () => {
				const tree = $mol_tree2_from_string.call( $$, `
					${d}child ${d}parent
						Foo ^ bar
				` )
				$mol_view_tree2_class_props.call( $$, tree.kids[0] )
			}, Error )
			$mol_assert_equal( error.message.includes( 'Override properties must be on separate lines' ), true )
		},

		'Caret inherits values and spreads named properties'() {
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

		'Extend factories inside a component'() {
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
								Logo ^
									dom_name \\div
			` )
			const app = classes[ d + 'app' ].make({ $: classes })
			const page = app.spreads().foo
			const head = page.Head()
			$mol_assert_equal( head.Logo().dom_name(), 'div' )
			$mol_assert_equal( page.Head(), head )
			$mol_assert_equal( head.Logo(), head.Logo() )
			$mol_assert_equal( classes[ d + 'logo' ].make({ $: classes }).dom_name(), 'span' )
		},

		'Extend keyed factories inside a component'() {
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

		'Types of extended factories'() {
			const d = '$'
			const tree = $mol_tree2_from_string.call( $$, `
				${d}child ${d}parent
					Button*? ^
						Logo ^
							title \\Hello
			` )
			const types = $mol_tree2_text_to_string.call( $$, $mol_view_tree2_to_dts.call( $$, tree ) )

			$mol_assert_equal( types.includes( "ReturnType< " + d + "parent['Button'] >" ), true )
			$mol_assert_equal( types.includes( "ReturnType< ReturnType< " + d + "parent['Button'] >['Logo'] >" ), true )
			$mol_assert_equal( types.includes( 'next?: ReturnType<' ), true )
		},

		'Conflicting extended factories'() {
			const d = '$'
			for( const declarations of [
				'Button \\plain\n\tButton ^\n\t\ttitle \\Hello',
				'Button ^\n\t\ttitle \\Hello\n\tButton \\plain',
				'Button +\n\t\ttitle \\Hello',
				'Button ^\n\t\ttitle \\one\n\t\ttitle \\two',
			] ) {
				const error = $mol_assert_fail( () => {
					const tree = $mol_tree2_from_string.call( $$, `${d}child ${d}parent\n\t${declarations}\n` )
					$mol_view_tree2_class_props.call( $$, tree.kids[0] )
				}, Error )
				$mol_assert_equal( /Conflicting declarations|Override properties|override properties|Duplicate override|Use \^/.test( error.message ), true )
			}
		},

		'Extend inherited factories'() {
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
