namespace $ {

	export type $mol_build2_source_npm = {
		deps: Set< string >
		members: Map< string, Set< string > | null >
	}

	export type $mol_build2_source_resolved = {
		deps: Map< $mol_file, number >
		npm: $mol_build2_source_npm
		module: boolean
	}

	export type $mol_build2_source_resolver_event =
		| { path?: undefined, fqn: string, priority: number }
		| { fqn?: undefined, path: string, priority: number }
		| { fqn?: undefined, path?: undefined, priority: number }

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
			return new Map< $mol_file, number >()
		}

		priority( line: string ) {
			const indent = /^([\s\t]*)/.exec( line )!
			return - indent[ 0 ].replace( /\t/g, '    ' ).length / 4
		}

		dep_add( deps: Map< $mol_file, number >, dep: $mol_file, priority: number ) {
			const existed = deps.get( dep )
			if( existed === undefined || existed < priority ) deps.set( dep, priority )
		}

		event_add( deps: Map< $mol_file, number >, event: $mol_build2_source_resolver_event ) {
			let path = 'node'
			if( event.fqn !== undefined ) {
				path = event.fqn === 'npm' ? 'mol/build2/npm' : event.fqn.replace( /[._]/g, '/' )
			}

			if( event.path !== undefined ) {
				const dep = this.path_resolve( event.path )
				if( dep ) this.dep_add( deps, dep, event.priority )
				if( event.path[ 0 ] !== '.' ) return
			}

			this.dep_add( deps, this.lookup( path ), event.priority )
		}

		path_resolve( path: string ) {
			if( $node_internal_check( path ) ) return null
			if( path[0] !== '.' ) return this.root().dir().resolve( path )
			return this.path_module( path ) ?? this.file().parent().resolve( path )
		}

		path_module( path: string ) {
			const dir = this.file().parent()
			const variants = [
				path,
				path + '.ts',
				path + '.tsx',
				path + '.js',
				path.replace( /\.js$/, '.ts' ),
				path + '/index.ts',
				path + '/index.js',
			]
			return variants.map( variant => dir.resolve( variant ) ).find( file => file.type() === 'file' ) ?? null
		}

		lookup( path: string ): $mol_file {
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
