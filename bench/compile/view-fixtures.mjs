// Byte and diagnostic checks shared by the cross-built standalone drivers.
// Compare the stripped module to a source that never included a chart.
import assert from 'node:assert/strict'
import { compile, instantiate } from '../../src/index.mjs'

const plain = `const W = 3
field P[6] { x: real, y: real }
buffer h: int[6]
net N[2] { 3 tanh 1 sigmoid }
pub fn main() -> int { h[2] = 42 return h[2] }
`
const charts = String.raw`view "  Высота \u2605 \ud83c\udfc1  " = heatmap(h, W, h.len / W)
view "Path" = path(P.x, P.y)
view "Cloud" = scatter(P.y, P.x)
view "Trace" = plot(h)
view "Weights after training • iteration 1 • before normalization and export" = bars(N.weights)
`
const invalid = [
  'view bad = plot(h)',
  'view "Height" = graph(h)',
  Array.from({ length: 33 }, (_, i) => 'view "Line ' + i + '" = plot(h)').join('\n'),
  'view "Bad\\u202eorder" = plot(h)',
  'view "Height" = plot(h) view " Height " = bars(h)',
  'view "Private" = bars(N_weights)',
  'buffer a:int[5] view "Pair" = path(a, h)',
  'view "Shape" = heatmap(h, 2147483647, 2147483642)',
]
export const viewFaults = invalid.map((_, i) => 'V' + (2401 + i))
export function viewFixtures(engine, put) {
  const source = charts + plain
  const rich = engine.compile(source, { metadata: true }).bytes
  const stripped = engine.compile(plain).bytes
  const parsed = instantiate(rich)
  assert.deepEqual(parsed.manifest.views, compile(source).manifest.views)
  assert.equal(parsed.call('main'), 42)
  assert.equal(parsed.manifest.views[0].title, 'Высота ★ 🏁')
  assert.deepEqual(engine.compile(source).bytes, stripped)
  put('views.vey', source)
  put('charts.wasm', rich)
  put('plain.wasm', stripped)
  for (const [i, body] of invalid.entries()) {
    const src = plain + body + '\n'
    const code = viewFaults[i]
    assert.throws(() => compile(src), { code })
    assert.throws(() => engine.compile(src), { code })
    put(code + '.vey', src)
  }
}

// A Linux test guest only needs sh, cmp and grep alongside its executable.
// Arguments can include a CPU emulator before the compiler path.
export function linuxViewRunner() {
  return [
    '#!/bin/sh',
    'set -eu',
    'if [ "$#" = 0 ]; then echo "Supply the path to the standalone compiler."; exit 2; fi',
    'work=$(mktemp -d)',
    'trap \'rm -rf "$work"\' EXIT',
    '"$@" build views.vey --strip -o "$work/code.wasm"',
    'cmp "$work/code.wasm" plain.wasm',
    '"$@" build views.vey --metadata -o "$work/code.wasm"',
    'cmp "$work/code.wasm" charts.wasm',
    'for code in ' + viewFaults.join(' ') + '; do',
    '  status=0',
    '  "$@" build "$code.vey" --metadata -o "$work/code.wasm" 2>"$work/err" || status=$?',
    '  test "$status" = 1',
    '  grep -F -q "$code" "$work/err" || { cat "$work/err"; exit 1; }',
    '  cmp "$work/code.wasm" charts.wasm',
    'done',
    'echo "' + (viewFaults.length + 2) + ' standalone view checks passed"',
    '',
  ].join('\n')
}
