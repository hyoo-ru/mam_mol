namespace $ {

	export class $mol_build2_fixture_shout extends $mol_build2_convert {

		static override match( file: $mol_file ) {
			return /\.(shout|whisper)$/.test( file.name() )
		}

		@ $mol_mem
		override generated_sources() {
			const source = this.source()
			const name = '$' + source.parent().relate( this.root().dir() ).replace( /\//g, '_' ) + '_' + source.name().replace( /\.\w+$/, '' )
			const script = source.parent().resolve( `-shout/${ source.name() }.ts` )
			script.text( `namespace $ { export const ${ name } = ${ JSON.stringify( source.text().trim().toUpperCase() ) } }\n` )
			return [ script ]
		}

	}

	$mol_build2_root.plugin( $mol_build2_fixture_shout )

}
