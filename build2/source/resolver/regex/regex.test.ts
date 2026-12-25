namespace $ {
	$mol_test({

		'module by top level export'() {
			const resolver = new $mol_build2_source_resolver_regex
			$mol_assert_equal( resolver.module_of( `export const x = 1` ), true )
		},

		'namespace script is not module'() {
			const resolver = new $mol_build2_source_resolver_regex
			$mol_assert_equal( resolver.module_of( `namespace $ {\n\texport const x = 1\n}` ), false )
		},

		'module after regexp with double quote'() {
			const resolver = new $mol_build2_source_resolver_regex
			$mol_assert_equal( resolver.module_of( `const re = /["']/\nexport const x = 1` ), true )
		},

		'module after regexp with single quote'() {
			const resolver = new $mol_build2_source_resolver_regex
			$mol_assert_equal( resolver.module_of( `const re = /'/\nimport { a } from './a'` ), true )
		},

	})
}
