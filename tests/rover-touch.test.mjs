import test from 'node:test'
import assert from 'node:assert/strict'
import { blank, revive } from '../web/rover-pack/driver.mjs'
import { thumbs, turnAt, pedalAt } from '../web/rover-pack/thumbs.mjs'
import { screenLight } from '../web/rover-pack/touch.mjs'
import { separateTags } from '../web/rover-pack/hud.mjs'
import { boardRow, lampsLit } from '../web/rover-pack/startgate.mjs'
import { batteryLimit } from '../web/rover-pack/perf.mjs'
import { pacer, FLOOR } from '../web/rover-pack/pace.mjs'
import { pack, unpack, coarse, REST } from '../web/rover-pack/wire.mjs'
import { integrity, scriptPolicy } from '../web/rover-pack/app/integrity.mjs'
import { roomLink } from '../web/rover-pack/invite.mjs'

const wheel = { left: 20, width: 160 }
const pedals = { split: 310, boost: 630, mirror: false }
const neutral = () => unpack(REST)
const tick = (pad, dt = 1 / 60) => pad.read(neutral(), dt)

test('a room invitation carries only the new code and preserves the installation path', () => {
  const game = 'https://example.test/games/rover-rally/'
  assert.equal(roomLink(game + '?touch=1&room=F4X9A#duel=old', 'Z2LK3'), game + '?room=Z2LK3')
})

test('a local socket change renews just the script hash and preserves the offline content', () => {
  const body = 'const room = "Rover Rally · ws://127.0.0.1:8080/"'
  const prefix = "<meta content=\"script-src 'self' 'sha256-previous'; object-src 'none'\">"
  const page = prefix + '<script>' + body + '</script>'
  assert.equal(scriptPolicy(page), page.replace('sha256-previous', integrity(body)))
  assert.equal(scriptPolicy(scriptPolicy(page)), scriptPolicy(page))
  assert.throws(() => scriptPolicy(prefix))
  assert.throws(() => scriptPolicy('<script>' + body + '</script>'))
})

test('auto detail reacts to sustained stalls, not a rotation, tab switch or manual quality', () => {
  const pace = pacer()
  let now = 10
  const feed = (count, ms, auto = true) => {
    for (let i = 0; i < count; i++) pace.tick((now += ms), auto, true)
  }
  feed(5, 90)
  pace.rest()
  feed(1, 8000)
  feed(5, 510)
  assert.equal(pace.scale, 1)
  feed(1, 510)
  assert.ok(pace.scale < 1)
  feed(12, 510)
  assert.equal(pace.scale, FLOOR)
  assert.equal(pace.level, 0.5)
  pace.scale = 1
  feed(40, 100, false)
  assert.equal(pace.scale, 1)
})

test('garage finishes a camera move even if one reduced-motion step takes it to the end', async () => {
  const { pit } = await import('../web/rover-pack/pit.mjs')
  const settings = { reduced: false }
  const camera = pit({ settings: () => settings }, {})
  const initial = [3, 0.8, 0.42, 0.65, 0.56, 0.45, 32]
  camera.enter('home', null, 0)
  camera.shot('home', true, 0.5, initial)
  camera.enter('garage', 'home', 0)
  camera.shot('garage', true, 0.5, initial)
  settings.reduced = true
  camera.turn(0, 0.01)
  assert.ok(camera.gliding)
  const next = camera.shot('garage', true, 0.5, [...initial.slice(0, 6), 46])
  assert.equal(next[6], 46)
  assert.ok(!camera.gliding)
})

test('power saving never speeds up or slows down the physics clock', () => {
  for (const hz of [60, 90, 120, 144]) {
    const skip = batteryLimit()
    let seen = 0
    let elapsed = 0,
      last = 0
    for (let i = 0; i < hz * 10; i++) {
      const now = (i * 1000) / hz
      if (skip(now, true)) continue
      seen++
      elapsed += now - last
      last = now
    }
    assert.equal(seen, 300)
    assert.ok(Math.abs(elapsed - 10000) < 40)
    assert.equal(skip(last + 1, false), false)
    assert.equal(skip(last + 2, true), false)
    assert.equal(skip(last + 5000, true), false)
  }
})
const settle = pad => {
  for (let i = 0; i < 18; i++) tick(pad)
  return tick(pad)
}

test('the wheel has a quiet centre, useful fine control and full lock at both arrows', () => {
  let last = -1
  for (let i = 0; i <= 100; i++) {
    const turn = turnAt(i / 100, false)
    assert.ok(turn >= last && Math.abs(turn) <= 1)
    assert.ok(Math.abs(turn + turnAt(1 - i / 100, false)) < 1e-12)
    last = turn
  }
  assert.equal(turnAt(0.25, false), -1)
  assert.equal(turnAt(0.75, false), 1)
  assert.equal(Math.abs(turnAt(0.47, false)), 0)
  assert.ok(turnAt(0.6, false) > 0.1 && turnAt(0.6, false) < 0.3)
  assert.equal(turnAt(0.49, true), -1)
  assert.equal(turnAt(0.51, true), 1)
})

test('two thumbs sweep through opposite turns, coasting, braking and turbo without lifting', () => {
  const pad = thumbs({})
  pad.down(12, 'left', wheel, 60)
  pad.down(9, 'gas', pedals, 356)
  assert.deepEqual(settle(pad), { ...neutral(), steer: -1, throttle: 1 })
  pad.move(12, 100, 900)
  pad.move(9, 280, 703)
  assert.deepEqual(settle(pad), { ...neutral(), brake: 1 })
  pad.move(12, 154, 330)
  pad.move(9, 350, 702)
  const gas = settle(pad)
  assert.deepEqual(gas, { ...neutral(), steer: 1, throttle: 1 })
  pad.move(9, 347, 552)
  const boost = tick(pad)
  assert.deepEqual(boost, { ...gas, turbo: true })
  assert.deepEqual(unpack(coarse(pack(boost))), boost)
  pad.up(12)
  assert.deepEqual(settle(pad), { ...neutral(), throttle: 1, turbo: true })
  pad.up(9)
  assert.deepEqual(tick(pad), neutral())
})

test('a third finger can brake against boost, holds are independent, cancellation never sticks', () => {
  const pad = thumbs({})
  pad.down(8, 'turbo', pedals)
  pad.down(10, 'brake', pedals)
  pad.down(21, 'left', wheel, 20)
  pad.down(22, 'right', wheel, 185)
  assert.deepEqual(settle(pad), { ...neutral(), steer: 1, brake: 1 })
  pad.up(22, true)
  pad.up(10, true)
  assert.deepEqual(settle(pad), { ...neutral(), steer: -1, throttle: 1, turbo: true })
  pad.clear()
  assert.equal(pad.move(21, 1, 1), false)
  assert.equal(pad.up(8), false)
  assert.deepEqual(tick(pad), neutral())
})

test('the pedal boundary is stable in either hand and there is no phantom turbo', () => {
  assert.equal(pedalAt(pedals, 314, 702, 'brake'), 'brake')
  assert.equal(pedalAt(pedals, 304, 702, 'gas'), 'brake')
  assert.equal(pedalAt(pedals, 356, 629, 'gas'), 'gas')
  assert.equal(pedalAt(pedals, 356, 629, 'turbo'), 'turbo')
  const swapped = { split: 80, mirror: true }
  assert.equal(pedalAt(swapped, 35, 102, 'gas'), 'gas')
  assert.equal(pedalAt(swapped, 106, 702, 'gas'), 'brake')
  assert.equal(pedalAt(swapped, 60, -99, 'brake'), 'gas')
})

test('tap to lock is opt-in. A slide or pointer cancellation cannot engage it', () => {
  const pad = thumbs({ latch: true })
  assert.deepEqual(tick(pad), neutral())
  const tap = () => {
    pad.down(1, 'gas', pedals)
    pad.up(1)
  }
  tap()
  assert.equal(tick(pad).throttle, 1)
  pad.down(2, 'brake', pedals)
  assert.deepEqual(tick(pad), { ...neutral(), brake: 1 })
  pad.up(2)
  assert.equal(tick(pad).throttle, 1)
  tap()
  assert.equal(tick(pad).throttle, 0)
  pad.down(1, 'gas', pedals)
  pad.move(1, 370, 540)
  pad.move(1, 370, 720)
  pad.up(1)
  assert.equal(tick(pad).throttle, 0)
  pad.down(1, 'gas', pedals)
  pad.up(1, true)
  assert.deepEqual(tick(pad), neutral())
  tap()
  pad.clear()
  assert.deepEqual(tick(pad), neutral())
})

test('sub-frame taps survive a slow frame once. A menu flushes pending gestures', () => {
  const pad = thumbs({})
  pad.down(6, 'brake', pedals)
  pad.up(6)
  assert.deepEqual(tick(pad), { ...neutral(), brake: 1 })
  assert.deepEqual(tick(pad), neutral())
  pad.down(7, 'left', wheel, 36)
  pad.up(7)
  assert.ok(tick(pad).steer < 0)
  assert.deepEqual(tick(pad), neutral())
  pad.down(8, 'brake', pedals)
  pad.up(8, true)
  assert.deepEqual(tick(pad), neutral())
  pad.down(9, 'brake', pedals)
  pad.up(9)
  pad.clear()
  assert.deepEqual(tick(pad), neutral())
})

test('a short pedal tap lasts a single frame, even when sliding or interrupted', () => {
  const pad = thumbs({})
  pad.down(1, 'gas', pedals)
  pad.up(1)
  assert.equal(tick(pad).throttle, 1)
  assert.deepEqual(tick(pad), neutral())
  pad.down(2, 'gas', pedals)
  tick(pad)
  pad.move(2, 355, 615)
  pad.up(2)
  assert.deepEqual(tick(pad), { ...neutral(), throttle: 1, turbo: true })
  assert.deepEqual(tick(pad), neutral())
  pad.down(3, 'brake', pedals)
  pad.move(3, 355, 700)
  pad.up(3, true)
  assert.deepEqual(tick(pad), neutral())
  pad.down(4, 'turbo', pedals)
  pad.up(4)
  pad.down(5, 'brake', pedals)
  pad.up(5)
  assert.deepEqual(tick(pad), { ...neutral(), brake: 1 })
  assert.deepEqual(tick(pad), neutral())
  pad.down(6, 'turbo', pedals)
  pad.up(6)
  pad.clear()
  assert.deepEqual(tick(pad), neutral())
})

test('same steering response at 30, 60 and 120 fps, idle touch leaves other inputs alone', () => {
  for (const hz of [30, 60, 120]) {
    const pad = thumbs({})
    const other = { steer: 0.64, throttle: 0.3, brake: 0.1, turbo: false, recover: true }
    assert.deepEqual(pad.read({ ...other }, 1 / hz), other)
    pad.down(1, 'right', wheel, 150)
    for (let i = 1; i <= hz / 10; i++)
      assert.ok(Math.abs(tick(pad, 1 / hz).steer - (8.5 * i) / hz) < 1e-8)
    pad.up(1)
    for (let i = 1; i <= hz / 10; i++) tick(pad, 1 / hz)
    assert.deepEqual(tick(pad), neutral())
  }
})

test('existing drivers keep their controls. No untrusted size is used in the layout', () => {
  const defaults = blank().touch
  assert.deepEqual(revive('{}').touch, defaults)
  const saved = { ...defaults, swap: true, latch: true, size: 2 }
  assert.deepEqual(revive(JSON.stringify({ touch: saved })).touch, saved)
  assert.deepEqual(revive('{"touch":{"swap":"yes","size":9,"latch":42}}').touch, defaults)
  assert.equal(revive('{"touch":{"size":1.5}}').touch.size, 1)
})

test('the lamps on the phone and the gate run on the same countdown', () => {
  assert.deepEqual([4, 3, 2, 1, 0, -1].map(lampsLit), [0, 2, 4, 5, 5, 5])
})

test('in a crowded field, tags never obscure one another, or run off the screen', () => {
  const tag = (x, y, order) => ({ x, y, order, width: 60, height: 24, scale: 1, on: true })
  const tags = [
    tag(50, 150, 3),
    tag(69, 145, 2),
    tag(240, 130, 5),
    tag(265, 159, 1),
    tag(239, 8, 2),
    tag(2, 180, 4),
  ]
  separateTags(tags, 390, 844)
  assert.deepEqual(
    tags.filter(t => t.on).map(t => t.x),
    [265, 69, 240],
  )
})

test('screen light is released even when a race ended before the request was answered', async () => {
  let releases = 0
  let requests = 0
  let finish
  const screen = screenLight({
    request: () => {
      requests++
      return new Promise(r => {
        finish = r
      })
    },
  })
  const request = screen(true)
  await screen(true)
  await screen(false)
  finish({ release: async () => releases++ })
  await request
  assert.equal(requests, 1)
  assert.equal(releases, 1)
  const next = screen(true)
  finish({ release: async () => releases++ })
  await next
  await screen(true)
  assert.equal(requests, 2)
  await screen(false)
  await screen(false)
  assert.equal(releases, 2)
  await screenLight(null)(true)
  await screenLight({
    request: async () => {
      throw Error('disabled')
    },
  })(true)
})
test('tilt follows the right edge of the screen through all four rotations', async () => {
  const { roll, lean } = await import('../web/rover-pack/tilt.mjs')
  for (const [b, g, angle] of [
    [0, 20, 0],
    [20, 0, 90],
    [0, -20, 180],
    [-20, 0, 270],
    [-20, 0, -90],
  ]) {
    assert.ok(Math.abs(roll(b, g, angle) - 20) < 1e-6)
    assert.ok(Math.abs(roll(-b, -g, angle) + 20) < 1e-6)
  }
  assert.equal(roll(null, 15), null)
  assert.equal(roll(12, NaN), null)
  assert.ok(Math.abs(roll(60, 30) - 14.4775) < 0.001)
  assert.equal(lean(1.99), 0)
  assert.equal(lean(-1.99), 0)
  assert.equal(lean(27), 1)
  assert.equal(lean(-70), -1)
  assert.ok(lean(8) > 0 && lean(8) < 0.25)
})

test('the gate waits for the return to the line before calling the next lap or the finish', () => {
  const row = (progress, laps = 3, countdown = -9, lap = 0) =>
    boardRow({ countdown, laps }, { progress, lap }, 180)
  assert.equal(row(-20, 3, 2), 1)
  assert.equal(row(-20), 0)
  assert.equal(row(0.1, 1, -1), 0)
  assert.equal(row(36, 3, -5), 0)
  assert.equal(row(170), 2)
  assert.equal(row(165, 2), 9)
  assert.equal(row(170, 1), 10)
  assert.equal(row(7 * 180 - 2, 9, -75, 6), 8)
  assert.equal(row(8 * 180 - 2, 9, -85, 7), 9)
  assert.equal(row(9 * 180 - 2, 9, -95, 8), 10)
})
