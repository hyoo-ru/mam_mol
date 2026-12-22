namespace $ {

	export class $mol_build2_bundle_package_json extends $mol_build2_bundle {
		
		@ $mol_mem_key
		override slice_artifacts( slice: $mol_build2_package_slice ) {
			const start = Date.now()

			const pack = slice.pack()
			const root_dir = slice.root().dir()

			const source = pack.dir().resolve( `package.json` )
			const target = pack.output().resolve( `package.json` )

			const pkg = source.exists() ? (JSON.parse( source.text() ) as {
				name?: string
				version?: string
				dependencies?: Record<string, string>
				keywords?: string[]
			}) : null
			
			const name = pkg?.name || pack.dir().relate( root_dir ).replace( /\//g, '_' )

			// Если имя не npm-пакет и не содержит package.json, пытаемся вытащить версию из гита (уже с тегом и хэшем, не нужно инкрементить)
			let version = pkg ? null : pack.root().version(pack.dir().path())

			if (! version) {
				version = this.$.$mol_semver.from_string(pkg?.version || '0.0.0')
				version.patch = Number(new this.$.$mol_time_moment().toString('YYYYMMDDhhmmss'))
				version.pre = ''
			}

			const dependencies = { ... pkg?.dependencies }
			const node_deps = /node/.test( slice.prefix() ) ? slice.node_deps(): []
			for( let dep of node_deps ) {
				if( $node_internal_check( dep ) ) continue
				if( dep === 'internal' ) continue
				dependencies[ dep ] = `*`
			}
			
			const keywords = [ ... slice.graph().nodes ]
				.filter( Boolean )
				.map( file => file.relate( root_dir ) )
				.filter( path => /^[a-z0-9_\/]+$/.test( path ) )
				.filter( path => !/[.-]/.test( path ) )
				.map( path => '$' + path.replaceAll( '/', '_' ) )
			

			// что бы name и version были первыми в package.json
			delete pkg?.name
			delete pkg?.version

			const json = {
				name,
				version: version.toString(),

				exports: {
					node: {
						import : './node.mjs',
						default : './node.js'
					},
					types : './web.d.ts',
					import : './web.mjs',
					default : './web.js'
				},
				main : './web.js' ,
				module : './web.mjs',
				browser : './web.js',
				types : './web.d.ts',

				...pkg,
				dependencies,
				keywords,
			}

			target.text( JSON.stringify( json , null , '  ' ) )
			
			this.log( target , Date.now() - start )
			
			return [ target ]
		}

	}
	
}
