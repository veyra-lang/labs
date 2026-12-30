#!/usr/bin/env node
// Compile the rover simulation: node web/rover-pack/sim/build.mjs [--veyra=<compiler>]
// The result, files/rover.wasm, is part of the repository, so the site needs no compiler.
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const flag = name => process.argv.find(a => a.startsWith('--' + name + '='))?.slice(name.length + 3)
const veyra = flag('veyra') ?? process.env.VEYRA ?? 'veyra'
export const UNITS = ['base', 'road', 'touch', 'wheels', 'drive', 'loose', 'pilot', 'step']
const files = UNITS.map(n => path.join(here, n + '.vey'))
const last = files.pop()
const out = path.resolve(flag('out') ?? path.join(here, '../files/rover.wasm'))
execFileSync(
  veyra,
  [
    'build',
    last,
    ...files.flatMap(f => ['--with', f]),
    '--metadata',
    ...process.argv.filter(a => a === '--scalar'),
    '-o',
    out,
  ],
  { stdio: 'inherit' },
)
console.log('built', out)
