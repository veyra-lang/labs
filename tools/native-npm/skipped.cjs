#!/usr/bin/env node
// Shipped by the platform selector only. A successful preinstall replaces it.
const { version, optionalDependencies } = require('./package.json')
const id = process.platform + '-' + process.arch
const name = '@veyra-lang/cli-' + id
if (optionalDependencies[name]) {
  console.error('The Veyra setup script did not run. Install the native package directly.')
  console.error('npm uninstall -g @veyra-lang/cli')
  console.error('npm install -g --ignore-scripts ' + name + '@' + version)
} else {
  console.error('No prebuilt Veyra compiler for ' + id)
}
process.exitCode = 1
