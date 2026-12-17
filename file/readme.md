# $mol_file

Reactive facade over a file system. A path is an object: read it (`exists`, `type`, `size`, `modified`, `text`, `buffer`),
list it (`sub`), resolve relative paths (`resolve`) or write it (`text( next )`, `buffer( next )`, `clone( to )`).
Everything is `$mol_mem`, so a read is invalidated when the file changes — either by this process or by an external one.

On node the backend is `fs` (`file.node.ts`) and directories are watched with `fs.watch`.
On web the backend is WebDAV (`file.web.ts`) and the version is constant, so external changes are never noticed.

## Layout

- `base/base.ts` — the reactive core: `stat`, `version`, `buffer`, `sub`, `watcher`, `flush` of the watcher events.
- `file.node.ts` — `fs` backend: one `fs.watch` per directory, versions from `stat`.
- `webdav/` — WebDAV backend, `node/`, `demo/`, `progress/`, `transaction/` — helpers.

## Testing

Run from the root of the mam repository:

```sh
npm exec mam mol/file/test
```

`test/mock.node.test.ts` provides `$mol_file_test_mock` — a `$mol_file_node` that resolves the `flush()` waiters, plus helpers:

- `File.touch( subpath, data )` — create `subpath` on disk. A name ending with `.txt` becomes a file with `data`,
  anything else becomes a directory, parents are created on the way.
- `File.rm( subpath )` — remove a file or a directory recursively.
- `File.waiter_make()` — a promise resolved by the next `flush()`, that is by the next batch of watcher events.
- `File.tmp( async File => { … } )` — run a test inside a fresh `mkdtemp` directory, removed afterwards.

Tests change the disk only through `touch` and `rm`.

Two test files, on purpose:

- `test/watch.node.test.ts` — scenarios that wait for a watcher event: `const waiter = File.waiter_make()`, a change, `await waiter`.
  The watch debounce is 500 ms while `$mol_test` fails an async test after 1000 ms, so **one await per test**:
  when a second change has to be seen, reset it by hand — `file.version( null )`.
  And the watcher must be armed before waiting: an empty directory has no children, so only `sub()` arms it.
  Read `dir.sub()` first, otherwise `waiter_make()` never resolves.
- `test/nowatch.node.test.ts` — no watcher awaited at all: only reactive links inside the process, that is what
  `mol_file` knows about the changes it made itself (`exists`, `text`, `clone`, `sub`).

## Behaviour worth knowing

- `buffer()` and `text()` of a file that was read and then removed **throw** `ENOENT`: a held buffer must report that
  the data is gone instead of silently returning emptiness. Trees read listings through `sub()`, and `sub()` filters
  entries by `exists()`, so a removed file simply disappears from the listing.
- `sub()` of an empty directory arms the watcher of that directory itself: `stat()` only arms the parent of the file
  being read, so a directory with no children would never be watched otherwise.
- Creating a child does not recreate the watcher (`watcher() === watcher`). It is recreated only when the path itself is
  touched — its own name arrives in the event — otherwise `stat` of all children would be reset for nothing.
