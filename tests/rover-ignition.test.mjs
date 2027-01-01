import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ignition } from '../web/rover-pack/sound/ignition.mjs'
import { AT } from '../web/rover-pack/sound/layout.mjs'
import { ENGINES } from '../web/rover-pack/sound/engines.mjs'
test('A stationary electric display does not allocate an engine', () => {
  for (const build of [null, {}, { engine: 'electric', stage: 3 }, { engine: 'unknown' }])
    assert.equal(ignition(build), null)
})
test('Every combustion setup starts once, lifts only once and settles on its own rated idle', () => {
  const peaks = new Set()
  for (const engine of Object.keys(ENGINES).filter(k => k !== 'electric'))
    for (let stage = 0; stage < 4; stage++) {
      const build = { engine, stage }
      const { voice, curve, hz } = ignition(build)
      const rpm = curve.filter((_, i) => i % AT.AIM === AT.A_REV).map(r => r * 60)
      const crank = curve.filter((_, i) => i % AT.AIM === AT.A_CRANK)
      const idle = voice.rpm,
        peak = Math.max(...rpm),
        at = rpm.indexOf(peak)
      assert.ok(crank[0] && crank.indexOf(0) < at)
      assert.ok(crank.slice(crank.indexOf(0)).every(x => !x))
      assert.ok(curve.every(Number.isFinite))
      assert.ok(peak > idle * 2 && peak < ENGINES[engine].top * 0.7, engine + ' ' + peak)
      assert.ok(at > 0.4 * hz && at < 1.8 * hz)
      assert.ok(
        rpm.slice(at + 1).every((r, k) => r <= rpm[at + k] + 1),
        engine,
      )
      assert.ok(Math.abs(rpm.at(-1) - idle) < 0.01)
      assert.equal(voice.starter, 0)
      assert.equal(voice.load, 0)
      assert.equal(voice.overrun, 0)
      const warm = ignition(build, null, true)
      assert.equal(warm.curve.length, AT.AIM)
      assert.equal(warm.voice.rpm, idle)
      if (!stage) peaks.add(Math.round(peak))
    }
  assert.equal(peaks.size, 6)
})

import { readFileSync } from 'node:fs'
import { Exhaust } from '../web/rover-pack/sound/exhaust.mjs'
import { engineOf } from '../web/rover-pack/sound/engines.mjs'
import { keyTrack } from '../web/rover-pack/sound/ignition.mjs'
import { releasePath, VERSION } from '../web/rover-pack/version.mjs'
import { Reflections } from '../web/rover-pack/files/room.js'
import { laboratory } from '../web/rover-pack/sound/locations.mjs'
test('The shipping engine table is bounded, soft at idle and smooth while accelerating on 44.1 and 48 kHz devices', () => {
  const file = name => readFileSync(new URL('../web/rover-pack/files/' + name, import.meta.url))
  const bytes = Uint8Array.from(file('exhaust.wav'))
  assert.ok(bytes.byteLength <= 100 * 1024)
  const bank = Exhaust.read(bytes.buffer)
  assert.equal(bank.length, 49152)
  bytes[8] = 0
  assert.equal(Exhaust.read(bytes.buffer), null)
  const starts = new Set()
  for (const engine of [...Exhaust.names, 'electric']) {
    const path = keyTrack(engine)
    if (engine !== 'electric') {
      assert.equal(releasePath(path), path + '?v=' + VERSION)
      const raw = file(path.slice(5))
      assert.ok(raw.length < 100 * 1024)
      starts.add(raw.subarray(19000, 19032).toString('hex'))
    }
    for (const rate of [44100, 48000]) {
      const mix = new Exhaust(rate)
      mix.fit(engine)
      const output = new Float32Array(AT.QUANTUM),
        aim = new Float32Array(AT.AIM)
      const top = engineOf({ engine }).top / 60
      aim[AT.A_ON] = aim[AT.A_GAIN] = 1
      aim[AT.A_REV] = 0.11 * top
      mix.mix(bank, output, 0, aim, 0, AT, top)
      assert.ok(output.every(n => n === 0))
      aim[AT.A_AIR] = aim[AT.A_LOAD] = 1
      let peak = 0,
        power = 0,
        previous = 0,
        jump = 0
      for (let block = 0; block < 400; block++) {
        output.fill(0)
        aim[AT.A_REV] = (0.18 + (0.78 * block) / 400) * top
        mix.mix(bank, output, 0, aim, 0, AT, top)
        for (const x of output) {
          jump = Math.max(jump, Math.abs(previous - x))
          previous = x
          peak = Math.max(peak, Math.abs(x))
          power += x * x
        }
      }
      if (engine === 'electric') assert.equal(peak, 0)
      else {
        assert.ok(peak > 0.08 && peak < 0.62, engine + ' peak ' + peak)
        assert.ok(power / 400 / 128 > 0.002, engine + ' too quiet')
        assert.ok(jump < 0.38, engine + ' discontinuity ' + jump)
      }
    }
  }
  assert.equal(starts.size, 6)
})
test('A garage rev returns from the doors after the short sidewall response', () => {
  for (const rate of [44100, 48000]) {
    const run = room => {
      const dsp = new Reflections(rate)
      const a = new Float32Array(128),
        l = a.slice(),
        r = a.slice()
      a[0] = 1
      dsp.set(laboratory(room))
      let doors = 0,
        tail = 0
      for (let block = 0; block < rate / 128; block++) {
        dsp.render(a, a, l, r)
        a[0] = 0
        for (let j = 0; j < 128; j++) {
          const seconds = (block * 128 + j) / rate
          if (seconds > 0.05 && seconds < 0.081) doors += (l[j] - r[j]) ** 2
          if (seconds > 0.2 && seconds < 0.4) tail += l[j] ** 2 + r[j] ** 2
        }
      }
      return { doors, tail }
    }
    const room = run('garage'),
      street = run('open')
    assert.ok(room.doors > street.doors * 2)
    assert.ok(room.tail > street.tail * 10)
  }
})
