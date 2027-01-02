namespace $ {

	function pack( name: string ) {
		const root = new $mol_build2_root
		const ensure = new $mol_ts_ensure
		ensure.ensure = ()=> false
		const root_any = root as any
		root_any.ensurer = $mol_const( ensure )
		return root.pack( root.dir().resolve( `mol/build2/fixture/${ name }` ) )
	}

	async function run( name: string ) {
		const slice = pack( name ).slice( $mol_build2_package_slice_node_prod )
		const artifacts = await $mol_wire_async( slice.root().bundle( $mol_build2_bundle_js ) ).artifacts( slice )
		const script = artifacts.find( file => file.name() === 'node.js' )
		const context = $node.vm.createContext({ module: {}, require, console, process })
		$node.vm.runInContext( script?.text() ?? '', context )
		return context[ '$' + 'mol_build2_fixture_' + name ]()
	}

	$mol_test({

		'build files are taken by graph'() {
			const files = pack( 'plugged' ).slice( $mol_build2_package_slice_build_scan ).build_files()
			$mol_assert_equal( files.map( file => file.name() ), [ 'plugged.build.ts' ] )
		},

		'pack without build files has no plugins'() {
			$mol_assert_equal( pack( 'leaf' ).plugins(), [] )
		},

		async 'build files stay out of bundles'() {
			const files = [ ... await $mol_wire_async( pack( 'plugged' ).slice( $mol_build2_package_slice_node_prod ) ).files() ]
			$mol_assert_equal( files.some( file => /\.build\./.test( file.name() ) ), false )
		},

		async 'builder modules stay out of build bundle'() {
			const script = await $mol_wire_async( pack( 'plugged' ).slice( $mol_build2_package_slice_build ) ).script()
			if( !script ) $mol_fail( new Error( 'Build script not generated' ) )
			$mol_assert_equal( /class \$mol_build2_convert\b/.test( script.text() ), false )
			$mol_assert_equal( new RegExp( 'class \\$' + 'mol_build2_fixture_shout\\b' ).test( script.text() ), true )
		},

		async 'plugin from build file converts pack sources'() {
			$mol_assert_equal( await run( 'plugged' ), 'HI' )
		},

		async 'plugin from build file is pack local'() {
			const plugged = await $mol_wire_async( pack( 'plugged' ).slice( $mol_build2_package_slice_node_prod ) ).convert_classes()
			const leaf = await $mol_wire_async( pack( 'leaf' ).slice( $mol_build2_package_slice_node_prod ) ).convert_classes()
			$mol_assert_equal( plugged.some( Convert => Convert.name === '$' + 'mol_build2_fixture_shout' ), true )
			$mol_assert_equal( leaf.some( Convert => Convert.name === '$' + 'mol_build2_fixture_shout' ), false )
		},

		async 'plugin from library build file sees only library files'() {
			const slice = pack( 'scoped' ).slice( $mol_build2_package_slice_node_prod )
			const dir = slice.pack().dir()
			$mol_assert_equal( ( await $mol_wire_async( slice ).converts( dir.resolve( 'lib/hi.shout' ) ) ).length, 1 )
			$mol_assert_equal( ( await $mol_wire_async( slice ).converts( dir.resolve( 'own.shout' ) ) ).length, 0 )
			$mol_assert_equal( await run( 'scoped' ), 'HI' )
		},

		async 'plugin nested in pack does not load the pack'() {
			const script = await $mol_wire_async( pack( 'nested' ).slice( $mol_build2_package_slice_build ) ).script()
			$mol_assert_equal( script!.text().includes( 'mol_build2_fixture_nested = ' ), false )
			$mol_assert_equal( await run( 'nested' ), 'HI' )
		},

		async 'plugins matching one file fail the build'() {
			const error = await run( 'clash' ).then( ()=> null, ( error: Error )=> error )
			$mol_assert_equal(
				error?.message,
				'Plugins conflict on mol/build2/fixture/clash/clash.whisper: $' + 'mol_build2_fixture_shout, $' + 'mol_build2_fixture_whisper',
			)
		},

	})

}
