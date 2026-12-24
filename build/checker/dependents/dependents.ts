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
	 * Конструктор принимает roots; read — обычный пропс экземпляра.
	 * checked ведётся через is_checked(path): true, если путь уже проверен, иначе добавляет его.
	 *
	 * @example
	 * // Вход:
	 * // exports = new Set([ '$mol_a', 'foo' ])
	 * // roots = new Set([ '/app/a.ts', '/app/b.ts', '/app/c.ts', '/app/d.ts' ])
	 * // deps = new $mol_build_checker_dependents( roots )
	 * // deps.read = path => fs.readFileSync( path, 'utf8' )
	 * // deps.is_checked( '/app/a.ts' ) // false — путь отмечен проверенным
	 * // deps.find( exports )
	 * //
	 * // Файлы:
	 * // /app/a.ts: $mol_a.extend( $mol_b )
	 * // /app/b.ts: $mol_a += 1
	 * // /app/c.ts: import { foo } from 'pkg'
	 * // /app/d.ts: $mol_abc += 1
	 * //
	 * // Выход:
	 * // [ '/app/b.ts', '/app/c.ts' ]
	 *
	 * Файлы из checked пропускаются, отсутствующие на диске — тоже.
	 */
	export class $mol_build_checker_dependents extends $mol_object {

		constructor(protected roots: ReadonlySet<string>) {
			super()
		}

		protected checked = new Set<string>()

		is_checked(path: string) {
			if (this.checked.has(path)) return true
			this.checked.add(path)
			return false
		}

		read(path: string): string | undefined {
			return undefined
		}

		find(exports: ReadonlySet<string>) {
			const found = [] as string[]
			if (! exports.size) return found

			// Одна регулярка через '|' с границами идентификатора:
			// [ '$mol_a', 'foo' ] -> /(?:^|[^\w$])(?:\$mol_a|foo)(?![\w$])/
			// [ 'foo.bar' ] -> /(?:^|[^\w$])(?:foo\.bar)(?![\w$])/
			const pattern = new RegExp(
				`(?:^|[^\\w$])(?:${ [ ... exports ].map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') })(?![\\w$])`
			)

			for (const path of this.roots) {
				if (this.checked.has(path)) continue

				const text = this.read(path)
				if (! text) continue

				if (! pattern.test(text)) continue
				found.push(path)
			}

			return found
		}

	}

}
