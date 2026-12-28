import assert from 'node:assert/strict'
import { wav, gauge } from './game-tour-files.mjs'
import { stroke } from './game-tour-input.mjs'

export async function loop(ui) {
  const { el, touch, engine, tap, text, shot, choose, match, layout } = ui
  const verify = () =>
    layout([
      '#machine',
      '#transport',
      '#scope',
      '#screen',
      '#readout',
      '#stamp',
      '#steps',
      '#edits',
      '#guideLoop',
      '#machine button',
      '#tools button',
      '#tools label',
    ])
  const download = () => wav(ui, '#export')
  const event = async () => Number((await text('#stamp')).match(/(\d+)$/)[1])
  const pad = async id => {
    const box = await el(id).boundingBox()
    return [box.x + box.width * 0.5, box.y + box.height * 0.5]
  }
  await verify()
  await match('#play', /Play|Играть/)
  // Headless Chromium is launched muted. Exercise Web Audio only after
  // a real Play click and check that entering the source drawer stops it.
  if (engine === 'chromium') {
    await tap('#play')
    await ui.wait('#play', /Stop|Стоп/)
    await el('#playhead').waitFor({ state: 'visible' })
    await tap('#code')
    await tap('#dismiss')
    await match('#play', /Play|Играть/)
    await el('#playhead').waitFor({ state: 'hidden' })
  }
  await choose('#pattern', 2)
  await gauge(ui, '#tempo', 0.56)
  await gauge(ui, '#swing', 0.85)
  const tempo = Number(await el('#tempo').inputValue()),
    swing = Number(await el('#swing').inputValue()) / 100
  assert.ok(swing > 0.25)
  await tap('#clear')
  if (!touch || engine === 'chromium') {
    await stroke(ui, [await pad('#pad-2-2'), await pad('#pad-2-6')])
    for (let i = 2; i <= 6; i++)
      assert.equal(await el('#pad-2-' + i).getAttribute('aria-pressed'), 'true')
    await tap('#undoPhrase')
    for (let i = 2; i <= 6; i++)
      assert.equal(await el('#pad-2-' + i).getAttribute('aria-pressed'), 'false')
  }
  await tap('#bar-1')
  await tap('#pad-0-1')
  await tap('#later')
  await tap('#later')
  await tap('#later')
  await match('#offset', /\+3/)
  const frames = Math.round(23040000 / tempo)
  const nearest = x => (x % 1 === 0.5 && Math.floor(x) % 2 === 0 ? Math.floor(x) : Math.round(x))
  const at = (step, ms) =>
    nearest((frames * (step + (step % 2) * Math.fround(swing))) / 64) + 24 * ms
  const initial = at(17, 3)
  assert.equal(await event(), initial)
  const map = await el('#scope').boundingBox(),
    pin = await el('#trigger').boundingBox()
  const expectedX =
    map.x + (map.width * (initial - at(16, 0) + 480)) / (at(32, 0) - at(16, 0) + 960)
  assert.ok(Math.abs(expectedX - pin.x - pin.width / 2) < 1, 'chart marker and hit differ')
  await tap('#copyBar')
  await tap('#inspect')
  await tap('#pad-0-1')
  await tap('#earlier')
  await match('#offset', /\+2/)
  const next = at(33, 2)
  assert.equal(await event(), next)
  await verify()
  await shot('timing')
  const clip = await download()
  assert.equal(clip.frames, frames)
  const first = clip.pcm.findIndex(x => x !== 0)
  assert.equal(first, initial + 1)
  const second = clip.pcm.findIndex((x, i) => i > initial + 10000 && x !== 0)
  assert.equal(second, next + 1)
  assert.deepEqual(clip.pcm.subarray(initial, initial + 9300), clip.pcm.subarray(next, next + 9300))
  assert.ok(clip.pcm.subarray(next + 9300).every(x => !x))
  await tap('#mute-0')
  assert.ok((await download()).pcm.every(x => x === 0))
  await tap('#undoPhrase')
  assert.deepEqual((await download()).pcm, clip.pcm)
  await tap('#bar-3')
  if (await el('#lastEight').isVisible()) await tap('#lastEight')
  await tap('#write')
  await tap('#pad-2-15')
  await tap('#pad-2-15')
  await match('#stamp', /16/)
  await verify()
  await shot('last')
  const final = await download()
  assert.ok(final.pcm.subarray(at(63, 0)).some(x => x !== 0))
  return { tempo, swing, frames, first, second, mutedExportSilent: true }
}
