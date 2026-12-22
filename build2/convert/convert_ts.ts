namespace $ {

	export class $mol_build2_convert_ts extends $mol_build2_convert {

		static override match( file: $mol_file ): boolean {
			return /tsx?$/.test( file.ext() )
		}

		@ $mol_mem
		override generated_artifacts() {
			return [
				this.js(),
				this.map(),
			]
		}

		@ $mol_mem
		js() {
			const source = this.source()
			const res = this.transpile_out()

			const js = source.parent().resolve( source.name() + '.js' )

			const text = res.text + '//' + source.relate() + '\n'

			js.text( text, 'virt' )
			js.text()
			return js
		}

		@ $mol_mem
		map() {
			const source = this.source()
			const res = this.transpile_out()
			const map = source.parent().resolve( source.name() + '.js.map' )
			map.text( JSON.stringify(res.map ?? {}), 'virt' )
			map.text()
			return map
		}

		@ $mol_mem
		transpile_out() {
			const source = this.source()

			const is_module = this.root().source([ this.$.$mol_build2_source_ts, source ])?.module()

			const src_text = source.text()
			return this.root().checker().transpile(src_text, is_module, source.path())
		}
		
	}

}
