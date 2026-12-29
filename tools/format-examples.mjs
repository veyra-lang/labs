import { readFileSync as read, writeFileSync as write, readdirSync as ls } from 'node:fs'
import { sources as arcadeSources } from '../web/arcade/compile.mjs'
import { compilerSource, units } from '../compiler/source.mjs'
import { worldLayout } from '../tests/reference/world-layout.mjs'
import { assemble } from '../packages/engine/physics/layout.mjs'
import { displaySource } from './style.mjs'
import { verifyPlaytestSources } from './lib/format-playtests.mjs'
import { compile, format } from '../src/index.mjs'
import assert from 'node:assert/strict'
const changes = new Map()
const files = [
  'gallery',
  'game',
  'web',
  'brand',
  'examples',
  'src/starter',
  'src/standard',
  'compiler/engine',
  'packages',
  'bench',
  'tools/arena-map',
].flatMap(dir =>
  ls(dir, { recursive: true })
    .filter(
      p => p.endsWith('.vey') && !/(?:^|\/)(?:generated|prebuilt|node_modules|dist|gen)\//.test(p),
    )
    .map(p => dir + '/' + p),
)
const module = source => Buffer.from(compile(source, { metadata: false }).bytes)
let longest = 0,
  large = 0
// The compiler sources are copied byte-for-byte from veyra-lang/veyra.
// Apply the standard formatter there. Width-based reflow belongs to examples.
const layout = (text, file) =>
  file.startsWith('compiler/engine/') ? format(text, { file }) : displaySource(text, file)
const recordings = verifyPlaytestSources(files, read, layout)
for (const file of files) {
  const before = read(file, 'utf8'),
    after = layout(before, file)
  const lengths = after.split('\n').map(l => l.length)
  longest = Math.max(longest, ...lengths)
  large += lengths.filter(n => n > 88).length
  assert.ok(format(after) === after && layout(after, file) === after, 'Unstable listing ' + file)
  // Recorded units have already passed the assembly, byte and replay checks.
  if (before === after || recordings.has(file)) continue
  if (
    ![
      'game/',
      'web/arcade/',
      'tools/arena-map/',
      'packages/engine/kernels/',
      'packages/engine/play/arena.vey',
      'packages/engine/paint/optics.vey',
      'packages/engine/paint/rules.vey',
      'compiler/engine/',
      'src/standard/',
      'gallery/bridge/puzzle.vey',
    ].some(prefix => file.startsWith(prefix))
  )
    assert.ok(module(before).equals(module(after)), 'Executable changed in ' + file)
  changes.set(file, after)
}
{
  const files = ['packages/engine/kernels/stage.vey', 'packages/engine/kernels/rules.vey']
  const stubs =
    'fn followPath(i: int, frame: int) {} fn buildLevel() {} fn visualEvent(event: int, object: int) {}'
  const code = pretty =>
    files
      .map(f => (pretty && changes.has(f) ? changes.get(f) : read(f, 'utf8')))
      .concat(stubs)
      .join('\n')
  assert.ok(module(code(false)).equals(module(code(true))), 'Game engine changed')
}
const sample = (file, pretty) =>
  pretty && changes.has(file) ? changes.get(file) : read(file, 'utf8')
function verifyAssembly(why, assemble) {
  assert.ok(module(assemble(false)).equals(module(assemble(true))), why)
}

{
  const optics = 'packages/engine/paint/optics.vey'
  const mirror = 'packages/engine/paint/rules.vey'
  if (changes.has(optics) || changes.has(mirror)) {
    const { glassProject } = await import('../packages/engine/paint/glass.mjs')
    const { gameSources } = await import('../packages/engine/play/index.mjs')
    const glass = glassProject()
    verifyAssembly('Glass behaviour changed after formatting', pretty =>
      gameSources({
        ...glass,
        source: sample(mirror, pretty),
        modules: glass.modules.map(m =>
          m.name === 'optics.vey' ? { ...m, source: sample(optics, pretty) } : m,
        ),
      }),
    )
  }
  const path = 'packages/engine/play/arena.vey'
  if (changes.has(path)) {
    const { arenaProject, gameSources } = await import('../packages/engine/play/index.mjs')
    const project = arenaProject()
    verifyAssembly('Game behaviour changed after formatting the arena', pretty =>
      gameSources({ ...project, source: sample(path, pretty) }),
    )
  }
}
if ([...changes.keys()].some(path => path.startsWith('compiler/engine/'))) {
  const paths = units.map(key => 'compiler/engine/' + key + '.vey')
  const original = compilerSource(),
    files = paths.map(f => sample(f, false)).join('\n')
  assert.ok(original.startsWith(files), 'Unknown compiler assembly order')
  verifyAssembly(
    'Compiler image changed',
    pretty => paths.map(f => sample(f, pretty)).join('\n') + original.slice(files.length),
  )
}
for (const name of ['world', 'volume', 'decimal']) {
  const file = 'src/standard/' + name + '.vey'
  if (!changes.has(file)) continue
  verifyAssembly('Standard template changed: ' + name, pretty => {
    const code = sample(file, pretty)
    if (name !== 'decimal')
      return worldLayout(
        { name: 'Sample', width: 16, height: 12, depth: 4, side: 4, palette: ['air', 'rock'] },
        code,
      )
    return (
      'const B_count=1 const B_largest=6 const B_size=14 fn B_origin(i:int)->int=0 fn B_max(i:int)->int=24\n' +
      code
    )
  })
}
if (
  changes.has('gallery/bridge/puzzle.vey') ||
  changes.has('packages/engine/physics/physics.vey')
) {
  verifyAssembly('Physics or game changed', pretty =>
    assemble(
      sample('packages/engine/physics/physics.vey', pretty),
      sample('gallery/bridge/puzzle.vey', pretty),
      { particles: 32, joints: 64, contacts: 48 },
    ),
  )
}
for (const names of [
  ['profile', 'flight', 'bridge', 'bot'],
  ['flight', 'bot', 'demonstrations', 'policy'],
  ['swarm'],
]) {
  const code = pretty =>
    (names.length === 1 ? 'const MOTES=65536\n' : '') +
    names
      .map(id => {
        const f = 'game/' + id + '.vey'
        return pretty && changes.has(f) ? changes.get(f) : read(f, 'utf8')
      })
      .join('\n')
  assert.ok(module(code(false)).equals(module(code(true))), 'Game logic changed')
}
for (const [label, paths] of [
  ['Fizz Riot', arcadeSources.map(n => 'web/arcade/' + n + '.vey')],
  ['Arena builder', ['layout', 'dusk', 'dusk-light'].map(n => 'tools/arena-map/' + n + '.vey')],
  ['BSP lighting', ['web/goldsrc/hull.vey', 'tools/arena-map/sun.vey']],
])
  verifyAssembly(label + ' changed', pretty => paths.map(p => sample(p, pretty)).join('\n'))
if (process.argv.includes('--write')) {
  for (const [file, s] of changes) write(file, s)
} else if (changes.size)
  throw Error('Run node tools/format-examples.mjs --write for ' + [...changes.keys()].join(', '))
console.log(
  files.length,
  'Veyra files,',
  changes.size,
  'changed, longest line',
  longest,
  large,
  'longer than 88',
)
