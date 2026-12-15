# $mol_build

Builds MAM modules into bundles in the `-/` directory of the module, and runs the tests of the built module.

## Running

From the root of the mam repository:

```sh
npm exec mam path/to/module
```

Given module paths `npm exec mam` builds them, given no arguments it starts the dev server.

To run the builder being developed, build it with npm and then run the bundle directly:

```sh
npm exec mam mol/build
node mol/build/-/node.js path/to/module
```

## Environment

`MAM_PULL_DISABLED=1` speeds the build up: it disables auto update of modules during the build.

Without it the builder pulls every module it touches from its repo before the build.
An update error is printed to the console and ignored, as long as the modules were downloaded before.
