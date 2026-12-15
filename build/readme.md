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

## meta.tree

A `<name>.meta.tree` file next to the module being built adds extra steps to its build:

- `pack mol git \https://github.com/hyoo-ru/mam_mol.git` — the repo the module `mol` is cloned from, when the
directory is missing.
- `deploy \/mol/logo/logo.svg` — copies a file into the bundle, the path is relative to the repository root.
A directory is copied recursively.
- `include \/mol/offline/install` — adds a module to the beginning of the bundle as a dependency, even when no code
references it explicitly.
- `require \/mol/offline/install` — the same as `include`, but at the end of the bundle.

The dev server rebuilds the module when its sources or `meta.tree` change.

## Environment

`MAM_PULL_DISABLED=1` speeds the build up: it disables auto update of modules during the build.
Without it the builder pulls every module it touches from its repo before the build.
An update error is printed to the console and ignored, as long as the modules were downloaded before.

`MAM_BUILD_SERVER_PORT` overrides the dev server port, 9080 by default.
