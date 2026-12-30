import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { FLOOR, pacer } from '../web/rover-pack/pace.mjs'

/**
 * A screen and a graphics card with a short queue, as in a browser. `cost(scale,
 * t)` is the work of the card for one frame. The page is called on every step of
 * the screen, except while two frames wait for the card. Returns the gaps
 * between the pictures on the screen and the pacer.
 */
function drive(hz, cost, seconds, pace = pacer(), automatic = true, from = 0) {
  const step = 1000 / hz
  const shown = []
  let free = 0
  let last = 0
  let at = Math.ceil(from / step)
  const end = at + seconds * hz
  for (; at < end; at++) {
    const now = at * step
    if (free - now > step * 1.01) continue
    last = now
    if (!pace.tick(now, automatic)) continue
    free = Math.max(free, now) + cost(pace.scale, now)
    shown.push(Math.ceil(free / step - 0.001) * step)
  }
  const gaps = shown.slice(1).map((t, i) => t - shown[i])
  return { gaps, pace, last }
}
const mean = l => l.reduce((a, b) => a + b, 0) / l.length
const uneven = l => l.slice(1).filter((g, i) => Math.abs(g - l[i]) > 2).length / l.length

test('a machine that is fast enough is left alone', () => {
  for (const hz of [60, 90, 120, 144]) {
    const { gaps, pace } = drive(hz, () => 4, 20)
    assert.equal(pace.scale, 1)
    assert.equal(pace.every, 1)
    assert.ok(Math.abs(mean(gaps) - 1000 / hz) < 0.1, hz + ' Hz')
    assert.ok(Math.abs(pace.step - 1000 / hz) < 0.2)
  }
})

test('60 Hz: a slow card gets a smaller picture and then keeps every step', () => {
  // 22 ms at full size; most of it depends on the number of pixels.
  const run = drive(60, s => 3 + 19 * s * s, 30)
  assert.ok(run.pace.scale < 0.88 && run.pace.scale >= FLOOR)
  const late = run.gaps.slice(-600)
  assert.ok(late.filter(g => g > 20).length < 12, 'late frames ' + late.filter(g => g > 20).length)
})

test('the size settles instead of swinging', () => {
  const pace = pacer()
  let changes = 0
  let old = 1
  drive(
    60,
    s => {
      if (s !== old) changes++
      old = s
      return 3 + 19 * s * s
    },
    120,
    pace,
  )
  assert.ok(changes < 16, changes + ' changes in two minutes')
})

test('120 Hz: a machine for 80 pictures shows a steady 60', () => {
  const { gaps, pace } = drive(120, () => 12, 20)
  assert.equal(pace.every, 2)
  assert.equal(pace.scale, 1)
  const late = gaps.slice(-300)
  assert.ok(uneven(late) < 0.02, 'uneven ' + uneven(late))
  assert.ok(Math.abs(mean(late) - 1000 / 60) < 0.3)
})

test('90 Hz: 45 pictures only when nothing better holds', () => {
  const { pace, gaps } = drive(90, s => 2 + 24 * s * s, 60)
  assert.ok(pace.every <= 2)
  assert.ok(uneven(gaps.slice(-300)) < 0.1)
})

test('one hitch does not change anything', () => {
  const { pace } = drive(60, (s, t) => (t > 5000 && t < 5010 ? 90 : 6), 20)
  assert.equal(pace.scale, 1)
  assert.equal(pace.every, 1)
})

test('a stop and a hidden tab are not slow frames', () => {
  const pace = pacer()
  const a = drive(60, () => 5, 5, pace)
  drive(60, () => 5, 5, pace, true, a.last + 60000)
  assert.equal(pace.scale, 1)
  assert.equal(pace.every, 1)
})

test('a level chosen by hand keeps its sharpness', () => {
  const { pace } = drive(60, () => 30, 20, pacer(), false)
  assert.equal(pace.scale, 1)
  assert.equal(pace.every, 1)
})

test('when the script is slow, the picture stays sharp', () => {
  const pace = pacer()
  for (let i = 0; i < 200; i++) pace.worked(24)
  drive(
    60,
    () => {
      pace.worked(24)
      return 24
    },
    20,
    pace,
  )
  assert.equal(pace.scale, 1)
  assert.ok(pace.level < 1)
})

test('the pictures that load ahead are the ones the game uses', async t => {
  const site = process.env.VEYRA_SITE
  if (!site) return t.skip('set VEYRA_SITE to the published site')
  const { roads } = await import('../web/rover-pack/perf.mjs')
  const page = readFileSync(site + '/rover/index.html', 'utf8')
  for (const name of [...roads(true), ...roads(false)]) {
    assert.ok(existsSync(site + '/rover/assets/road/' + name), name)
    assert.ok(page.includes(name.replace('-small', '').split('.')[0]), name)
  }
})
