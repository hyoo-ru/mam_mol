namespace $ {

	export class $mol_build2_package_slice_web extends $mol_build2_package_slice {

		override filter( file: $mol_file ) {
			if( !super.filter( file ) ) return false
			if( /\.node\./.test( file.name() ) ) return false
			return true
		}

		override prefix() {
			return 'web'
		}

		override npm_save() { return 'prod' as 'prod' | 'dev' | null }

		@ $mol_mem
		override bundle_classes(): ( typeof $mol_build2_bundle )[] {
			return [
				...super.bundle_classes(),
				this.$.$mol_build2_bundle_css,
			]
		}

	}

	export class $mol_build2_package_slice_web_prod extends $mol_build2_package_slice_web {

		override filter( file: $mol_file ) {
			if( !super.filter( file ) ) return false
			if( /\.(test|dev)\./.test( file.name() ) ) return false
			return true
		}
		
	}

	export class $mol_build2_package_slice_web_test extends $mol_build2_package_slice_web {

		override prefix() {
			return 'web.test'
		}

		override bundle_classes() {
			return this.root().bundle_test_classes()
		}
		
		override filter( file: $mol_file ) {
			if( !super.filter( file ) ) return false
			return true
		}

	}

}
