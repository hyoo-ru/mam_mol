namespace $ {

	/**
	 * Ищет файлы, которые могут использовать указанные экспорты.
	 *
	 * Экспорты могут быть любыми: как '$mol_*' из MAM, так и имена из нодовых/ESM-зависимостей
	 * (например, 'foo' из 'import { foo } from "pkg"').
	 *
	 * Зависимость — вхождение имени как отдельного идентификатора.
	 * Контекст не важен: код, комментарий или строка — всё считается.
	 * Например, '$mol_a' матчится в '$mol_a.extend(...)', '// $mol_a', '"$mol_a"',
	 * но не в '$mol_abc' или 'x$mol_a'.
	 *
	 * Импорты не разбираются: это поиск по тексту, а не по графу импортов.
	 * Поэтому возможны лишние срабатывания (комментарии, строки, чужие идентификаторы).
	 * 'import { foo } from "pkg"' и 'import { foo as bar } from "pkg"' матчатся по 'foo',
	 * а 'import bar from "pkg"' без упоминания 'foo' — нет.
	 *
	 * Конструктор принимает roots и changed — начальную очередь;
	 * read — обычный пропс экземпляра, возвращает текст файла или undefined.
	 * checked хранит пути, уже поставленные в очередь; add пропускает их и не добавляет повторно.
	 * pick_path() достаёт следующий путь из очереди или undefined, если очередь пуста.
	 *
	 * @example
	 * // Вход:
	 * // exports = new Set([ '$mol_a', 'foo' ])
	 * // roots = new Set([ '/app/a.ts', '/app/b.ts', '/app/c.ts', '/app/d.ts' ])
	 * // deps = new $mol_build_checker_dependents( roots, [ '/app/a.ts' ] )
	 * // deps.read = path => fs.readFileSync( path, 'utf8' )
	 * // deps.add( exports )
	 * // deps.pick_path() // '/app/a.ts'
	 * // deps.pick_path() // '/app/b.ts'
	 * // deps.pick_path() // '/app/c.ts'
	 * // deps.pick_path() // undefined
	 *
	 * // Файлы:
	 * // /app/a.ts: $mol_a.extend( $mol_b )
	 * // /app/b.ts: $mol_a += 1
	 * // /app/c.ts: import { foo } from 'pkg'
	 * // /app/d.ts: $mol_abc += 1
	 *
	 * Файлы из checked пропускаются, отсутствующие на диске — тоже.
	 */
	export class $mol_build_checker_dependents extends $mol_object {

		constructor(
			protected roots: ReadonlySet<string>,
			protected changed: readonly string[],
		) {
			super()
		}

		protected changed_index = 0
		protected queue = undefined as undefined | string[]
		protected checked = undefined as undefined | Set<string>

		pick_path() {
			if (this.changed_index < this.changed.length) return this.changed[this.changed_index++]
			return this.queue?.shift()
		}

		read(path: string): string | undefined {
			return undefined
		}

		add(exports: ReadonlySet<string>) {
			if (! exports.size) return

			const checked = this.checked ??= new Set(this.changed)

			// Одна регулярка через '|' с границами идентификатора:
			// [ '$mol_a', 'foo' ] -> /(?:^|[^\w$])(?:\$mol_a|foo)(?![\w$])/
			// [ 'foo.bar' ] -> /(?:^|[^\w$])(?:foo\.bar)(?![\w$])/
			const pattern = new RegExp(
				`(?:^|[^\\w$])(?:${ [ ... exports ].map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') })(?![\\w$])`
			)

			for (const path of this.roots) {
				if (checked.has(path)) continue

				const text = this.read(path)
				if (! text) continue
				if (! pattern.test(text)) continue

				checked.add(path)
				;(this.queue ??= []).push(path)
			}
		}

	}

}
