namespace $ {

	// здесь ни один тест не ждёт flush от вотчера: проверяются только реактивные связи внутри процесса,
	// то есть то, что mol_file знает об изменениях, которые сделал сам (exists, text, clone, sub).
	// вотчеры ставятся (sub держит свой watch), но события от них не ожидаются и не используются.
	// изменения мимо mol_file делаются только через File.touch.

	$mol_test({

		'dropped via exists file disappears from cached listing'() {
			return $mol_file_test_mock.tmp( async ( File ) => {

				File.touch( 'a.txt' )
				File.touch( 'b.txt' )

				const dir = File.relative( '' )
				const a = dir.resolve( 'a.txt' )

				$mol_assert_equal( dir.sub().map( file => file.name() ).sort(), [ 'a.txt', 'b.txt' ] )

				a.exists( false )

				$mol_assert_equal( a.exists(), false )

				// sub пересчитался через фильтр по exists, без событий с диска:
				// в дереве список берут через sub, поэтому удалённый файл просто исчезает
				$mol_assert_equal( dir.sub().map( file => file.name() ), [ 'b.txt' ] )

			} )
		},

		'text write creates parents'() {
			return $mol_file_test_mock.tmp( async ( File ) => {

				const dir = File.relative( '' )
				const deep = dir.resolve( 'a/b/c.txt' )

				deep.text( 'hello' )

				$mol_assert_equal( deep.exists(), true )
				$mol_assert_equal( deep.text(), 'hello' )
				$mol_assert_equal( deep.size(), 5 )
				$mol_assert_equal( deep.parent().type(), 'dir' )
				$mol_assert_equal( dir.sub().map( file => file.name() ), [ 'a' ] )

			} )
		},

		'same text rewrite keeps version'() {
			return $mol_file_test_mock.tmp( async ( File ) => {

				File.touch( 'f.txt', 'same' )

				const f = File.relative( 'f.txt' )
				$mol_assert_equal( f.text(), 'same' )

				const version = f.version()
				const modified = f.modified()

				// то же самое содержимое не пишем на диск и не сбрасываем версию
				f.text( 'same' )

				$mol_assert_equal( f.version(), version )
				$mol_assert_equal( f.modified(), modified )
				$mol_assert_equal( f.text(), 'same' )

			} )
		},

		'external change is invisible until version reset'() {
			return $mol_file_test_mock.tmp( async ( File ) => {

				File.touch( 'f.txt', 'old' )

				const f = File.relative( 'f.txt' )
				$mol_assert_equal( f.text(), 'old' )

				File.touch( 'f.txt', 'new' )

				// вотчер не ждём: без reset кеш держит старое, события с диска игнорируются
				$mol_assert_equal( f.text(), 'old' )

				f.version( null )

				$mol_assert_equal( f.text(), 'new' )
				$mol_assert_equal( f.size(), 3 )

			} )
		},

		'dropped via exists file loses type and size'() {
			return $mol_file_test_mock.tmp( async ( File ) => {

				File.touch( 'f.txt', 'data' )

				const f = File.relative( 'f.txt' )
				$mol_assert_equal( f.text(), 'data' )
				$mol_assert_equal( f.size(), 4 )

				f.exists( false )

				$mol_assert_equal( f.exists(), false )
				$mol_assert_equal( f.type(), '' )
				$mol_assert_equal( f.size(), 0 )

			} )
		},

		'buffer of dropped file throws'() {
			return $mol_file_test_mock.tmp( async ( File ) => {

				File.touch( 'f.txt', 'data' )

				const f = File.relative( 'f.txt' )
				$mol_assert_equal( f.text(), 'data' )

				f.exists( false )

				// так и должно быть: удерживаемый buffer обязан сообщить, что данные пропали,
				// а не молча отдать пустоту. Список в дереве берут через sub, он удалённое отфильтрует.
				// путь в сообщение дописывает сам read()
				const enoent = `ENOENT: no such file or directory, open '${ f.path() }'\n${ f.path() }`
				$mol_assert_fail( () => f.buffer(), enoent )
				$mol_assert_fail( () => f.text(), enoent )

			} )
		},

		'clone creates parents'() {
			return $mol_file_test_mock.tmp( async ( File ) => {

				File.touch( 'a/c.txt', 'data' )

				const dir = File.relative( '' )
				const dest = dir.resolve( 'b/d.txt' )

				dir.resolve( 'a/c.txt' ).clone( dest.path() )

				$mol_assert_equal( dest.exists(), true )
				$mol_assert_equal( dest.text(), 'data' )
				$mol_assert_equal( dest.parent().type(), 'dir' )
				$mol_assert_equal( dir.sub().map( file => file.name() ).sort(), [ 'a', 'b' ] )

			} )
		},

	})
}
