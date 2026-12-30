// The continuous part follows speed and pressure. Only a change of state
// starts a short recorded sound. Repainting a frame never repeats a hit.
import { snowTakes } from './snow-takes.mjs'

export function snowAudio() {
  let context, bus, air, base, ring, windGain, edgeGain, ringGain, tone, side, deepGain
  let enabled = false,
    sounding = false,
    done = false
  let last = -1,
    lastSpeed = 0,
    lastPressure = 0,
    lastGrip = 0,
    lastEdge = -60
  let running = 0
  const clips = new Map()
  const voices = new Set()
  const clamp = x => Math.max(0, Math.min(1, x))
  function samples(key) {
    if (clips.has(key)) return clips.get(key)
    const src = atob(snowTakes[key])
    const buffer = context.createBuffer(1, src.length, 22050)
    const signal = buffer.getChannelData(0)
    for (let n = 0; n < signal.length; n++) {
      const v = src.charCodeAt(n) - 128
      signal[n] = (Math.sign(v) * Math.expm1((Math.LN2 * 8 * Math.abs(v)) / 127)) / 255
    }
    clips.set(key, buffer)
    return buffer
  }
  function play(key, gain, rate, when) {
    if (voices.size >= 10) return
    const src = context.createBufferSource(),
      level = context.createGain()
    src.buffer = samples(key)
    level.gain.value = gain
    src.playbackRate.value = rate
    src.connect(level).connect(bus)
    voices.add(src)
    src.onended = () => {
      voices.delete(src)
      src.disconnect()
      level.disconnect()
    }
    src.start(when)
  }
  function stopVoices() {
    for (const src of voices) src.stop()
    voices.clear()
  }
  function set(param, value, now, lag = 0.04) {
    param.setTargetAtTime(value, now, lag)
  }
  function volume(target) {
    const node = context.createGain()
    node.gain.value = 0
    node.connect(target)
    return node
  }
  function filter(type, hz, q) {
    const node = context.createBiquadFilter()
    node.type = type
    node.frequency.value = hz
    node.Q.value = q
    return node
  }
  // Two decorrelated strands of wind and a mono contact strip. The air
  // has no pitched oscillator. Ice resonates in a very narrow snow band.
  function bed(channels, seconds, seed) {
    const buffer = context.createBuffer(channels, Math.floor(22050 * seconds), 22050)
    for (let c = 0; c < channels; c++) {
      const a = buffer.getChannelData(c)
      let rough = 0,
        swell = 0
      for (let k = 0; k < a.length; k++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
        const n = seed / 2147483648 - 1
        rough += (n - rough) * 0.084
        swell += (rough - swell) * 0.00068
        a[k] = channels === 1 ? n * (0.54 + Math.abs(rough) * 0.8) : rough * (0.76 + swell * 7)
      }
    }
    const src = context.createBufferSource()
    src.buffer = buffer
    src.loop = true
    src.start()
    return src
  }
  function open() {
    const Audio = globalThis.AudioContext || globalThis.webkitAudioContext
    if (!Audio) return false
    context = new Audio()
    bus = volume(context.destination)
    air = bed(2, 4.773, 4439)
    windGain = volume(bus)
    air
      .connect(filter('highpass', 112, 0.48))
      .connect(filter('lowpass', 740, 0.58))
      .connect(windGain)
    base = bed(1, 3.317, 4703)
    side = context.createStereoPanner?.()
    if (side) side.connect(bus)
    edgeGain = volume(side || bus)
    ringGain = volume(side || bus)
    tone = filter('lowpass', 1600, 0.61)
    ring = filter('bandpass', 2120, 15)
    base
      .connect(filter('highpass', 184, 0.48))
      .connect(tone)
      .connect(edgeGain)
    base.connect(ring).connect(ringGain)
    // Snow on the move, felt more than heard.
    deepGain = volume(bus)
    air.connect(filter('lowpass', 96, 0.8)).connect(deepGain)
    return true
  }
  function pause() {
    last = -1
    // A user may pause between the start gesture and the first paint.
    if (!context || done || (!sounding && running)) return
    sounding = false
    // Keep filters warm across quick retries. Suspend the audio context
    // once the release fades so no muted loops run in the background.
    const now = context.currentTime
    set(bus.gain, 0, now, 0.009)
    set(edgeGain.gain, 0, now, 0.01)
    set(ringGain.gain, 0, now, 0.01)
    set(windGain.gain, 0, now, 0.01)
    set(deepGain.gain, 0, now, 0.01)
    stopVoices()
    clearTimeout(running)
    running = setTimeout(() => {
      running = 0
      if (!sounding && !done && context.state === 'running') context.suspend().catch(() => {})
    }, 140)
  }
  function enable(on) {
    enabled = !!on && !done
    if (!enabled) return pause()
    try {
      if ((!context || context.state === 'closed') && !open()) return
      clearTimeout(running)
      running = 0
      if (context.state !== 'running') context.resume().catch(() => {})
    } catch {
      // Some devices allow a context but fail to allocate a node. Do
      // not leave a partial graph for a later pause or enable gesture.
      if (context && context.state !== 'closed') context.close().catch(() => {})
      context = undefined
      sounding = false
      enabled = false
    }
  }
  function frame({ s }) {
    if (!enabled || !context || done) return
    const now = context.currentTime
    if (!sounding) {
      sounding = true
      clearTimeout(running)
      running = 0
      if (context.state === 'suspended' || context.state === 'interrupted')
        context.resume().catch(() => {})
      set(bus.gain, 0.78, now, 0.025)
    }
    const tick = s.tick
    if (last === tick) return
    const live = last >= 0 && tick > last && tick - last <= 8
    if (!live) {
      stopVoices()
      lastEdge = tick - 30
    }
    const v = clamp(s.speed / 27.5)
    const grip = s.traction
    const airborne = s.height > 0
    const braking = s.previousKey & 8
    const pressure = clamp(
      0.64 * Math.abs(s.lean) + 1.22 * Math.abs(s.lean * 0.9 - s.turn) + (braking ? 0.58 : 0),
    )
    const contact = airborne || !tick ? 0 : s.impact > 24 ? 0.2 : 1
    const weight = contact * (0.12 + v) * (0.49 + pressure)
    const ice = grip === 2,
      deep = grip === 1
    const breeze = 0.029 + v * v * 0.55 + (airborne ? 0.132 : 0) + s.boost * 0.0014
    set(windGain.gain, breeze * (1 - s.crouch * 0.22), now, 0.104)
    set(air.playbackRate, 0.78 + v * 0.41, now, 0.14)
    set(base.playbackRate, 0.66 + 0.44 * v + 0.067 * pressure, now)
    set(edgeGain.gain, weight * (deep ? 0.27 : ice ? 0.112 : 0.148), now, airborne ? 0.009 : 0.035)
    set(tone.frequency, (ice ? 2680 : deep ? 610 : 1190) * (0.75 + v + 0.56 * pressure), now)
    set(ringGain.gain, ice ? weight * (0.24 + pressure * 0.59) : 0, now, 0.016)
    set(ring.frequency, 1240 + 1010 * v + 480 * pressure, now, 0.038)
    if (side) set(side.pan, s.turn * 0.39, now, 0.042)
    if (live) {
      const bend = 0.97 + (Math.imul(tick, 31) & 127) / 1750
      if (s.lastFall > last) {
        play('rattle', 0.57, 0.81 * bend, now)
        play('press', 0.46, 0.71 * bend, now + 0.017)
      } else if (s.touchDown > last) {
        const force = clamp((tick - s.launch) / 68 + 0.27 * v)
        play(deep ? 'shove' : 'press', 0.32 + 0.31 * force, (0.96 - 0.17 * force) * bend, now)
        play(ice ? 'rattle' : 'tick', 0.13 + 0.15 * force, 1.1 * bend, now + 0.045)
      } else if (s.launch > last) {
        play('tick', 0.28, 1.24 * bend, now)
        play('scrape', 0.19, 1.43 * bend, now)
      } else if (
        contact &&
        tick - lastEdge > 22 &&
        ((grip !== lastGrip && grip) ||
          (lastPressure < 0.54 && pressure >= 0.54) ||
          (lastSpeed - v > 0.09 && s.lastGate <= last))
      ) {
        play(
          deep ? 'shove' : ice ? 'edge' : 'scrape',
          (0.15 + 0.35 * pressure) * (0.56 + 0.5 * v),
          (0.81 + 0.31 * v + (ice ? 0.1 : 0)) * bend,
          now,
        )
        lastEdge = tick
      }
      if (s.lastGate > last) {
        if (s.missed) play('shove', 0.47, 0.83 * bend, now)
        else {
          play('snap', 0.32, 1.16 * bend, now)
          play('latch', 0.28, 1.41 * bend, now + 0.055)
        }
      }
    }
    last = tick
    lastSpeed = v
    lastGrip = grip
    lastPressure = pressure
  }
  function cue(key, gain, rate) {
    if (enabled && sounding && !done) play(key, gain, rate, context.currentTime)
  }
  function rumble(level) {
    if (enabled && sounding && !done)
      set(deepGain.gain, level * level * 2.4, context.currentTime, 0.12)
  }
  function destroy() {
    if (done) return
    pause()
    done = true
    clearTimeout(running)
    if (context && context.state !== 'closed') {
      air?.stop()
      base?.stop()
      context.close().catch(() => {})
    }
    clips.clear()
  }
  return { enable, frame, pause, cue, rumble, destroy }
}
