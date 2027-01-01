// The page predicts two people in a full online grid. The reference race
// only sees final words. A predicted state must never change a confirmed tick.
import assert from 'node:assert/strict'
import test from 'node:test'
import { loadout, trial } from '../web/rover-pack/arena.mjs'
import { play } from '../web/rover-pack/play.mjs'
import { full } from '../web/rover-pack/upgrades.mjs'
import { BOT, HZ, REST, coarse, pack, unpack } from '../web/rover-pack/wire.mjs'
import { world } from '../web/rover-server/racer.mjs'

const game = world()
const gas = coarse(pack({ throttle: 1 }))
const turn = steer => coarse(pack({ throttle: 1, steer }))

function grid(count = 30) {
  const kit = loadout({ kind: 'courier', build: full('road', 'v8') })
  const desc = trial({
    track: 48,
    laps: 2,
    mode: 'race',
    seed: 124,
    sky: 'storm',
    skill: 1,
    loadout: kit,
  })
  desc.players = Array(count).fill(kit)
  const make = () => game.race(desc)
  const page = play({
    make,
    copy: game.sim,
    length: game.track(desc).length,
    count,
    me: 0,
    timer: () => 0,
  })
  for (const s of page.known.slice(2)) {
    s.set(0, BOT)
    s.end = Infinity
  }
  const server = make()
  const heard = []
  const driver = []
  const checkpoints = []
  page.check = (tick, save) => {
    checkpoints.push(tick)
    assert.deepEqual(save, page.checks.get(tick))
  }
  function advance(to, word) {
    const from = page.ahead.tick
    const steps = page.stats.ticks
    const view = page.advance(to, (to - from) / HZ, word, sent => {
      assert.equal(page.stats.ticks, steps, 'send before starting the frame')
      assert.equal(sent, to)
      for (let t = from; t < sent; t++) {
        driver.push(page.mine.at(t))
        assert.equal(driver[t], word)
      }
    })
    assert.equal(page.ahead.tick, to)
    assert.equal(driver.length, to)
    return view
  }
  function receive(other, self = other, word = () => gas) {
    const feeds = [driver, heard]
    while (heard.length < other) heard.push(word(heard.length))
    for (const j of [1, 0]) {
      const from = page.known[j].end
      const to = j ? other : self
      const changes = []
      for (let t = from; t < to; t++)
        if (!t || feeds[j][t] !== feeds[j][t - 1]) changes.push([t, feeds[j][t]])
      if (to > from) page.learn(j, to - from, changes)
    }
    const confirmed = Math.min(page.known[0].end, page.known[1].end)
    while (server.tick < confirmed) {
      const t = server.tick
      server.step([unpack(driver[t]), unpack(heard[t])])
      if (server.tick % 240 === 0) {
        page.settle()
        assert.deepEqual(page.checks.get(server.tick), server.save())
      }
    }
  }
  const verify = () => {
    assert.equal(page.sure.tick, server.tick)
    assert.deepEqual(page.sure.save(), server.save())
  }
  return { page, server, make, advance, receive, verify, checkpoints }
}

test('30 racers: delayed steering echoes reuse only complete, confirmed states', () => {
  const { page, advance, receive, verify, checkpoints } = grid()
  // Five ticks per frame, with acknowledgements arriving 16 ticks later.
  // A checkpoint at the end of every frame would miss each packet by one.
  for (let t = 0; t < 520; t += 5) {
    receive(Math.max(0, t - 16))
    advance(t + 5, t < 140 ? gas : t < 310 ? turn(-0.3) : turn(0.25))
    verify()
  }
  receive(520)
  page.settle()
  verify()
  assert.deepEqual(checkpoints, [240, 480])
  assert.ok(page.stats.reused > 420, 'confirmed steps should not need two physics passes')
  assert.ok(page.stats.ticks < 660)
})

test('30 racers: late turns, turbo, recovery and takeover do not promote a stale prediction', () => {
  const { page, advance, receive, verify, checkpoints } = grid()
  function other(t) {
    if (t < 71) return gas
    if (t < 119) return turn(0.3)
    if (t < 166) return turn(-0.7)
    if (t < 216) return coarse(pack({ throttle: 1, turbo: true }))
    if (t < 279) return BOT
    if (t === 279) return coarse(pack({ recover: true }))
    if (t < 352) return REST
    return turn(((t % 5) - 2) / 100)
  }
  for (let t = 0; t < 500; t += 4) {
    const drift = t % 36 === 0 ? 9 : 17
    receive(Math.max(0, t - drift), Math.max(0, t - 14), other)
    advance(t + 4, t < 188 ? gas : turn(-0.15))
    verify()
  }
  receive(500, 500, other)
  page.settle()
  verify()
  assert.deepEqual(checkpoints, [240, 480])
  assert.ok(page.stats.again > 4)
  assert.ok(page.stats.reused > 20)
})

test('server load invalidates all speculative frames, including a paused screen', () => {
  const { page, make } = grid(10)
  // All other commands are known. The last twelve frames await an echo.
  page.learn(1, 64, [[0, gas]])
  for (let t = 4; t <= 64; t += 4) page.advance(t, 4 / HZ, gas)
  // Replace an uninterrupted drive by a state on another line.
  const server = make()
  const steer = turn(0.7)
  for (let t = 0; t < 16; t++) server.step([unpack(steer), unpack(gas)])
  page.load(server.save())
  page.learn(0, 64, [
    [0, steer],
    [16, gas],
  ])
  while (server.tick < 64) server.step([unpack(gas), unpack(gas)])
  page.advance(64, 1 / 60, gas)
  assert.deepEqual(page.sure.save(), server.save())
  assert.deepEqual(page.ahead.save(), server.save())
  assert.equal(page.stats.reused, 0)
})

test('small changes of the wheel do not restart prediction on every packet', () => {
  const { page, advance, receive, verify } = grid(8)
  const steer = t => turn(((Math.floor(t / 4) % 24) - 12) / 125)
  for (let t = 0; t < 240; t += 4) {
    const end = Math.max(0, t - 8)
    receive(end, end, steer)
    advance(t + 4, gas)
  }
  receive(240, 240, steer)
  page.settle()
  verify()
  assert.ok(page.stats.again > 5 && page.stats.again < 20, 'corrections in 60 frames')
})
