import { inflateSync } from 'node:zlib'
import { readFileSync as read, chmodSync } from 'node:fs'
import { join } from 'node:path'
import { decodeAsset } from '@veyra-lang/engine/assets'
import { generateBoard } from '../desktop/bridge.mjs'
import { generateStage } from '../desktop/stage.mjs'
import { bakeScene } from '@veyra-lang/engine/mesh'
import { buildDesktop } from '../desktop/index.mjs'
import { sealMacBundle } from '../desktop/macos.mjs'
import { license, ownFile, put, run } from './common.mjs'

const sourceFiles = ['game.c', 'game.h', 'board.c']
import { platformMap } from './catalog.mjs'
const value = n => {
  if (!Number.isFinite(n)) throw Error('Non-finite visual property.')
  return String(n)
}
const rgb = color => {
  if (!/^#[\da-f]{6}$/i.test(color)) throw Error('Invalid color.')
  return '0x' + color.slice(1) + 'u'
}
const quoted = text =>
  '"' +
  Array.from(
    Buffer.from(String(text ?? '').split('|')[0]),
    b => '\\' + b.toString(8).padStart(3, '0'),
  ).join('') +
  '"'
const rows = (type, name, items) =>
  'static const ' +
  type +
  ' ' +
  name +
  '[] = {\n' +
  (items.length ? items.join(',\n') : '{0}') +
  '\n};\n'
const row = (...values) => '{' + values.join(',') + '}'
const kinds = ['disc', 'ring', 'rect', 'line', 'polygon', 'path', 'kite', 'text', 'sprite']
const roles = [
  'root',
  'body',
  'leftFoot',
  'rightFoot',
  'scarf',
  'light',
  'flag',
  'portal',
  'rotor',
  'shore',
  'boats',
]

export function nativeCode(input, options = {}) {
  let meta
  const settings = { size: options.size === true, collect: value => (meta = value) }
  const generated = input.stage
    ? generateStage(input.build, settings, bakeScene)
    : generateBoard(input.build, settings)
  const sources = { 'board.h': read(new URL('../desktop/board.h', import.meta.url)) }
  for (const name of sourceFiles) sources[name] = generated[name]
  return { sources, meta, geometry: generated['scene.zlib'] }
}

function vertices(g) {
  if (g.kind === 'path') return g.points
  if (g.kind === 'kite') return [1, 0, -0.14, -1, -1, 0, -0.14, 1]
  if (g.kind !== 'polygon') return []
  const points = []
  for (let i = 0; i < g.sides; i++)
    points.push(Math.cos((i * 2 * Math.PI) / g.sides), Math.sin((i * 2 * Math.PI) / g.sides))
  return points
}

// The art stream contains only pixels and vertex records from the validated
// project. User strings become octal literals and never become C syntax.
export function artwork(input, code) {
  const m = code.meta
  const layers = m.graphics ?? [],
    parts = m.geometry?.parts ?? [],
    nodes = m.nodes ?? []
  const events = m.events ?? [],
    images = m.geometry?.images.slice() ?? []
  let blob = code.geometry ? inflateSync(code.geometry) : Buffer.alloc(0)
  const assets = new Map()
  if (!input.stage) {
    const files = []
    let offset = 0
    for (const entry of input.project.assets) {
      const image = decodeAsset(entry)
      if (image.kind !== 'png') throw Error('Expected a PNG sprite.')
      assets.set(entry.id, images.length)
      images.push({ width: image.width, height: image.height, offset, wrapS: 33071, wrapT: 33071 })
      offset += image.pixels.length
      files.push(image.pixels)
    }
    blob = Buffer.concat(files)
  }
  const styles = layers.map(g => {
    const points = vertices(g)
    const type = kinds.indexOf(g.kind)
    if (type < 0) throw Error('Unsupported graphic.')
    return row(
      type,
      points.length / 2,
      g.stroke ? 1 : 0,
      g.stroke ? rgb(g.stroke) : 0,
      ['flat', 'glass', 'enamel', 'metal', 'stone', 'glow'].indexOf(g.finish),
      assets.get(g.asset) ?? -1,
      quoted(g.text),
      row(...(points.length ? points.map(value) : [0])),
    )
  })
  const metrics = m.values.flatMap((v, i) =>
    v.hidden ? [] : [row(i, v.digits, quoted(v.label), quoted(v.unit))],
  )
  const bindings = new Map()
  const keyCodes = {
    ArrowLeft: 1,
    ArrowRight: 2,
    ArrowUp: 3,
    ArrowDown: 4,
    Space: 32,
    Enter: 13,
    Tab: 9,
    ShiftLeft: 5,
    ShiftRight: 6,
    ControlLeft: 7,
    ControlRight: 8,
    Backspace: 10,
  }
  m.actions.forEach((action, i) => {
    for (const code of action.keys) {
      const key =
        keyCodes[code] ?? (/^(Key[A-Z]|Digit[0-9])$/.test(code) ? code.at(-1).charCodeAt(0) : 0)
      if (key) bindings.set(key, (bindings.get(key) ?? 0) | (1 << i))
    }
  })
  const settings = m.shot
  const palette = m.geometry?.palette
  const side = m.mode === '2d'
  const source =
    [
      '#define IS_STAGE ' + Number(input.stage),
      '#define WORLD_W ' + value(m.width),
      '#define WORLD_H ' + value(m.height),
      '#define GAME_TITLE ' + quoted(input.name),
      '#define GAME_GOAL ' + quoted(m.goal),
      '#define GAME_CONTROLS ' + quoted(m.instructions),
      '#define BACKGROUND ' + rgb(m.background ?? '#12233c'),
      '#define SURFACE ' + Math.max(0, ['flat', 'paper', 'water', 'slate'].indexOf(m.surface)),
      '#define METRIC_COUNT ' + metrics.length,
      '#define LAYER_COUNT ' + layers.length,
      '#define EFFECT_COUNT ' + events.length,
      '#define PART_COUNT ' + parts.length,
      '#define IMAGE_COUNT ' + images.length,
      '#define ART_LENGTH ' + blob.length,
      rows('Layer', 'layers', styles),
      rows('Meter', 'meters', metrics),
      rows(
        'Effect',
        'effects',
        events.map(e =>
          row(
            rgb(e.color),
            value(e.duration),
            value(e.count),
            ['spark', 'burst', 'ring', 'trail'].indexOf(e.effect),
          ),
        ),
      ),
      rows(
        'Image',
        'textures',
        images.map(i => row(i.offset, i.width, i.height, i.wrapS, i.wrapT)),
      ),
      rows(
        'Part',
        'parts',
        parts.map(p => {
          if (
            !roles.includes(p.role) ||
            p.node >= nodes.length ||
            p.first + p.count > m.geometry.vertexCount
          )
            throw Error('Invalid stage mesh.')
          return row(
            p.node,
            roles.indexOf(p.role),
            p.first,
            p.count,
            row(...p.origin.map(value)),
            p.texture,
            Number(p.unlit),
            Number(p.blend),
            value(p.cutoff),
            row(...p.emissive.map(value)),
          )
        }),
      ),
      rows(
        'NodeInfo',
        'objects',
        nodes.map(n =>
          row(
            n.kind === 'player' ? 1 : n.kind === 'switch' ? 2 : n.kind === 'floor' ? 3 : 0,
            value(n.height),
            value(n.width),
            value(n.depth),
            Number(!!n.basis),
            ...[0, 3, 6].map(k => row(...(n.basis?.slice(k, k + 3) ?? [0, 0, 0]).map(value))),
          ),
        ),
      ),
      'static const unsigned int key_actions[128] = {' +
        ([...bindings].map(([key, bits]) => '[' + key + ']=' + bits + 'u').join(',') || '0') +
        '};',
      'static const Camera camera = ' +
        row(
          Number(side),
          Number(settings?.mode === 'fixed'),
          Number(!settings),
          value(m.camera ?? 16),
          value(side ? 0 : settings ? (settings.yaw * Math.PI) / 180 : 0.31),
          value(side ? 0 : settings ? (settings.pitch * Math.PI) / 180 : 0.515),
          value(settings?.zoom ?? 1),
          row(...['x', 'y', 'z'].map(k => value(settings?.[k] ?? 0))),
          ...['sky', 'horizon', 'sun', 'shade', 'surface', 'accent'].map(k =>
            rgb(palette?.[k] ?? '#222222'),
          ),
          ['classic', 'city', 'draft', 'plain', 'transparent'].indexOf(palette?.backdrop),
        ) +
        ';',
    ].join('\n') + '\n'
  return { source, blob }
}

const assembly = `#if defined(__APPLE__)
.section __TEXT,__const
.p2align 4
.globl _vg_art_bytes
_vg_art_bytes:
#elif defined(_WIN32)
.section .rdata,"dr"
.p2align 4
.globl vg_art_bytes
vg_art_bytes:
#else
.section .rodata
.p2align 4
.globl vg_art_bytes
vg_art_bytes:
#endif
.incbin "art.bin"
#if defined(__linux__)
.section .note.GNU-stack,"",@progbits
#endif
`
export function writeSource(dir, input, code) {
  const { source, blob } = artwork(input, code)
  for (const [name, data] of Object.entries(code.sources)) put(dir, name, data)
  put(dir, 'art.h', source)
  put(dir, 'art.bin', blob.length ? blob : Buffer.from([0]))
  put(dir, 'art.S', assembly)
  for (const name of [
    'main.c',
    'display.h',
    'board-render.h',
    'scene-render.h',
    'window-win.h',
    'window-linux.h',
    'png.h',
  ])
    put(dir, name, ownFile(name))
  put(dir, 'replay.c', read(new URL('../desktop/replay.c', import.meta.url)))
  put(dir, 'LICENSE', license())
  put(
    dir,
    'Makefile',
    `CC ?= cc
BASE = -std=c11 -O2 -ffp-contract=off -fno-math-errno
CORE = board.c game.c
HEADERS = board.h game.h art.h display.h board-render.h scene-render.h png.h window-linux.h window-win.h
.PHONY: all linux windows
all: replay

replay: $(CORE) replay.c board.h game.h
\t$(CC) $(BASE) $(CORE) replay.c -lm -o $@

portable: $(CORE) art.S art.bin $(HEADERS) main.c
\t$(CC) $(BASE) $(CORE) art.S main.c -lm -o $@

linux: $(CORE) art.S art.bin $(HEADERS) main.c
\t$(CC) $(BASE) -DVG_LINUX $(CORE) art.S main.c -ldl -lm -o Game

windows: $(CORE) art.S art.bin $(HEADERS) main.c
\t$(CC) $(BASE) -DVG_WINDOWS $(CORE) art.S main.c -luser32 -lgdi32 -lm -o Game.exe
`,
  )
  return { type: 'source', entry: 'Makefile' }
}
export function desktop(dir, target, input, source, options) {
  if (target === 'macos') {
    const bundle = join(dir, 'Game.app')
    buildDesktop(input.build, bundle, { size: options.size, universal: options.universal })
    const plist = join(bundle, 'Contents/Info.plist')
    const title = input.name.replace(/[\x00-\x1f]/g, ' ')
    for (const key of ['CFBundleName', 'CFBundleDisplayName'])
      run('plutil', ['-replace', key, '-string', title, plist], dir)
    run(
      'plutil',
      ['-replace', 'CFBundleIdentifier', '-string', options.applicationId + '.mac', plist],
      dir,
    )
    // The title and application ID are part of the final resource seal.
    sealMacBundle(bundle, 'Game', options.universal)
    return {
      type: target,
      entry: 'Game.app/Contents/MacOS/Game',
      architecture: options.universal ? 'universal' : process.arch,
      signature: 'ad hoc',
    }
  }
  const windows = target.startsWith('win32-')
  const entry = windows ? 'Game.exe' : 'Game'
  const args = [
    '-std=c11',
    options.size ? '-Os' : '-O2',
    '-fno-math-errno',
    '-ffp-contract=off',
    windows ? '-DVG_WINDOWS' : '-DVG_LINUX',
    'board.c',
    'game.c',
    'main.c',
    'art.S',
    ...(windows ? ['-luser32', '-lgdi32'] : ['-ldl']),
    '-lm',
    '-o',
    join(dir, entry),
  ]
  const local = target === process.platform + '-' + process.arch
  if (local && !options.zig) run(options.cc ?? 'cc', args, source)
  else run(options.zig ?? 'zig', ['cc', '-target', platformMap[target], '-s', ...args], source)
  chmodSync(join(dir, entry), 0o755)
  put(dir, 'LICENSE', license())
  return { type: target, entry }
}
