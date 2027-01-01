// Test the browser exporter without writing docs/ or launching the renderer.
// The complete UI and the extracted project's build commands are exercised
// separately by tools/studio-test.mjs --rebuild.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { readFileSync as file } from 'node:fs'
import { build } from 'esbuild'
import { zipSync, unzipSync, unzlibSync, strFromU8 } from 'fflate'
import { gzipSync } from 'node:zlib'
import { sampleScene } from '../packages/engine/templates.mjs'
import { Stage } from '../packages/engine/runtime.mjs'
import { expandInputs } from '../packages/engine/scene.mjs'
import { bakeScene } from '../packages/engine/mesh/index.mjs'
import { courses } from '../web/studio/courses.mjs'

const template = '<script id="data" type="application/json">/*SCENE*/</script>'
const embedded = zipSync({
  'desktop/board.h': file('packages/studio/desktop/board.h'),
  'desktop/stage.metal': file('packages/studio/desktop/stage.metal'),
  'README.md': Buffer.from('Web project'),
})
const bundle = await build({
  entryPoints: ['web/studio/export.mjs'],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  write: false,
  target: 'es2022',
  minify: true,
  define: {
    __GAME_SOURCES__: JSON.stringify(Buffer.from(embedded).toString('base64')),
    __GAME_PAGE__: JSON.stringify(gzipSync(template).toString('base64')),
  },
  alias: {
    '@veyra-lang/engine/audio': resolve('packages/engine/audio.mjs'),
    '@veyra-lang/engine/scene': resolve('packages/engine/scene.mjs'),
    '@veyra-lang/engine/mesh': resolve('packages/engine/mesh/index.mjs'),
    '@veyra-lang/engine/play': resolve('packages/engine/play/index.mjs'),
    '@veyra-lang/engine/assets': resolve('packages/engine/assets/index.mjs'),
    '@veyra-lang/veyra/native': resolve('src/native.mjs'),
    '@veyra-lang/veyra/trace': resolve('src/trace.mjs'),
    '@veyra-lang/veyra': resolve('src/index.mjs'),
  },
})
const api = await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64')
)

for (const mode of ['2d', '3d'])
  test('Stage ' + mode + ' exports real geometry and both recording formats', () => {
    const level = { ...sampleScene('orchard'), mode }
    const game = new Stage(level)
    try {
      for (const mask of expandInputs(courses.orchard)) if (!game.step(mask)) break
      const before = game.replay()
      assert.ok(before.state.tick > 0)
      const all = unzipSync(api.archive(level, game))
      const desktop = unzipSync(api.desktopFiles(level, game))
      assert.deepEqual(
        Object.keys(desktop).sort(),
        Object.keys(all)
          .filter(name => name.startsWith('desktop/'))
          .sort(),
      )
      for (const [name, value] of Object.entries(desktop))
        assert.ok(Buffer.from(value).equals(all[name]), name)
      assert.ok(!all['desktop/BUILD-NOTE.txt'])
      assert.ok(!desktop['README.md'])
      assert.ok(all['desktop/game.c'].length > 1000 && all['desktop/game.h'].length > 500)
      const { vertices, textures } = bakeScene(level)
      const payload = Buffer.concat([vertices, ...textures.map(t => t.pixels)])
      assert.ok(payload.equals(unzlibSync(desktop['desktop/scene.zlib'])))
      assert.deepEqual(JSON.parse(strFromU8(all['replay.json'])), before)
      const compact = JSON.parse(strFromU8(all['recording.json']))
      assert.deepEqual(Object.keys(compact), ['format', 'commands', 'state'])
      const restored = Stage.fromReplay({ ...compact, scene: level })
      try {
        assert.deepEqual(restored.state, before.state)
      } finally {
        restored.dispose()
      }
      assert.deepEqual(game.replay(), before)
      assert.match(strFromU8(all['playthrough.vey']), /recorded playthrough/)
    } finally {
      game.dispose()
    }
  })

test('A fresh scene has no invented input and is still a native project', () => {
  const game = new Stage(sampleScene('empty'))
  try {
    const all = unzipSync(api.archive(game.level, game))
    assert.ok(all['desktop/scene.zlib']?.length > 20)
    for (const key of ['replay.json', 'recording.json', 'playthrough.vey'])
      assert.equal(all[key], undefined)
    assert.match(strFromU8(all['desktop/board.c']), /vg_recorded_count\(void\) \{ return 0; \}/)
  } finally {
    game.dispose()
  }
})

test('A legitimate large stage still yields a complete web game when baking exceeds the desktop limit', () => {
  const input = sampleScene('orchard')
  const tree = input.nodes.find(node => node.kind === 'tree')
  while (input.nodes.length < 512) input.nodes.push({ ...tree, id: 'extra' + input.nodes.length })
  const game = new Stage(input)
  try {
    const level = game.level
    const unavailable = /400,000 triangles|2,048 parts/
    assert.throws(() => api.desktopFiles(level, game), unavailable)
    let warning
    const all = unzipSync(
      api.archive(level, game, error => {
        warning = error
      }),
    )
    assert.match(String(warning), unavailable)
    assert.match(strFromU8(all['desktop/BUILD-NOTE.txt']), unavailable)
    assert.ok(!all['desktop/scene.zlib'] && !all['desktop/game.c'])
    assert.ok(all['desktop/board.h']?.length > 0)
    const page = strFromU8(all['index.html'])
    const data = JSON.parse(page.match(/application\/json">(.+)<\/script>/)[1])
    assert.deepEqual(data.scene, level)
    assert.ok(Buffer.from(data.wasm, 'base64').equals(all['game.wasm']))
    assert.ok(WebAssembly.validate(all['game.wasm']))
    assert.deepEqual(JSON.parse(strFromU8(all['scene.json'])), level)
  } finally {
    game.dispose()
  }
})
