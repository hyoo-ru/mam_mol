namespace $ {

	export class $mol_build2_convert_css extends $mol_build2_convert {

		static override match( file: $mol_file ): boolean {
			return /css?$/.test( file.ext() )
		}

		@ $mol_mem
		override generated_sources() {
			const source = this.source()

			const name = source.name()
			const script = source.parent().resolve( `-css/${ name }.ts` )
			
			const id = source.relate( this.root().dir() )
			const styles = source.text()
			const code = 'namespace $ { $'+`mol_style_attach( ${ JSON.stringify( id ) },\n ${ JSON.stringify( styles ) }\n) }`
			script.text( code )
			
			return [ script ]
		}

	}

}
