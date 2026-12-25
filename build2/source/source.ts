namespace $ {

	export type $mol_build2_source_resolver_event = {
		path?: string
		fqn?: string
	}

	/** Source file dependencies extractor. */
	export class $mol_build2_source extends $mol_object {

		static match( _file: $mol_file ): boolean {
			return false
		}

		root(): $mol_build2_root {
			return $mol_fail( new Error( 'root is not set' ) )
		}

		file(): $mol_file {
			return $mol_fail( new Error( 'file is not set' ) )
		}

		deps() {
			return new $mol_build2_source_deps()
		}

		resolved() {
			return {
				deps: new Set< string >(),
				module: false,
				file_deps: new $mol_build2_source_deps(),
			}
		}

		priority( line: string ) {
			const indent = /^([\s\t]*)/.exec( line )!
			return - indent[ 0 ].replace( /\t/g, '    ' ).length / 4
		}

		lookup( path: string ) {
			const root = this.root()
			const root_dir = root.dir()
			const target = path + '/' + path.replace( /.*\//, '' )
			let dep = root_dir.resolve( target )

			while( !dep.exists() ) {
				if( root.pack( dep ).ensure() ) return dep

				const parent = dep.parent()
				if( parent.type() === 'dir' ) parent.sub()
				if( parent === root_dir ) {
					throw new Error( `Absent dependency: ${ dep.relate() }, (${ path })` )
				}
				dep = parent
			}

			root.ensure( dep.path() )

			return dep
		}

	}

}
