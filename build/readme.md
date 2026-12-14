# $mol_build

Builds MAM modules into bundles in the `-/` directory of the module, and runs the tests of the built module.

## Environment

`MAM_PULL_DISABLED=1` speeds the build up: it disables auto update of modules during the build.

Without it the builder pulls every module it touches from its repo before the build.
An update error is printed to the console and ignored, as long as the modules were downloaded before.
