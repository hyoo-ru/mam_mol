namespace $ {

	export class $mol_build2_convert_npm extends $mol_build2_convert {

		static override match( file: $mol_file ): boolean {
			if( file.name() !== 'package.json' ) return false

			const parent = file.parent()
			const scope = parent.parent()

			if( scope.name() === 'node_modules' ) return !parent.name().startsWith( '@' )
			return scope.name().startsWith( '@' ) && scope.parent().name() === 'node_modules'
		}

		@ $mol_mem
		name() {
			const parent = this.source().parent()
			const scope = parent.parent()
			return scope.name().startsWith( '@' ) ? `${ scope.name() }/${ parent.name() }` : parent.name()
		}

		resolve_dir() {
			let dir = this.source().parent()
			while( dir.name() !== 'node_modules' ) dir = dir.parent()
			return dir.parent()
		}

		entry_all() {
			return `module.${''}exports = require${''}( ${ JSON.stringify( this.name() ) } )`
		}

		build( contents: string ) {

			const builtins = ( $node[ 'node:module' ] as typeof import('node:module') ).builtinModules

			const built = $node.esbuild.buildSync({
				stdin: {
					contents,
					resolveDir: this.resolve_dir().path(),
					loader: 'js',
				},
				bundle: true,
				platform: 'browser',
				format: 'cjs',
				treeShaking: true,
				external: [ ... builtins, ... builtins.map( name => 'node:' + name ) ],
				write: false,
				logLevel: 'silent',
			})

			return built.outputFiles[ 0 ].text
		}

		@ $mol_mem_key
		override artifacts_for( slice: $mol_build2_package_slice ) {

			if( !/^web/.test( slice.prefix() ) ) return []

			this.source().text()

			const name = this.name()

			const chunk = this.build( this.entry_all() )

			const target = this.source().parent().resolve( `-npm/${ slice.prefix() }.js` )

			target.text( [
				'var $node = $node || {}',
				'var $'+'npm = $'+'npm || {}',
				`void function( module ) { var ${''}exports = module.${''}exports`,
				chunk,
				`$${''}npm[ ${ JSON.stringify( name ) } ] = $node[ ${ JSON.stringify( name ) } ] = module.${''}exports`,
				'}.call( {}, { exports: {} } )',
			].join( '\n' ) )

			return [ target ]
		}

	}

}
