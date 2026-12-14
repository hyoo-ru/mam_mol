namespace $ {
	$mol_test({

		'cached listing gets file that was absent before'() {
			return $mol_file_test_mock.tmp( async ( File ) => {

				File.touch( 'a.txt' )

				const dir = File.relative( '' )
				const added = dir.resolve( 'b.txt' )

				$mol_assert_equal( added.exists(), false )
				$mol_assert_equal( dir.sub().map( file => file.name() ), [ 'a.txt' ] )

				$mol_assert_equal( added.parent(), dir )

				const waiter = File.waiter_make()
				File.touch( added.path() )
				await waiter

				$mol_assert_equal( dir.sub().map( file => file.name() ).sort(), [ 'a.txt', 'b.txt' ] )

			} )
		},

		// всё, что меняет диск помимо mol_file, делается через File.touch / File.rm,
		// после изменения ждём один flush от вотчера: два ожидания не влезают в таймаут $mol_test (1 сек)

		'cached listing drops file removed externally'() {
			return $mol_file_test_mock.tmp( async ( File ) => {

				File.touch( 'a.txt' )
				File.touch( 'b.txt' )

				const dir = File.relative( '' )
				const a = dir.resolve( 'a.txt' )

				$mol_assert_equal( dir.sub().map( file => file.name() ).sort(), [ 'a.txt', 'b.txt' ] )

				const waiter = File.waiter_make()
				File.rm( 'a.txt' )
				await waiter

				$mol_assert_equal( a.exists(), false )
				$mol_assert_equal( dir.sub().map( file => file.name() ), [ 'b.txt' ] )

			} )
		},

		'tree listing stays valid after external removal'() {
			return $mol_file_test_mock.tmp( async ( File ) => {

				File.touch( 'a.txt', '1' )
				File.touch( 'b.txt', '2' )

				const dir = File.relative( '' )

				// как в дереве: держим список и текст каждого файла из него
				const listing = () => dir.sub().map( file => file.name() + '=' + file.text() ).sort()
				$mol_assert_equal( listing(), [ 'a.txt=1', 'b.txt=2' ] )

				const waiter = File.waiter_make()
				File.rm( 'a.txt' )
				await waiter

				// удалённый ушёл из списка, остальные читаются: buffer удалённого никто не спрашивает,
				// поэтому его ENOENT наружу не вылезает
				$mol_assert_equal( listing(), [ 'b.txt=2' ] )

			} )
		},

		'created dir subtree becomes visible at once'() {
			return $mol_file_test_mock.tmp( async ( File ) => {

				const dir = File.relative( '' )

				// пустой корень: sub сам ставит вотчер, иначе создание внутри никто не увидит
				$mol_assert_equal( dir.sub(), [] )

				const waiter = File.waiter_make()
				File.touch( 'b/c.txt', 'data' )
				await waiter

				const b = dir.resolve( 'b' )

				$mol_assert_equal( dir.sub().map( file => file.name() ), [ 'b' ] )
				$mol_assert_equal( b.type(), 'dir' )
				$mol_assert_equal( b.sub().map( file => file.name() ), [ 'c.txt' ] )
				$mol_assert_equal( b.resolve( 'c.txt' ).text(), 'data' )

			} )
		},

		'creation inside nested dir is visible'() {
			return $mol_file_test_mock.tmp( async ( File ) => {

				File.touch( 'b/c.txt', '1' )

				const b = File.relative( 'b' )
				$mol_assert_equal( b.sub().map( file => file.name() ), [ 'c.txt' ] )

				const waiter = File.waiter_make()
				File.touch( 'b/d.txt' )
				await waiter

				// событие про d.txt приходит только вотчеру самого b, родитель его не видит
				$mol_assert_equal( b.sub().map( file => file.name() ).sort(), [ 'c.txt', 'd.txt' ] )

			} )
		},

		'external overwrite resets buffer'() {
			return $mol_file_test_mock.tmp( async ( File ) => {

				File.touch( 'f.txt', '1' )

				const f = File.relative( 'f.txt' )
				$mol_assert_equal( f.text(), '1' )

				const version = f.version()

				const waiter = File.waiter_make()
				File.touch( 'f.txt', '22' )
				await waiter

				$mol_assert_equal( f.text(), '22' )
				$mol_assert_equal( f.version() === version, false )
				$mol_assert_equal( f.size(), 2 )

			} )
		},

		'child creation keeps the watcher'() {
			return $mol_file_test_mock.tmp( async ( File ) => {

				const dir = File.relative( '' )
				dir.sub()

				const watcher = dir.watcher()
				$mol_assert_equal( watcher === null, false )

				const waiter = File.waiter_make()
				File.touch( 'a.txt' )
				await waiter

				$mol_assert_equal( dir.sub().map( file => file.name() ), [ 'a.txt' ] )

				// вотчер пересоздаётся только когда тронут сам путь, иначе зря сбрасывается stat у детей
				$mol_assert_equal( dir.watcher() === watcher, true )

			} )
		},

		'created empty dir gets watcher at read'() {
			return $mol_file_test_mock.tmp( async ( File ) => {

				const dir = File.relative( '' )
				dir.sub() // вотчер на корне, иначе создание b никто не увидит

				const waiter = File.waiter_make()
				File.touch( 'b' )
				await waiter

				const b = File.relative( 'b' )
				$mol_assert_equal( b.type(), 'dir' )
				$mol_assert_equal( b.sub(), [] )

				// у пустой папки детей нет, вотчер ей ставит сам sub: без явного вызова watcher()
				// в кеше уже есть значение, undefined означал бы, что вотчер так и не поставили
				$mol_assert_equal( Boolean( $mol_wire_probe( () => b.watcher() ) ), true )

			} )
		},

		'removed dir loses watcher, restored dir gets new one'() {
			return $mol_file_test_mock.tmp( async ( File ) => {

				File.touch( 'a/b.txt' )

				const a = File.relative( 'a' )
				$mol_assert_equal( a.sub().map( file => file.name() ), [ 'b.txt' ] )

				const watcher = a.watcher()
				$mol_assert_equal( watcher === null, false )

				const waiter = File.waiter_make()
				File.rm( 'a' )
				await waiter

				$mol_assert_equal( a.exists(), false )

				// самоудаление приехало как rename 'a' от собственного вотчера
				$mol_assert_equal( a.watcher(), null )

				// второй flush не ждём: вотчер встаёт при чтении sub, а не по событию
				File.touch( 'a' )
				a.version( null )

				$mol_assert_equal( a.sub(), [] )
				$mol_assert_equal( a.watcher() === null, false )
				$mol_assert_equal( a.watcher() === watcher, false )

			} )
		},

	})
}
