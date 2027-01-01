// Offline engine and road effects for a clip. This is a private signal
// generated from the camera target, never the game mixer or a microphone.
import { releasePath } from '../version.mjs'
import { AT } from '../sound/layout.mjs'
import { aim, crank } from '../sound/crank.mjs'
import { contact, footprint } from '../sound/road.mjs'
import { bearing } from '../sound/spatial.mjs'
import { Exhaust } from '../sound/exhaust.mjs'
import { recordings } from '../sound/recordings.mjs'
import { offlineRack } from '../sound/offline.mjs'
import { soundMap, roomState } from '../sound/locations.mjs'
import { Reflections } from '../files/room.js'
export const SAMPLE_RATE = 48000
const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
const turn = Math.PI * 2
function fallback() {
  let phase = 0,
    wheel = 0,
    hiss = 0,
    noise = 7,
    smooth = 0,
    body = 0,
    bang = 0
  let pace = 0,
    cross = 0,
    air = 0,
    impact = 0,
    last = -1,
    fade = 0
  return function frame({ car, engine, focus }, count, end) {
    const data = new Float32Array(count)
    const electric = engine === 'electric'
    const speed = clamp(Math.abs(car.speed || 0) / 16, 0, 1.2)
    const load = clamp(Math.abs(car.throttle ?? 0.35), 0, 1)
    const rpm = car.rpm > 100 && car.rpm < 20000 ? car.rpm / 60 : null
    const wanted = electric
      ? 68 + speed * 450
      : (rpm ?? (engine === 'diesel' ? 20 : 28) + speed * 76)
    const buzz = car.boost > 0 ? 1 : 0
    const slip = clamp(Math.abs(car.yawRate || 0) * speed - 0.44, 0, 1)
    const gain = 0.044 + speed * 0.065 + load * 0.032
    if (last === focus && car.bump > impact + 0.32) bang = Math.min(1, car.bump)
    if (last !== focus) pace = wanted
    last = focus
    impact = car.bump || 0
    for (let i = 0; i < count; i++) {
      pace += (wanted - pace) * 0.0013
      cross += (slip - cross) * 0.0011
      air += (buzz - air) * 0.0009
      noise = (Math.imul(noise, 1664525) + 1013904223) >>> 0
      const n = noise / 2147483648 - 1
      smooth += (n - smooth) * 0.18
      body += (n - body) * 0.028
      phase = (phase + (turn * pace) / SAMPLE_RATE) % turn
      wheel = (wheel + (turn * (680 + speed * 210)) / SAMPLE_RATE) % turn
      hiss = (hiss + (turn * (900 + air * 740)) / SAMPLE_RATE) % turn
      const motor = electric
        ? (0.72 * Math.sin(phase) + 0.23 * Math.sin(phase * 2)) * gain
        : (Math.sin(phase) + 0.48 * Math.sin(2 * phase) + 0.28 * Math.sin(phase * 4)) * gain
      const tire = (0.7 * Math.sin(wheel) + n * 0.4) * cross * 0.055
      const road = smooth * speed * 0.19 + body * (0.12 + speed * 0.28)
      const jet = air * (smooth * 0.15 + Math.sin(hiss) * 0.033)
      const thud = bang * (body * 2.1 + n * 0.14)
      bang *= 0.9992
      fade = Math.min(1, fade + 0.002)
      const ramp = end ? Math.min(1, (count - i) / 420) : fade
      data[i] = clamp((motor + tire + road + jet + thud) * ramp, -0.93, 0.93)
    }
    return data
  }
}

// The fetched asset is the same versioned local program loaded by the
// motors worklet. Keep a deterministic, synthesised fallback for old caches.
export async function prepareTrack(signal) {
  let module
  try {
    const name = 'pack/motors.wasm'
    const response = await fetch(globalThis.RoverFiles?.[name] ?? releasePath(name), { signal })
    if (response.ok) module = await WebAssembly.compile(await response.arrayBuffer())
  } catch (error) {
    if (signal?.aborted) throw error
  }
  return engineTrack(module, module ? await recordings() : null)
}

const step = AT.QUANTUM
const limit = x =>
  Math.abs(x) > 0.68 ? Math.sign(x) * (0.68 + 0.28 * Math.tanh((Math.abs(x) - 0.68) / 0.28)) : x
function voice(rack, slot, bank = null) {
  const colour = bank ? new Exhaust(SAMPLE_RATE) : null
  const where = {
    gain: 1,
    far: 2,
    ground: 0.0006,
    spin: 0,
    burn: 0,
    lite: slot,
    patch: footprint(),
  }
  const source = {}
  let low = 0,
    dark = 0,
    dust = 0,
    dc = 0,
    lastL = 0,
    lastR = 0,
    releaseL = 0,
    releaseR = 0,
    angle = null
  let index = -1,
    motor = null,
    build = null,
    impulse = 0,
    previous = 0
  let left = 0,
    right = 0,
    start = 0,
    noise = 8117,
    thump = 0
  return {
    get index() {
      return index
    },
    mix(frame, driver, ear, room, seconds, l, r) {
      const car = driver === frame.focus ? frame.car : frame.cars?.[driver]
      // Never truncate a non-zero waveform on a hard cut, or when the
      // nearest rival swaps. Let the previous sample decay under the attack.
      if (!car || driver !== index) {
        releaseL += lastL
        releaseR += lastR
        lastL = lastR = left = right = low = dark = dust = dc = 0
      }
      if (!car) {
        index = -1
        for (let i = 0; i < step; i++) {
          l[i] += releaseL
          r[i] += releaseR
          releaseL *= 0.984
          releaseR *= 0.984
        }
        return
      }
      const changed = driver !== index
      if (changed) {
        index = driver
        build = frame.players?.[index]?.loadout?.build ?? { engine: frame.engine }
        motor = crank(build)
        colour?.fit(build.engine)
        previous = car.bump || 0
        where.patch = footprint()
        impulse = thump = start = where.spin = 0
      }
      if (car.bump > previous + 0.23) impulse = Math.min(1, car.bump)
      previous = car.bump || 0
      const b = bearing(
        ear,
        car,
        car.x || 0,
        (car.y || 0) + 0.23,
        car.z || 0,
        slot ? 0.68 : 1.23,
        source,
      )
      const pan = clamp(b.pan, -0.97, 0.97)
      let gate = b.gain
      if (!slot) gate = Math.max(0.16, gate)
      if (slot && Number.isFinite(car.s))
        gate *= 1 - 0.32 * Math.abs(room.here.cover - room.map.coverAt(car.s))
      const targetLeft = Math.sqrt(0.5 * (1 - pan)) * gate,
        targetRight = Math.sqrt(0.5 * (1 + pan)) * gate
      const dt = step / SAMPLE_RATE
      const range = clamp(b.distance, 0.15, 28)
      const cut = changed || angle !== frame.angle
      // Do not turn a camera cut or a bouncing chase camera into a Doppler
      // spike. Keep path changes within the speed of a passing rover.
      angle = frame.angle
      if (changed) where.far = range
      else if (!cut) where.far += clamp((range - where.far) * 0.092, -dt * 22, dt * 22)
      const flat = Math.hypot((car.x || 0) - ear.x, (car.z || 0) - ear.z)
      const tall = clamp(ear.y - (car.y || 0), 0.4, 6)
      const bounce = (Math.hypot(flat, tall + 0.3) - Math.hypot(flat, tall - 0.3)) / 343
      where.ground += (bounce - where.ground) * 0.08
      where.burn = car.boost > 0 && build.turbine ? 1 : 0
      where.spin += (where.burn - where.spin) * (where.burn ? 0.035 : 0.004)
      contact(
        where.patch,
        car,
        frame.weather,
        frame.time ?? seconds,
        frame.players?.[index]?.loadout?.tires ?? 0,
        dt,
      )
      where.patch.speed *= b.pitch
      aim(rack.aims, slot, AT, motor.step(dt, car), where)
      if (changed) rack.fit(slot, build)
      rack.lib.render(slot)
      colour?.mix(bank, rack.out, slot * step, rack.aims, slot * AT.AIM, AT, motor.engine.top / 60)
      // Match the distance-dependent air absorption of the live mixer.
      const high = 1 - Math.exp((-turn * clamp(b.hz, 1600, 11000)) / SAMPLE_RATE)
      const offset = slot * step
      for (let i = 0; i < step; i++) {
        left += (targetLeft - left) * 0.0019
        right += (targetRight - right) * 0.0019
        noise = (Math.imul(noise, 1664525) + 1013904223) >>> 0
        const fresh = noise / 2147483648 - 1
        thump += (fresh - thump) * 0.053
        const body = impulse * (thump * 1.12 + fresh * 0.073)
        impulse *= 0.99921
        start = Math.min(1, start + 0.002)
        // Road contact is a separate, lower bus in the game. In a clip
        // it should leave room for the firing cadence and the gear change.
        dust += 0.49 * (rack.contact[offset + i] - dust)
        const raw = rack.out[offset + i] * 0.96 + dust * 0.47 + body * 0.78
        dc += 0.003 * (raw - dc)
        low += high * (raw - dc - low)
        dark += 0.31 * (low - dark)
        const value = (0.53 * low + 0.47 * dark) * start
        lastL = value * left
        lastR = value * right
        l[i] += lastL + releaseL
        r[i] += lastR + releaseR
        releaseL *= 0.984
        releaseR *= 0.984
      }
    },
  }
}

function nearest(frame, ear, previous) {
  let id = -1,
    best = 18 * 18
  for (let i = 0; i < (frame.cars?.length ?? 0); i++) {
    const c = frame.cars[i]
    if (i === frame.focus || c.out || (c.finished > 0 && frame.time - c.finished > 4)) continue
    const d =
      ((c.x - ear.x) ** 2 + (c.y - ear.y) ** 2 + (c.z - ear.z) ** 2) * (i === previous ? 0.65 : 1)
    if (d < best) {
      id = i
      best = d
    }
  }
  return id
}

/** Stereo, planar Float32. Retain the unused part of every 128-sample
 * quantum across video frames, including 24 fps and variable-rate capture. */
export function engineTrack(module, bank = null) {
  const rack = module ? offlineRack(module, SAMPLE_RATE) : null
  const main = rack ? voice(rack, 0, bank) : null
  const rival = rack ? voice(rack, 1) : null
  const simple = rack ? null : fallback()
  const echo = new Reflections(SAMPLE_RATE)
  const left = new Float32Array(step),
    right = left.slice(),
    wetL = left.slice(),
    wetR = left.slice()
  let at = step,
    played = 0,
    first = true,
    room = null
  const ear = { x: 0, y: 0, z: 0 }
  return (frame, count, end) => {
    if (!room || room.track !== frame.track)
      room = { track: frame.track, map: soundMap(frame.track), here: roomState() }
    const m = frame.matrix
    const c = frame.car
    const x = m?.[12] ?? (c.x || 0),
      y = m?.[13] ?? (c.y || 0) + 1.2,
      z = m?.[14] ?? (c.z || 0) + 2.1
    const hz = SAMPLE_RATE / Math.max(1, count)
    ear.vx = first ? 0 : clamp((x - ear.x) * hz, -28, 28)
    ear.vy = first ? 0 : clamp((y - ear.y) * hz, -16, 16)
    ear.vz = first ? 0 : clamp((z - ear.z) * hz, -28, 28)
    ear.x = x
    ear.y = y
    ear.z = z
    ear.matrix = m
    first = false
    room.map.sample(c, ear, room.here, frame.zone)
    echo.set(room.here)
    const other = rival ? nearest(frame, ear, rival.index) : -1
    const out = new Float32Array(count * 2)
    for (let i = 0; i < count; i++, at++, played++) {
      if (at === step) {
        if (main) {
          left.fill(0)
          right.fill(0)
          main.mix(frame, frame.focus, ear, room, played / SAMPLE_RATE, left, right)
          rival.mix(frame, other, ear, room, played / SAMPLE_RATE, left, right)
        } else {
          const mono = simple(frame, step, false)
          left.set(mono)
          right.set(mono)
        }
        echo.render(left, right, wetL, wetR)
        at = 0
      }
      const ramp = Math.min(1, played / 310, end ? (count - i - 1) / 420 : 1)
      out[i] = limit(left[at] + wetL[at]) * ramp
      out[i + count] = limit(right[at] + wetR[at]) * ramp
    }
    return out
  }
}
