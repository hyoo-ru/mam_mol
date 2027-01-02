namespace $ {

	export class $mol_build2_source_js extends $mol_build2_source {

		static override match( file: $mol_file ): boolean {
			return /\.js$/.test( file.ext() )
		}

		protected event_add( event: $mol_build2_source_resolver_event ): readonly $mol_file[] {
			const deps = [] as $mol_file[]

			let path = 'node'
			if( event.fqn !== undefined ) {
				path = event.fqn === 'npm' ? 'mol/build2/npm' : event.fqn.replace( /[._]/g, '/' )
			}

			if( event.path !== undefined ) {
				const dep = this.path_resolve( event.path )
				if( event.path[ 0 ] !== '.' ) {
					if( dep ) deps.push( dep )
					return deps
				}
				deps.push( this.lookup( path ) )
				if( dep ) deps.push( dep )
				return deps
			}

			deps.push( this.lookup( path ) )

			return deps
		}

		protected path_resolve( path: string ) {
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

		@ $mol_mem
		override resolved() {
			return this.root().resolve(
				this.file().text(),
				event => this.event_add( event ),
			)
		}

		@ $mol_mem
		override deps() {
			const deps = new $mol_build2_source_deps()
			const file = this.file()
			const root = this.root()
			const root_dir = root.dir()

			if( /(^|\/)node_modules\//.test( file.relate( root_dir ) ) ) return deps

			for( const [ dep, priority ] of this.resolved().file_deps ) {
				deps.add_prio( dep, priority )
			}

			return deps
		}

	}

}
