namespace $ {

	function temp_dir( task: ( path: string )=> void ) {
		const path = $node.fs.mkdtempSync( $node.path.join( $node.os.tmpdir(), 'mol_file_' ) )
		try {
			task( path )
		} finally {
			$node.fs.rmSync( path, { recursive: true, force: true } )
		}
	}

	$mol_test({

		'cached listing gets file that was absent before'() {
			temp_dir( path => {

				class File extends $mol_file_node {
					override watcher() {
						return { birthtime: 0, destructor() {} }
					}
				}

				$node.fs.writeFileSync( $node.path.join( path, 'a' ), '' )

				const dir = File.absolute( path )
				const added = dir.resolve( 'b' )

				$mol_assert_equal( added.exists(), false )
				$mol_assert_equal( dir.sub().map( file => file.name() ), [ 'a' ] )

				$mol_assert_equal(added.parent(), dir)

				$node.fs.writeFileSync( added.path(), '' )
				File[ 'changed_add' ]( 'rename', added.path() )
				File.flush()
				$mol_assert_equal( dir.sub().map( file => file.name() ).sort(), [ 'a', 'b' ] )

			} )
		},

	})

}

