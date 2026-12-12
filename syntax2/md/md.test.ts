namespace $ {
	$mol_test({
		
		'$mol_syntax2_md_flow'() {
			
			const check = ( input : string , right : [ string , string , string[] , number ][] )=> {
				const tokens = [] as typeof right
				$mol_syntax2_md_flow.tokenize( input , ( ... token )=> tokens.push( token ) )
				$mol_assert_equal( tokens , right ) 
			}

			check( 'Hello,\nWorld..\r\n\r\n\nof Love!' , [
				[ 'block' , 'Hello,\n' , [ 'Hello,', '\n' ] , 0 ] ,
				[ 'block' , 'World..\r\n\r\n\n' , [ 'World..' , '\r\n\r\n\n' ] , 7 ] ,
				[ 'block' , 'of Love!' , [ 'of Love!' , '' ] , 19 ] ,
			] )
			
			check( '# Header1\n\nHello!\n\n## Header2' , [
				[ 'header' , '# Header1\n\n' , [ '#' , ' ' , 'Header1' , '\n\n' ] , 0 ] ,
				[ 'block' , 'Hello!\n\n' , [ 'Hello!' , '\n\n' ] , 11 ] ,
				[ 'header' , '## Header2' , [ '##' , ' ' , 'Header2' , '' ] , 19 ] ,
			] )
			
			check( '```\nstart()\n```\n\n```jam.js\nrestart()\n```\n\nHello!\n\n```\nstop()\n```' , [
				[ 'code' , '```\nstart()\n```\n\n' , [ '```' , '' , 'start()\n' , '```' , '\n\n' ] , 0 ] ,
				[ 'code' , '```jam.js\nrestart()\n```\n\n' , [ '```' , 'jam.js' , 'restart()\n' , '```' , '\n\n' ] , 17 ] ,
				[ 'block' , 'Hello!\n\n' , [ 'Hello!' , '\n\n' ] , 42 ] ,
				[ 'code' , '```\nstop()\n```' , [ '```' , '' , 'stop()\n' , '```' , '' ] , 50 ] ,
			] )
			
			check( '| header1 | header2\n|----|----\n| Cell11 | Cell12\n| Cell21 | Cell22\n\n| Cell11 | Cell12\n| Cell21 | Cell22\n' , [
				[ 'table' , '| header1 | header2\n|----|----\n| Cell11 | Cell12\n| Cell21 | Cell22\n\n' , [ '| header1 | header2\n|----|----\n| Cell11 | Cell12\n| Cell21 | Cell22\n' , '\n' ] , 0 ] ,
				[ 'table' , '| Cell11 | Cell12\n| Cell21 | Cell22\n' , [ '| Cell11 | Cell12\n| Cell21 | Cell22\n' , '' ] , 68 ] ,
			] )

		} ,

		'$mol_syntax2_md_code lexems after context'() {

			const check = ( input : string , right : [ string , string , string[] , number ][] )=> {
				const tokens = [] as typeof right
				$mol_syntax2_md_code.tokenize( input , ( ... token )=> tokens.push( token ) )
				$mol_assert_equal( tokens , right )
			}

			check( '\t\tconst a = new Foo' , [
				[ 'code-indent' , '\t\t' , [] , 0 ] ,
				[ 'code-keyword' , 'const ' , [ 'const ' , 'const' , ' ' ] , 2 ] ,
				[ 'code-word' , 'a' , [] , 8 ] ,
				[ '' , ' ' , [ ' ' ] , 9 ] ,
				[ 'code-punctuation' , '=' , [] , 10 ] ,
				[ '' , ' ' , [ ' ' ] , 11 ] ,
				[ 'code-keyword' , 'new ' , [ 'new ' , 'new' , ' ' ] , 12 ] ,
				[ 'code-word' , 'Foo' , [] , 16 ] ,
			] )

			check( '=return x' , [
				[ 'code-punctuation' , '=' , [] , 0 ] ,
				[ 'code-word' , 'return' , [] , 1 ] ,
				[ '' , ' ' , [ ' ' ] , 7 ] ,
				[ 'code-word' , 'x' , [] , 8 ] ,
			] )

			check( 'a::b->c' , [
				[ 'code-word' , 'a' , [] , 0 ] ,
				[ 'code-punctuation' , ':' , [] , 1 ] ,
				[ 'code-punctuation' , ':' , [] , 2 ] ,
				[ 'code-field' , 'b-' , [] , 3 ] ,
				[ 'code-punctuation' , '>' , [] , 5 ] ,
				[ 'code-field' , 'c' , [] , 6 ] ,
			] )

			check( 'x, k: 1' , [
				[ 'code-word' , 'x' , [] , 0 ] ,
				[ 'code-punctuation' , ',' , [] , 1 ] ,
				[ '' , ' ' , [ ' ' ] , 2 ] ,
				[ 'code-field' , 'k:' , [] , 3 ] ,
				[ '' , ' ' , [ ' ' ] , 5 ] ,
				[ 'code-number' , '1' , [ '' ] , 6 ] ,
			] )

			check( '\tkey: 1' , [
				[ 'code-indent' , '\t' , [] , 0 ] ,
				[ 'code-field' , 'key:' , [] , 1 ] ,
				[ '' , ' ' , [ ' ' ] , 5 ] ,
				[ 'code-number' , '1' , [ '' ] , 6 ] ,
			] )

			check( '\t@ $mol_mem' , [
				[ 'code-indent' , '\t' , [] , 0 ] ,
				[ 'code-decorator' , '@ $mol_mem' , [] , 1 ] ,
			] )

			check( 'a@b' , [
				[ 'code-word' , 'a' , [] , 0 ] ,
				[ 'code-punctuation' , '@' , [] , 1 ] ,
				[ 'code-word' , 'b' , [] , 2 ] ,
			] )

			check( 'x # note' , [
				[ 'code-word' , 'x' , [] , 0 ] ,
				[ '' , ' ' , [ ' ' ] , 1 ] ,
				[ 'code-comment-inline' , '# note' , [] , 2 ] ,
			] )

			check( 'x#y' , [
				[ 'code-word' , 'x' , [] , 0 ] ,
				[ 'code-link' , '#y' , [] , 1 ] ,
			] )

		} ,

	})
}
