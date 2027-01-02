namespace $ {
	
	export class $mol_window_web extends $mol_object {
		
		@ $mol_mem
		static size() {
			this.resizes()
			return {
				width: self.innerWidth,
				height: self.innerHeight,
			}
		}
		
		@ $mol_mem
		static resizes( next?: Event ) { return next }
		
	}

	$.$mol_window = $mol_window_web

	self.addEventListener( 'resize', event => $mol_window_web.resizes( event ) )
	
}
