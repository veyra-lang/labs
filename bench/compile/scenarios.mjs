// These files share declarations with a host game. Compile the actual
// assembly and exercise its extra rule through the same native transcript.
import assert from 'node:assert/strict'
import { loadProject } from '../../packages/engine/cli/project.mjs'
import { gameSources } from '../../packages/engine/play/source.mjs'
import { fileURLToPath } from 'node:url'
import { gallerySource } from '../../tools/lib/gallery-source.mjs'

const root = new URL('../../', import.meta.url)
const extensions = {
  bridge(e) {
    assert.ok(e.charter(77, 3) > 0)
    assert.ok(e.suggestions.value > 0)
    return e.charterCost.value
  },
  cards(e, a) {
    e.reignOpen(9)
    e.reignOffer()
    for (let i = 0; i < 3; i++) assert.ok(e.giftFits(a.gifts[i]))
    assert.equal(e.giftFits(15), 0)
    return a.gifts[2]
  },
  chess(e) {
    assert.ok(e.rushOpen(7717, 1))
    assert.equal(e.fileProof(1), e.rushAnswer.value)
    return e.fileChoices.value
  },
  deep(e) {
    e.descend(12)
    e.descentStep(0.01, 1.6, 2)
    assert.ok(e.air.value > 0)
    return e.air.value
  },
  echo(e) {
    assert.ok(e.castScene(77, 6))
    assert.equal(e.booking.value, 50)
    return e.gates.value
  },
  frost(e) {
    const points = e.winterRun(2026, 5, 1)
    assert.equal(e.wave.value, 5)
    assert.ok(points > 0)
    return points
  },
  glass(e, a) {
    e.enterRoom(9)
    assert.equal(a['voice.time'][0], 6)
    return a['voice.time'][1]
  },
  islands(e) {
    e.skyStart(77, 4)
    assert.ok(e.isles.value > 12)
    return e.gems.value
  },
  loop(e) {
    e.liveStart(5, 1)
    for (let i = 0; i < 90; i++) e.liveStep()
    assert.ok(e.clock.value > 0)
    return e.clock.value
  },
  maze(e) {
    const ticks = e.shiftWalk(77, 3)
    assert.ok(ticks > 60 && ticks < 300)
    return ticks
  },
  radio(e) {
    e.stormStart(9, 1)
    for (let i = 0; i < 60; i++) e.stormStep()
    assert.equal(e.stormAge.value, 60)
    return e.stormAge.value
  },
  rail(e) {
    const points = e.nightRun(7717, 3, 0.3)
    assert.ok(points > 0)
    assert.equal(e.nightHome.value, 24)
    return points
  },
  runes(e) {
    e.nightStart(7, 1)
    assert.equal(e.breathFull(), 10)
    return e.life.value
  },
  silk(e) {
    e.openRoad(4242)
    e.nextValley()
    assert.ok(e.roadTry.value < 60 && e.roadLamps.value > 12)
    return e.roadLamps.value
  },
  sound(e) {
    e.diveStart(3)
    assert.equal(e.spanOf(0), 330)
    return e.legSongs.value
  },
}
export const templateFiles = ['2d', '3d'].map(id => 'packages/engine/cli/templates/' + id)
export function templates() {
  return templateFiles.map(path => {
    const game = loadProject(fileURLToPath(new URL(path + '/', root)))
    const units = gameSources(game.project)
    return { path, group: 'joined', source: units.map(u => u.source).join('\n;\n') }
  })
}
export const parts = [
  ['examples/dispatch', ['examples/dispatch/depot.vey', 'examples/dispatch/run.vey']],
  ...Object.keys(extensions).map(id => [
    'gallery/' + id + '/extended',
    ['gallery/' + id + '/sim.vey', 'gallery/' + id + '/extension.vey'],
  ]),
  ['web/powder/night-mail', ['web/powder/last-light.vey', 'web/powder/night-mail.vey']],
  [
    'web/rover-pack/sim',
    ['base', 'road', 'touch', 'wheels', 'drive', 'loose', 'pilot', 'step'].map(
      id => 'web/rover-pack/sim/' + id + '.vey',
    ),
  ],
  ['engine/navigation', ['packages/engine/nav/topology.vey', 'packages/engine/nav/nav.vey']],
  [
    'bench/exam/stairs',
    [
      'bench/exam/fixtures/stage.vey',
      'bench/playtest/games/stairs/level.vey',
      'bench/playtest/games/stairs/rules.vey',
    ],
  ],
]
export const fragments = [
  ...parts.flatMap(([id, files]) =>
    id.startsWith('gallery/') || id === 'web/powder/night-mail' ? files.slice(1) : files,
  ),
  ...templateFiles.map(dir => dir + '/rules.vey'),
  'packages/engine/cli/templates/2d/motion.vey',
  'bench/exam/page.vey',
]
export function projects(read) {
  return [
    ...templates(),
    ...parts.map(([path, files]) => {
      let source
      if (path.startsWith('gallery/')) {
        const assembled = gallerySource(path.split('/')[1])
        assert.deepEqual(assembled.paths, files)
        source = assembled.source
      } else {
        source = files.map(read).join(path === 'web/powder/night-mail' ? '\n' : '\n;\n')
      }
      return { path, group: 'joined', source }
    }),
    {
      path: 'bench/exam/examples',
      group: 'joined',
      source:
        read('bench/exam/page.vey') +
        '\npub fn verifyPage() -> int { assert remember(7) && remember(7) && size == 1 return square(countdown(5)) + int(fade(.5)*8.0) + int(percent(1,4)) }\n',
    },
  ]
}
export function additional(path, { exports: e, arrays: a }) {
  if (path.endsWith('/extended')) return extensions[path.split('/')[1]](e, a)
  if (templateFiles.includes(path)) {
    e.playReset()
    for (let i = 0; i < 60; i++) e.playStep(i & 1)
    assert.equal(e.playTick.value, 60)
    return path.endsWith('/2d') ? e.mothX.value : e.ballY.value
  }
  switch (path) {
    case 'engine/navigation': {
      assert.ok(e.nvReset(12, 12, 0, 0, 1))
      assert.ok(e.nvRules(1, 0))
      assert.ok(e.nvSet(13, 0))
      assert.ok(e.nvPath(0.5, 0.5, 11.5, 11.5) > 0)
      return e.nvTotal.value
    }
    case 'packages/engine/physics3/physics3.vey': {
      e.p3Reset()
      assert.ok(e.p3Configure(60, 2, 0, -10, 0))
      const i = e.p3Sphere(0, 5, 0, 0.5, 1)
      assert.ok(i > 0)
      for (let j = 0; j < 12; j++) e.p3Step()
      const y = a['p3Body.y'][i]
      assert.ok(y > 4 && y < 5)
      return y
    }
    case 'packages/engine/mesh/pack.vey':
      a.matrix[0] = a.matrix[5] = a.matrix[10] = a.matrix[15] = 1
      a.points.set([0, 0, 0, 1, 0, 0, 0, 1, 0])
      a.tint.fill(1)
      assert.equal(e.pack(3, 0, 0, 0, 0, 0, 42), 3)
      assert.equal(a.rows[9], 42)
      return a.rows[29]
    case 'bench/exam/examples':
      assert.equal(e.verifyPage(), 29)
      return e.size.value
    case 'bench/exam/stairs':
      e.start()
      for (let i = 0; i < 24; i++) e.advance(0)
      return e.tick.value
    case 'web/powder/night-mail':
      assert.equal(e.nightStart(17, 0), 0)
      assert.ok(e.nightStart(17, 1))
      for (let i = 0; i < 30; i++) e.nightRide(0.1, 0, 0, 0)
      assert.ok(e.clock60.value > 155)
      return e.clock60.value
    case 'web/rover-pack/sound/motors.vey':
      e.begin(48000)
      e.clear(0)
      e.ring(0, 0, 220, 0.1, 0.4)
      assert.equal(e.render(0), 0)
      assert.ok(a['mode.b'][0] > 0)
      return a['mode.b'][0]
    case 'web/site/grains.vey':
      a['grain.hx'][1] = 1
      e.step(0.25, 0.5, 0)
      assert.ok(Math.abs(a['grain.x'][1] - 0.044) < 1e-6)
      return a['grain.x'][1]
    case 'bench/prompts/fixtures/relay.vey':
      e.Frame_pack(1, 2, 1, 200, 3, 10)
      return e.decode(30)
    case 'bench/independent/suite.vey': {
      for (let i = 0; i < 16384; i++) {
        a.a[i] = ((i % 257) - 128) * 127
        a.e[i] = (128 - ((i * 13) % 257)) * 127
        a.x[i] = (i % 256) / 8
        a.y[i] = ((i * 5) % 256) / 8
        a.t[i] = i & 255
      }
      let total = 0
      for (let j = 0; j < 16; j++) total += e['task' + j]()
      return total
    }
    case 'bench/heldout/first/suite.vey':
    case 'bench/heldout/second/suite.vey':
    case 'bench/heldout/suite.vey': {
      // Each suite reads its own scratch arrays and performs its own resets.
      for (let i = 0; i < 32; i++) {
        a.a[i] = (97 * i + 11) % 1021
        a.x[i] = i / 17
        a.y[i] = i / 19
        a.t[i] = i % 9
      }
      let n = 0
      for (let j = 0; j < 12; j++) n += e['task' + j]()
      return n
    }
    case 'bench/native-review/holdout.vey':
      a.x.fill(0.25)
      a.y.fill(0.125)
      assert.equal(e.glare(), 256.125)
      return (
        e.charge() + e.headroom() + e.transmittance() + e.pressure() + e.energy() + e.envelope()
      )
    default:
      throw Error('Provide an executable check for ' + path)
  }
}
