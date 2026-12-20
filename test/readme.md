# $mol_test

Defines and runs tests. For assertions you can use [$mol_assert](https://github.com/eigenmethod/mol/tree/master/assert).
See stack trace in console or enable "Pause on exceptions" to stop debugger on failed test.

## Example

```typescript
$mol_test({
    '2**3 = 8'() {
        $mol_assert_equal( 2**3 , 8 )
    } ,
    'async support' : 'async()=>{}' ,
})
```

## Running tests

Tests are files with a `*.test.*` tag. They live next to the code, or, when there are many test files, in a separate
`test/` directory — a module of its own, so that the tests are not mixed with the modules that contain the code.
To bundle and run such a test module together with the code, put a `<name>.meta.tree` next to the main module
with an `include` of the relative path to the test directory:

```
include \mol/file/test
```

See `mol/file/file.meta.tree` and `mol/view/tree2/to/js/js.meta.tree`.

Tests are bundled and run by MAM. Run from the root of the mam repository:

```sh
npm exec mam path/to/module
```

A successful run ends with `All tests passed`.

Tests follow the same file name tag scheme as the module sources (see `mol/build/readme.md`):

- `foo.test.ts` — runs in every environment
- `foo.node.test.ts` — nodejs only
- `foo.web.test.ts` — browser only

## Timing

`$mol_test()` schedules a run in 1000 ms (`$mol_test_schedule` debounces), then runs tests one by one, in definition order.

A test that returns a promise is failed with `Test timeout: <name>` after **1000 ms** — that is the whole budget of the test,
including any `await` of timers, debounces and IO. Synchronous tests have no timeout.

The name comes from the function name, so prefer the method form over the property form:

```typescript
'my test'() { … }     // test.name === 'my test'
'my test' : ()=> { … } // test.name === ''
```

`$mol_test` keeps only `test.name`, and that is what the timeout message shows.

## Assertions

- `$mol_assert_equal( a, b )` — values must be equal.
- `$mol_assert_fail( handler, right )` — `handler` must throw. `right` is either the exact message string (preferred),
  the error class (`Error`), or `Promise`.
- `$mol_assert_ok` and `$mol_assert_not` are deprecated, use `$mol_assert_equal` instead.
