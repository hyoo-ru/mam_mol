namespace $ {

	export class $mol_build2_bundle_audit_js extends $mol_build2_bundle {
		@ $mol_mem_key
		override slice_artifacts( slice: $mol_build2_package_slice ) {
			const start = Date.now()
			
			const prefix = slice.prefix().replace( /\.test$/, '' )
			
			const output = slice.pack().output()
			const target = output.resolve( `${prefix}.audit.js` )

			const checker_slice = this.ts_paths( slice )

			const changes = checker_slice.state()
			
			for( const src of checker_slice.sources() ) {
				const path = src.path()
				if( /\.d\.ts/.test( path ) ) continue
				const file = this.$.$mol_file.absolute( path )

				this.root().convert([ this.$.$mol_build2_convert_ts, file ])?.transpile_out()
			}

			const errors = Object.values(changes?.errors ?? {}).flatMap(error_message => error_message.map(m => new Error( m ))) ?? []

			this.log( target, Date.now() - start )
			
			if( errors.length ) {
				$mol_fail_hidden( new $mol_error_mix( `Build fail ${ slice.pack().dir().relate( slice.root().dir() ) }`, {}, ... errors ) )
			}

			target.text( `console.info( '%c ▫ $mol_build2 ▫ Audit passed', 'color:forestgreen; font-weight:bolder' )` )
			
			return [ target ]
		}

		@ $mol_mem_key
		ts_paths( slice: $mol_build2_package_slice ) {

			const sources = [ ...slice.files_of( this.$.$mol_build2_source_ts ) ]

			const lines = [] as string[]

			for( const dep of slice.node_deps() ) {
				lines.push( '\t' + JSON.stringify( dep ) + ': typeof import\( ' + JSON.stringify( dep ) + ' )' )
			}

			if( lines.length > 0 ) {

				const is_node = /node/.test( slice.prefix() )

				const decls = [ 'interface $'+'npm {\n ' + lines.join( '\n' ) + '\n}' ]
				if( is_node ) decls.push( 'interface $node {\n ' + lines.join( '\n' ) + '\n}' )

				const types = slice.pack().dir().resolve( `-${ is_node ? 'node' : 'web' }/deps.d.ts` )
				types.text( decls.join( '\n' ) )
				sources.push( types )

			}

			return this.root().checker().slice_make(sources)
		}

	}

}
