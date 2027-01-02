namespace $ {

	async function artifacts( name: string, Bundle: typeof $mol_build2_bundle, Slice: typeof $mol_build2_package_slice ) {
		const root = new $mol_build2_root
		const ensure = new $mol_ts_ensure
		ensure.ensure = ()=> false
		const root_any = root as any
		root_any.ensurer = $mol_const( ensure )
		const pack = root.pack( root.dir().resolve( `mol/build2/fixture/${ name }` ) )
		return await $mol_wire_async( root.bundle( Bundle ) ).artifacts( pack.slice( Slice ) )
	}

	function npm_pack( name: string ) {
		const root = new $mol_build2_root
		const ensure = new $mol_ts_ensure
		ensure.ensure = ()=> false
		const root_any = root as any
		root_any.ensurer = $mol_const( ensure )
		const pack = root.pack( root.dir().resolve( `mol/build2/fixture/${ name }` ) )
		for( const slice of pack.slices() ) slice.npm_install = ()=> {}
		return pack
	}

	async function package_json( name: string ) {
		const pack = npm_pack( name )
		const target = pack.output().resolve( 'package.json' )
		$node.fs.rmSync( target.path(), { force: true } )
		await $mol_wire_async( pack.root().bundle( $mol_build2_bundle_package_json ) )
			.slice_artifacts( pack.slice( $mol_build2_package_slice_web_prod ) )
		if( !target.exists() ) return null
		return JSON.parse( target.text() )
	}

	function npm_packages( name: string ) {
		const pack = npm_pack( name )
		return [ ... pack.slice( $mol_build2_package_slice_web_prod ).graph().nodes ]
			.map( file => file.relate( pack.root().dir() ) )
			.filter( path => /node_modules\/[^/]+\/package\.json$/.test( path ) )
			.sort()
	}

	$mol_test({

		async 'view tree compiles into js bundle'() {
			const script = ( await artifacts( 'view', $mol_build2_bundle_js, $mol_build2_package_slice_node_prod ) ).find( file => file.name() === 'node.js' )
			$mol_assert_equal( /class \$?mol_build2_fixture_view\b/.test( script?.text() ?? '' ), true )
			$mol_assert_equal( script?.text().includes( 'build2 view fixture' ), true )
		},

		async 'deploy copies listed files'() {
			const copied = await artifacts( 'build', $mol_build2_bundle_files, $mol_build2_package_slice_web_prod )
			const target = copied.find( file => /fixture\/build\/static\.txt$/.test( file.path() ) )
			$mol_assert_equal( target?.text(), 'deploy-ok\n' )
		},

		async 'relative imports link esm, commonjs and fqn code'() {
			const script = ( await artifacts( 'link', $mol_build2_bundle_js, $mol_build2_package_slice_node_prod ) ).find( file => file.name() === 'node.js' )
			const context = $node.vm.createContext({ module: {}, require, console, process })
			$node.vm.runInContext( script?.text() ?? '', context )
			$mol_assert_equal( context[ '$' + 'mol_build2_fixture_link' ](), 4 )
		},

		async 'entry point package json lists npm packages of whole bundle'() {
			const json = await package_json( 'npm/app' )
			$mol_assert_equal( Object.keys( json.dependencies ), [ 'esbuild', 'typescript' ] )
			$mol_assert_equal( Object.keys( json.devDependencies ), [ 'jsdom' ] )
			$mol_assert_equal( json.scripts.start, 'cd ../../../../../.. && npx mam mol/build2/start && node mol/build2/start/-/node.js mol/build2/fixture/npm/app' )
		},

		async 'package json without entry point has no app fields'() {
			const json = await package_json( 'npm/bare' )
			$mol_assert_equal( json.scripts, undefined )
			$mol_assert_equal( json.devDependencies, undefined )
		},

		'--prefix only for standalone application'() {
			const app = npm_pack( 'npm/app' )
			const slice = app.slice( $mol_build2_package_slice_web_prod )
			$mol_assert_equal( slice.npm_prefixed(), true )
			$mol_assert_equal( npm_pack( 'npm/bare' ).slice( $mol_build2_package_slice_web_prod ).npm_prefixed(), false )
			const root_any = app.root() as any
			root_any.standalone = ()=> false
			$mol_assert_equal( slice.npm_prefixed(), false )
		},

		'entry point resolves npm packages from own node modules'() {
			$mol_assert_equal( npm_packages( 'npm/app' ), [
				'mol/build2/fixture/npm/app/-/node_modules/esbuild/package.json',
				'mol/build2/fixture/npm/app/-/node_modules/typescript/package.json',
			] )
			$mol_assert_equal( npm_packages( 'npm/bare' ), [ 'mol/build2/fixture/npm/bare/-/node_modules/esbuild/package.json' ] )
		},

	})

}
