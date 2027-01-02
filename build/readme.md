# $mol_build

Builds MAM modules and runs their tests. Runs dev server.

## Sources

Example, in `foo/bar`: main module in `bar.ts`, `bar.node.ts` extends for nodejs, `bar.web.ts` extends it for the browser.

## Running

- `npm exec mam` — runs the dev server.
- `npm exec mam <mam-relative-path> [<mam-relative-path2> ...]` — builds the modules into `<path>/-/`,
  runs the common and node tests via `-/node.test.js`, and exits. A failed test makes the exit code non-zero.

`http://localhost:9080/<mam-relative-path>` in a browser is app development.
It serves the repository root, so the URL is the path of the module: `http://localhost:9080/mol/app/docs/` is
the module `mol/app/docs`, that is `$mol_app_docs`. Without `index.html` it shows the contents of the directory.

Appending `/-/test.html` to a module URL runs the common and web tests via `-/web.test.js`, even when the module has
no `index.html`. `-/test.html` is built from the module `index.html` when it exists — the page plus the tests.
Otherwise it is generated: a module with a `view.tree` mounts its UI, a module without one gives a blank page
which only runs the tests, with their output in the console.

## Develop

To run the builder being developed, build it with npm and then run the bundle directly:

```sh
npm exec mam mol/build
node mol/build/-/node.js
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

`MAM_PULL_DISABLED=1` disables pulling module repos before the build, so the sources already in the workspace are used. Set it when offline, on a slow network, or when the module repos are unavailable.

`MAM_BUILD_SERVER_PORT` overrides the dev server port, 9080 by default.

`MOL_BUILD_CHECKER_MAX_MEM` memory limit in MB for ts worker, 2560 by default
