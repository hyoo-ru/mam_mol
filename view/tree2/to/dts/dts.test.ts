namespace $ {

	function dts( this: $, src: string ) {
		const tree = this.$mol_tree2_from_string( src )
		const text = this.$mol_view_tree2_to_dts( tree )
		return this.$mol_tree2_text_to_string( text )
	}

	$mol_test({

		'DTS nested types'( $ ) {
			const out = dts.call( $, `
				Foo $mol_object
					rec *foo
					arr /foo
					rec_arr */foo
					arr_rec /*foo
					deep /*/foo
			`)

			$mol_assert_like( out.includes( 'rec( ): Record<string, foo>' ), true )
			$mol_assert_like( out.includes( 'arr( ): readonly(foo)[]' ), true )
			$mol_assert_like( out.includes( 'rec_arr( ): Record<string, readonly(foo)[]>' ), true )
			$mol_assert_like( out.includes( 'arr_rec( ): readonly(Record<string, foo>)[]' ), true )
			$mol_assert_like( out.includes( 'deep( ): readonly(Record<string, readonly(foo)[]>)[]' ), true )
		},

		'DTS plain containers'( $ ) {
			const out = dts.call( $, `
				Foo $mol_object
					rec *foo
					any_rec *
					obj *
						a 1
					arr /
			`)

			const flat = out.replace( /\s+/g, '' )

			$mol_assert_like( flat.includes( 'Record<string,foo>' ), true )
			$mol_assert_like( flat.includes( 'Record<string,any>' ), true )
			$mol_assert_like( flat.includes( "'a':number" ), true )
			$mol_assert_like( flat.includes( 'readonly(any)[]' ), true )
		},

	})
}
