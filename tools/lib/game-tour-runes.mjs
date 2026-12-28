import { inspectRecording } from './game-tour-recording.mjs'
import assert from 'node:assert/strict'
import { stroke } from './game-tour-input.mjs'

const summit = [
  [-1, 0.7],
  [0, -0.7],
  [1, 0.7],
]
const wave = Array.from({ length: 11 }, (_, i) => [
  -1 + i * 0.2,
  0.58 * Math.sin((Math.PI * 2 * i) / 10),
])
const bolt = [
  [0.21, -1],
  [-0.59, 0.05],
  [0.54, -0.05],
  [-0.21, 1],
]
export async function runes(ui) {
  const { page, el, tap, wait, shot, layout, at, touch, engine, match } = ui
  const area = await el('#strokeArea').boundingBox()
  const check = () =>
    layout([
      '#spellStatus',
      '#strokeArea',
      '#dots',
      '#again',
      '#teach',
      '#memory',
      '#restore',
      '#seal',
    ])
  const dots = touch && engine !== 'chromium'
  if (dots) await tap('#dots')
  await check()
  async function draw(shape) {
    const points = shape.map(([x, y]) => [
      area.x + area.width * (0.5 + 0.3075 * x),
      area.y + area.height * (0.5 + 0.3075 * y),
    ])
    if (dots) {
      for (const [x, y] of points) await at(x, y)
      await tap('#seal')
    } else await stroke(ui, points)
  }
  await tap('#teach')
  await draw([
    [-1, -0.7],
    [-0.9, 0.75],
    [0.9, 0.75],
    [1, -0.7],
    [-1, -0.7],
  ])
  await wait('#teach', /Teach|Свой знак/)
  await tap('#restore')
  await tap('#memory')
  assert.equal(await el('#memory').getAttribute('aria-pressed'), 'true')
  await tap('#memory')
  for (let turn = 0; turn < 9; turn++) {
    await el('#strokeArea[aria-busy=false]').waitFor()
    await draw([summit, wave, bolt][turn % 3])
    await wait('#spellCount', new RegExp(turn + 1 + ' / 9'))
    if (turn === 1 || turn === 7) {
      await page.waitForTimeout(740)
      await shot('water-' + turn)
    }
    if (turn === 2) {
      await page.waitForTimeout(420)
      await shot('conduction')
    }
  }
  await match('#spellTitle', /Лес проснулся|grove awakens/)
  await check()
  await shot('awakened')
  await tap('#fieldNotes')
  await match('#journalScore', /9\/9/)
  await match('#poolCounts', /24.*24.*48\/48/)
  await match('#wetCells', /41.*41/)
  await shot('journal')
  await tap('#strokeReview summary')
  await ui.choose('#strokeList', 0)
  await match('#strokeStatus', /Гора|Summit/)
  await shot('stroke')
  await tap('#strokeReview summary')
  for (const [mode, counts, power] of [
    [0, /0.*0.*0\/48/, /0.*0/],
    [1, /0.*48.*48\/48/, /21.*21/],
    [2, /24.*24.*48\/48/, /41.*41/],
  ]) {
    await ui.choose('#flowMode', mode)
    await match('#poolCounts', counts)
    await match('#wetCells', power)
    await shot('trial-' + mode)
  }
  await tap('#rainMotion')
  await page.waitForTimeout(350)
  await tap('#rainMotion')
  const time = +(await el('#rainFrame').inputValue())
  assert.ok(time > 0 && time < 229)
  const record = await inspectRecording(ui, {
    dialog: 'spellJournal',
    button: 'fieldNotes',
    limit: 512 * 1024,
    proofKey: 'roundNo',
    verify(data, vm) {
      assert.equal(data.result.lit, 7)
      assert.deepEqual(
        data.flows.map(e => [e.left, e.right, e.wet]),
        [
          [0, 48, 21],
          [48, 0, 21],
          [24, 24, 41],
        ],
      )
      assert.equal(vm.exports.result.value, 1)
      assert.equal(vm.exports.bestStreak.value, 9)
    },
  })
  await match('#spellTitle', /Лес проснулся|grove awakens/)
  await tap('#fieldNotes')
  await tap('#newMark')
  const square = [
    [-1, -0.7],
    [-0.9, 0.75],
    [0.9, 0.75],
    [1, -0.7],
    [-1, -0.7],
  ]
  await draw(square)
  await wait('#teach', /Teach|Свой знак/)
  await draw(square)
  await wait('#spellCount', /1 \/ 9/)
  await tap('#fieldNotes')
  const custom = await inspectRecording(ui, {
    dialog: 'spellJournal',
    button: 'fieldNotes',
    limit: 512 * 1024,
    proofKey: 'roundNo',
    verify(data) {
      assert.equal(data.strokes[0][1], 0)
      assert.equal(data.recognized[0][3], 2)
      assert.equal(data.recognized[1][1], 0)
    },
  })
  await tap('#again')
  await wait('#spellCount', /0 \/ 9/)
  return {
    runes: 9,
    record,
    custom,
    channels: 3,
    input: dots ? 'tap points' : touch ? 'touch strokes' : 'mouse strokes',
  }
}
