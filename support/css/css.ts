namespace $ {

	let cache = null as null | boolean
	export function $mol_support_css_overflow_anchor( this: $ ) {
		
		if( cache !== null ) return cache
		if( this.$mol_dom.navigator.platform === 'iPhone' ) return cache = false
		if( this.$mol_dom.CSS?.supports( 'overflow-anchor:auto' ) ) return cache = true
		
		return false
	}

}
