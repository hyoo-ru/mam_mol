namespace $ {

	export class $mol_build2_bundle_package_json extends $mol_build2_bundle {

		// Версия берётся из уже установленного локального node_modules приложения,
		// чтобы зависимости в package.json совпадали с тем, что реально стоит.
		npm_version( slice: $mol_build2_package_slice, dep: string ) {
			const json = slice.npm_package( dep )
			if( !json.exists() ) return '*'
			const version = JSON.parse( json.text() ).version
			return version ? `^${ version }` : '*'
		}

		npm_names( slice: $mol_build2_package_slice ) {
			return slice.node_deps().filter( dep => !$node_internal_check( dep ) && dep !== 'internal' ).sort()
		}
		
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
				devDependencies?: Record<string, string>
				scripts?: Record<string, string>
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

			const keywords = [ ... slice.graph().nodes ]
				.filter( Boolean )
				.map( file => file.relate( root_dir ) )
				.filter( path => /^[a-z0-9_\/]+$/.test( path ) )
				.filter( path => !/[.-]/.test( path ) )
				.map( path => '$' + path.replaceAll( '/', '_' ) )

			const existing = target.exists() ? ( JSON.parse( target.text() ) as {
				dependencies?: Record< string, string >
				devDependencies?: Record< string, string >
				scripts?: Record< string, string >
			} ) : null

			const dependencies = { ... existing?.dependencies, ... pkg?.dependencies }
			const devDependencies = { ... existing?.devDependencies, ... pkg?.devDependencies }
			const scripts = { ... existing?.scripts, ... pkg?.scripts }

			// Локальный node_modules per app: приложение определяем по наличию index.html.
			// npm ставит пакеты и сохраняет их в package.json в output этого приложения,
			// поэтому здесь дописываем зависимости web/node и scripts.start только для app-паков.
			// У библиотек без index.html этих app-полей быть не должно.
			if( pack.dir().resolve( 'index.html' ).exists() ) {

				const web = pack.slice( this.$.$mol_build2_package_slice_web_prod )
				const node = pack.slice( this.$.$mol_build2_package_slice_node_test )
				const web_deps = this.npm_names( web )
				const dev_deps = this.npm_names( node ).filter( dep => !web_deps.includes( dep ) )

				for( const dep of web_deps ) {
					if( dependencies[ dep ] ) continue
					dependencies[ dep ] = this.npm_version( web, dep )
				}
				for( const dep of dev_deps ) {
					if( dependencies[ dep ] || devDependencies[ dep ] ) continue
					devDependencies[ dep ] = this.npm_version( node, dep )
				}

				if( !scripts.start ) {
					const path = pack.output().relate( root_dir )
					const builder = 'mol/build2/start'
					scripts.start = `cd ${ path.split( '/' ).map( ()=> '..' ).join( '/' ) } && npx mam ${ builder } && node ${ builder }/-/node.js ${ pack.dir().relate( root_dir ) }`
				}

			} else {

				const node_deps = /node/.test( slice.prefix() ) ? slice.node_deps() : []
				for( let dep of node_deps ) {
					if( $node_internal_check( dep ) ) continue
					if( dep === 'internal' ) continue
					dependencies[ dep ] = `*`
				}

			}
			
			// что бы name и version были первыми в package.json
			const base = { ... existing, ... pkg } as Record< string, unknown >
			delete base.name
			delete base.version

			const extra = {
				...( Object.keys( scripts ).length ? { scripts } : {} ),
				...( Object.keys( devDependencies ).length ? { devDependencies } : {} ),
			}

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

				...base,
				...extra,
				dependencies,
				keywords,
			}

			target.text( JSON.stringify( json , null , '  ' ) )
			
			this.log( target , Date.now() - start )
			
			return [ target ]
		}

	}
	
}
