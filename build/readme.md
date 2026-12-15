# $mol_build

Builds MAM modules into bundles in the `-/` directory of the module, and runs the tests of the built module.

## Running

- `npm exec mam` — runs the dev server.
- `npm exec mam <mam-relative-path> [<mam-relative-path2> ...]` — builds the modules, runs the common and node tests
  via `-/node.test.js`, and exits. A failed test makes the exit code non-zero.
- `http://localhost:9080/<mam-relative-path>` in a browser — app development and tests: `test.html` is built from
  `index.html`, and `/-/test.html` runs the common and web tests via `-/web.test.js` even without `index.html`.
  It will not necessarily be a UI, but at least the tests will run.

The dev server serves the repository root, so a module URL is the path of that module:
`http://localhost:9080/mol/app/docs/` is the module `mol/app/docs`, that is `$mol_app_docs`.
Without `index.html` the dev server shows the contents of the directory.

To run the builder being developed, build it with npm and then run the bundle directly:

```sh
npm exec mam mol/build
node mol/build/-/node.js path/to/module
```

## Environment

`MAM_PULL_DISABLED=1` speeds the build up: it disables auto update of modules during the build.
Without it the builder pulls every module it touches from its repo before the build.
An update error is printed to the console and ignored, as long as the modules were downloaded before.

`MAM_BUILD_SERVER_PORT` overrides the dev server port, 9080 by default.
