// A private instance for offline samples, independent of the music bus,
// microphone and the real-time worklet. It uses the same specs and WASM.
import { AT, MAP } from './layout.mjs'
import { spec } from './engines.mjs'

export function offlineRack(module, rate) {
  const lib = new WebAssembly.Instance(module, {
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
  }
}
