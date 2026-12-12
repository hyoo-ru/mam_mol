namespace $ {

	export type $mol_syntax2_lexem = RegExp | readonly ( readonly [ after : RegExp | null , regExp : RegExp ] )[]

	/**
	 * Creates lexer by dictionary of lexems. Lexem that started first wins. Then lexem that declared earlier wins. Use regexp capture to take parts of token.
	 * Lexem may be a list of `[ after, regExp ]` variants: `regExp` matches only right after text that ends with `after` (looks back up to 16 chars). It replaces lookbehind which old Safari can't parse.
	 */
	export class $mol_syntax2< Lexems extends { [ name : string ] : $mol_syntax2_lexem } = {} > {

		constructor(
			public lexems : Lexems
		) {

			for( let name in lexems ) {

				const lexem : $mol_syntax2_lexem = lexems[ name ]
				const variants = lexem instanceof RegExp ? [ [ null , lexem ] as const ] : lexem

				for( const [ after , regExp ] of variants ) {
					this.rules.push({
						name : name ,
						regExp : regExp ,
						size : RegExp( '^$|' + regExp.source ).exec( '' )!.length - 1 ,
						after : after && RegExp( `(?:${ after.source })(?![^])` , 'mu' ),
						sticky : RegExp( regExp.source , 'ymu' ),
					})
				}

			}

			const parts = '(' + this.rules.map( rule => rule.regExp.source ).join( ')|(' ) + ')'
			this.regexp = RegExp( `([\\s\\S]*?)(?:(${ parts })|$(?![^]))` , 'gmu' )

		}

		rules = [] as Array<{
			regExp : RegExp ,
			name : string ,
			size : number ,
			after : RegExp | null ,
			sticky : RegExp ,
		}>

		regexp : RegExp

		tokenize(
			text : string ,
			handle : ( name : string , found : string , chunks : string[] , offset : number )=> void ,
		) {

			let end = 0

			lexing : while( end < text.length ) {

				const start = end
				let from = start

				while( true ) {

					this.regexp.lastIndex = from
					var found = this.regexp.exec( text )!

					end = this.regexp.lastIndex
					if( start === end ) throw new Error( 'Empty token' )

					const pos = found.index + found[ 1 ].length
					const prefix = text.slice( start , pos )

					var suffix = found[ 2 ]
					if( !suffix ) {
						if( prefix ) handle( '' , prefix , [ prefix ] , start )
						continue lexing
					}

					let offset = 4
					let index = 0

					for( ; index < this.rules.length ; ++ index ) {
						if( found[ offset - 1 ] ) break
						offset += this.rules[ index ].size + 1
					}

					if( index === this.rules.length ) $mol_fail( new Error( '$mol_syntax2 is broken' ) )

					const head = text.slice( Math.max( 0 , pos - 16 ) , pos )

					for( let i = index ; i < this.rules.length ; ++ i ) {

						const rule = this.rules[ i ]
						let token = suffix
						let chunks = found.slice( offset , offset + rule.size )

						if( i > index ) {
							rule.sticky.lastIndex = pos
							const match = rule.sticky.exec( text )
							if( !match?.[ 0 ] ) continue
							token = match[ 0 ]
							chunks = match.slice( 1 , 1 + rule.size )
						}

						if( rule.after && !rule.after.test( head ) ) continue

						if( prefix ) handle( '' , prefix , [ prefix ] , start )
						handle( rule.name , token , chunks , pos )

						end = pos + token.length
						continue lexing

					}

					from = pos + ( text.codePointAt( pos )! > 0xFFFF ? 2 : 1 )

				}

			}

		}

		parse(
			text : string ,
			handlers : { [ key in keyof Lexems | '' ] : ( found : string , chunks : string[] , offset : number )=> void } ,
		) : void {
			this.tokenize( text , ( name , ...args )=> handlers[ name ]( ... args ) )
		}

	}

}
