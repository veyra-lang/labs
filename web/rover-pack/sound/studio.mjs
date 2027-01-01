// Motors without a browser: the same program, as fast as the machine can.
// For the tests and for measuring.
import fs from 'node:fs'
import { AT, MAP } from './layout.mjs'
import { spec } from './engines.mjs'

export function studio(rate = 48000, file = new URL('../files/motors.wasm', import.meta.url)) {
  const lib = new WebAssembly.Instance(new WebAssembly.Module(fs.readFileSync(file)), {
    math: Math,
  }).exports
  lib.begin(rate)
  const heap = lib.memory.buffer
  const aims = new Float32Array(heap, MAP.aim, AT.V * AT.AIM)
  const specs = new Float32Array(heap, MAP.spec, AT.V * AT.SPEC)
  const out = new Float32Array(heap, MAP.out, AT.V * AT.QUANTUM)
  return {
    lib,
    aims,
    specs,
    out,
    contact: new Float32Array(heap, MAP.contact, AT.V * AT.QUANTUM),
    rate,
    fit(v, build, change) {
      const s = spec(build, AT, rate)
      change?.(s.spec, AT)
      specs.set(s.spec, v * AT.SPEC)
      s.seats.forEach((x, k) => lib.seat(v, k, ...x))
      s.rings.forEach((x, k) => lib.ring(v, k, ...x))
      lib.clear(v)
    },
    /** seconds of voice v; each(t) runs 60 times a second and sets the aims. */
    take(v, seconds, each) {
      const all = new Float32Array(Math.ceil((seconds * rate) / 128) * 128)
      let next = 0
      for (let i = 0; i < all.length; i += 128) {
        while (i / rate >= next) {
          each(next)
          next += 1 / 60
        }
        lib.render(v)
        all.set(out.subarray(v * 128, v * 128 + 128), i)
      }
      return all
    },
  }
}

export function wav(samples, rate = 48000) {
  const b = Buffer.alloc(44 + samples.length * 4)
  b.write('RIFF', 0)
  b.writeUInt32LE(36 + samples.length * 4, 4)
  b.write('WAVEfmt ', 8)
  b.writeUInt32LE(16, 16)
  b.writeUInt16LE(3, 20)
  b.writeUInt16LE(1, 22)
  b.writeUInt32LE(rate, 24)
  b.writeUInt32LE(rate * 4, 28)
  b.writeUInt16LE(4, 32)
  b.writeUInt16LE(32, 34)
  b.write('data', 36)
  b.writeUInt32LE(samples.length * 4, 40)
  samples.forEach((x, i) => b.writeFloatLE(x, 44 + i * 4))
  return b
}

/** Loudness in LUFS, as in ITU-R BS.1770 (one channel, 48 kHz). */
export function loudness(x, rate = 48000) {
  if (rate !== 48000) throw Error('loudness needs 48 kHz')
  const y = new Float64Array(x.length)
  const stages = [
    [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585],
    [1, -2, 1, -1.99004745483398, 0.99007225036621],
  ]
  y.set(x)
  for (const [b0, b1, b2, a1, a2] of stages) {
    let x1 = 0
    let x2 = 0
    let y1 = 0
    let y2 = 0
    for (let i = 0; i < y.length; i++) {
      const v = y[i]
      const w = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
      x2 = x1
      x1 = v
      y2 = y1
      y1 = w
      y[i] = w
    }
  }
  const blocks = []
  for (let i = 0; i + 19200 <= y.length; i += 4800) {
    let sum = 0
    for (let k = i; k < i + 19200; k++) sum += y[k] * y[k]
    blocks.push(sum / 19200)
  }
  const mean = list => list.reduce((a, b) => a + b, 0) / list.length
  const loud = blocks.filter(p => p > 10 ** -6.93)
  if (!loud.length) return -Infinity
  const gate = mean(loud) / 10
  return -0.691 + 10 * Math.log10(mean(loud.filter(p => p > gate)))
}
