// Produce one directory that can run on a Linux host with just a POSIX shell,
// cmp and the target CPU. No VM manager, download or execution is implicit.
import './lib/studio-source.mjs'
import assert from 'node:assert/strict'
import { execFileSync as exec } from 'node:child_process'
import {
  readFileSync as read,
  writeFileSync as write,
  mkdirSync,
  mkdtempSync,
  copyFileSync as copy,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { compileC } from '../src/native.mjs'
import { atlas } from '../bench/compile/cases.mjs'
import { compilerSource } from '../compiler/source.mjs'
import { createCompiler } from '../compiler/browser.mjs'
import { Game } from '../packages/engine/play/index.mjs'
import { templates } from '../web/studio/games/project.mjs'

const { generateBoard } = await import('../packages/studio/desktop/bridge.mjs')
const args = process.argv.slice(2)
const [arch, zig = 'zig'] = args
if (args.length > 2 || !['aarch64', 'x86_64'].includes(arch) || zig.startsWith('-'))
  throw Error('Use node tools/linux-tests.mjs aarch64|x86_64 [path-to-zig]')
const root = fileURLToPath(new URL('../', import.meta.url))
const tmp = resolve(root, '.tmp')
mkdirSync(tmp, { recursive: true })
const work = mkdtempSync(join(tmp, 'platform-'))
const dest = join(work, 'checks')
mkdirSync(dest)
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const files = {}
const target = arch + '-linux-musl'
const program = (name, data, mode = 0o644) => {
  write(join(dest, name), data, { mode })
  files[name] = sha(data)
}
const source = (name, body) => {
  const path = join(work, name)
  write(path, body)
  return path
}
function build(name, ...units) {
  const out = join(dest, name)
  exec(
    zig,
    [
      'cc',
      '-target',
      target,
      '-static',
      '-s',
      '-O3',
      '-std=c11',
      '-ffp-contract=off',
      '-fno-math-errno',
      '-I',
      work,
      ...units,
      '-lm',
      '-o',
      out,
    ],
    { stdio: 'inherit', timeout: 240000 },
  )
  files[name] = sha(read(out))
  console.log(name, files[name].slice(0, 12))
}
console.log('Folder', dest)
const tools = {
  zig: exec(zig, ['version'], { encoding: 'utf8' }).trim(),
  node: process.version,
  target,
}
console.log(tools)
const wasm = read(join(root, 'compiler/veyrac.wasm'))
const compiler = createCompiler(wasm)
const script = compilerSource()
assert.deepEqual(Buffer.from(compiler.compile(script).bytes), wasm)
program('veyrac.wasm', wasm)
program('veyrac.vey', script)
const kernel = source('compiler.c', compiler.emitC(script, { module: true }))
build('veyrac', join(root, 'compiler/driver.c'), kernel)

const suite = read(join(root, 'bench/atlas/generated/suite.vey'), 'utf8')
program('suite.vey', suite)
program('suite.wasm', compiler.compile(suite).bytes)
const lib = compileC(suite, { library: true })
source('suite.h', lib.header)
const cases = atlas.kinds.map((kind, i) => {
  const ty = kind === 'double' ? 'double' : 'int32_t'
  return (
    '        case ' +
    i +
    ': { ' +
    ty +
    ' r = 0; if (vy_call_task' +
    i +
    '(vm, &r)) return NAN; return r; }'
  )
})
assert.equal(cases.length, 120)
assert.equal(atlas.fixtures.length, 4)
function bytes(numbers) {
  const out = []
  for (let i = 0; i < numbers.length; i += 40)
    out.push('        ' + numbers.slice(i, i + 40).join(', '))
  return '{\n' + out.join(',\n') + '\n    }'
}
const host = `#include "suite.h"
#include <math.h>
#include <stdio.h>
#include <stdint.h>
static const unsigned char inputs[4][8192] = {
    ${atlas.fixtures.map(f => bytes([...f.a, ...f.b])).join(',\n    ')}
};
static const double expected[4][120] = {
    ${atlas.fixtures.map(f => bytes(f.results)).join(',\n    ')}
};
static const int floating[120] = {${atlas.kinds.map(n => Number(n === 'double')).join(', ')}};

static double call(vy_state *vm, int id) {
    switch (id) {
${cases.join('\n')}
        default: return NAN;
    }
}

int main(void) {
    vy_state *vm = vy_new();
    if (!vm) return 1;
    int32_t *a = vy_buffer(vm, "a", NULL), *b = vy_buffer(vm, "b", NULL);
    double *x = vy_buffer(vm, "x", NULL), *y = vy_buffer(vm, "y", NULL);
    int issues = 0;
    for (int seed = 0; seed < 4; ++seed) {
        for (int i = 0; i < 4096; ++i) {
            a[i] = inputs[seed][i];
            b[i] = inputs[seed][4096+i];
            x[i] = a[i] / 256.0;
            y[i] = b[i] / 256.0;
        }
        for (int id = 0; id < 120; ++id) {
            double actual = call(vm, id), want = expected[seed][id];
            double tolerance = floating[id] ? 1e-8 * fmax(1.0, fabs(want)) : 0;
            if (!isfinite(actual) || fabs(actual - want) > tolerance) {
                ++issues;
                printf("Fixture %d, task %d, expected %.17g, observed %.17g\\n", seed, id, want, actual);
            }
        }
    }
    vy_free(vm);
    printf("Atlas %d/480\\n", 480-issues);
    return issues != 0;
}
`
build('atlas', source('suite.c', lib.code), source('oracle.c', host))
for (const example of ['grow', 'arch', 'factorial']) {
  const src = read(join(root, 'examples', example + '.vey'), 'utf8')
  const oracle = compileC(src, example === 'factorial' ? { show: 'product' } : {})
  build(example, source(example + '.c', oracle.code))
}
copy(join(root, 'packages/studio/desktop/board.h'), join(work, 'board.h'))
copy(join(root, 'packages/studio/desktop/replay.c'), join(work, 'replay.c'))
const boards = ['sparks', ...Array.from({ length: 9 }, (_, i) => 'prism' + (i + 1)), 'tidepost']
const ticks = {}
for (const id of boards) {
  const game = new Game(templates[id].create())
  for (const word of templates[id].run()) if (!game.step(word)) break
  assert(game.state.won)
  ticks[id] = game.tick
  const files = generateBoard(game.replay())
  game.dispose()
  for (const [name, data] of Object.entries(files)) source(name, data)
  build(id, join(work, 'game.c'), join(work, 'board.c'), join(work, 'replay.c'))
}
let factorial = 1n
for (let n = 2n; n <= 1000n; n++) factorial *= n
const checksum = sha(String(factorial))
program(
  'run.sh',
  `#!/bin/sh
set -eu
cd "$(dirname "$0")"
out=$(mktemp -d)
trap 'rm -f "$out/compiler.wasm" "$out/suite.wasm" && rmdir "$out"' EXIT
runner=""
if [ "$#" -gt 0 ]; then runner=$1; fi
run_target() {
    if [ -n "$runner" ]; then "$runner" "$@"; else "$@"; fi
}
run_target ./veyrac check veyrac.vey
run_target ./veyrac build veyrac.vey -o "$out/compiler.wasm"
cmp "$out/compiler.wasm" veyrac.wasm
run_target ./veyrac build suite.vey -o "$out/suite.wasm"
cmp "$out/suite.wasm" suite.wasm
echo 'Both Wasm modules match'
run_target ./atlas
test "$(run_target ./grow 100000)" = '99999'
test "$(run_target ./arch)" = '7328'
test "$(run_target ./factorial 1000)" = '${factorial}'
echo 'Dynamic list, terrain and all digits of 1000! match'
for board in ${boards.join(' ')}; do
    echo "$board"
    run_target "./$board"
done
echo '11 recordings match'
`,
  0o755,
)
const info = { tools, ticks, atlas: 480, digits: String(factorial).length, checksum, files }
write(join(work, 'inventory.json'), JSON.stringify(info, null, 2) + '\n')
console.log('Run sh run.sh inside the checks folder on a matching Linux host.')
