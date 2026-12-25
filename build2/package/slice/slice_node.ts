namespace $ {

	export class $mol_build2_package_slice_node extends $mol_build2_package_slice {

		override filter( file: $mol_file ) {
			if( !super.filter( file ) ) return false
			if( /\.web\./.test( file.name() ) ) return false
			return true
		}

		override prefix() {
			return 'node'
		}

	}

	export class $mol_build2_package_slice_node_prod extends $mol_build2_package_slice_node {

		override filter( file: $mol_file ) {
			if( !super.filter( file ) ) return false
			if( /\.(test|dev)\./.test( file.name() ) ) return false
			return true
		}
		
	}

	export class $mol_build2_package_slice_node_test extends $mol_build2_package_slice_node {

		override prefix() {
			return 'node.test'
		}

		override filter( file: $mol_file ) {
			if( !super.filter( file ) ) return false
			// if( /\.test\./.test( file.name() ) ) return false
			return true
		}

		override bundle_classes() {
			return this.root().bundle_test_classes()
		}

	}

}
