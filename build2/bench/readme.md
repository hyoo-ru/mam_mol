# mol/build2 bench

Упрощённый замер сборщиков `mol/app/docs`.

## Запуск

```sh
node mol/build2/bench/bench.mjs
```

Скрипт:

1. Собирает сборщиков: `npm exec mam mol/build2/start mol/build`.
2. Запускает Playwright.
3. По очереди поднимает dev-сервер для `builder2`, `builder1` и `mam`.
4. Пишет логи серверов в `mol/build2/bench/report/logs/<builder>.log`.
5. В конце сохраняет результаты в `mol/build2/bench/report/results.json` и `results.md`.

## Применение правок без запуска

Если передать в командную строку имя кейса (позиционно или через `--case`),
бенч не запускается: скрипт только применяет соответствующую правку к исходникам
и завершается.

```bash
node mol/build2/bench/bench.mjs 'medium-$mol_string-whitespace'
node mol/build2/bench/bench.mjs 'best-$mol_string_demo-whitespace'
node mol/build2/bench/bench.mjs --case 'medium-$mol_string-whitespace'
node mol/build2/bench/bench.mjs --list
```

Имена регистронезависимы; `$mol_...` можно не экранировать (например,
`medium--whitespace` тоже подойдёт), также работает однозначный префикс.
Вернуть исходники можно через `git checkout --`.

Без аргументов запускается полный бенч всех кейсов.

## Сценарии

- `cold` — первый запуск сервера и сборка приложения.
- `warm-partial` — 3 файла (`worst`, `medium`, `best`) × 2 типа правок:
  - `whitespace` — пробел в середине файла;
  - `type` — намеренная ошибка типов.
- `warm-all` — правка 12 файлов за один раз.

Перед каждой правкой запоминается время. Далее лог сервера опрашивается на предмет
сообщения `Built` с `path = mol/app/docs/-/web.audit.js` и берётся его поле `time`.
`total_ms` = `time` минус время начала правки. Для `builder1`/`builder2`
`check_ms` берётся из `overall_duration` последнего `Done` от `diag_task()` до
этого `Built` (у `mam` — `—`).

После замера изменённые файлы возвращаются через `git checkout --`.

## Память

Один замер RSS на билдер в самом конце его тестов: суммарный RSS процесса
сервера и всех его потомков (включая отдельный процесс `tsc` для
`builder1`/`builder2`). В `results.json` пишутся `memory_mb` и `tsc_mb`, а в `results.md` в конце выводится таблица с их суммой (`total_mb`).
