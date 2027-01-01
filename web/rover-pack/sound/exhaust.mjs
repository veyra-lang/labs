// A pair of real, phase-closed pressure beds for each engine. Combustion
// timing, gear, load, boost and mechanical faults still come from the crank.
// Kept self-contained: make.mjs also embeds this in the real-time processor.
export class Exhaust {
  static crop(x) {
    return x < 0 ? 0 : x > 1 ? 1 : x
  }
  static names = ['petrol', 'diesel', 'v6', 'v8', 'v10', 'v12']
  static read(bytes) {
    if (bytes.byteLength !== 44 + 6 * 2 * 4096 * 2) return null
    const v = new DataView(bytes)
    if (
      v.getUint32(0) !== 0x52494646 ||
      v.getUint32(8) !== 0x57415645 ||
      v.getUint32(36) !== 0x64617461 ||
      v.getUint16(20, true) !== 1 ||
      v.getUint16(22, true) !== 1 ||
      v.getUint32(24, true) !== 16000 ||
      v.getUint16(34, true) !== 16 ||
      v.getUint32(40, true) !== bytes.byteLength - 44
    )
      return null
    return new Int16Array(bytes, 44)
  }
  constructor(rate) {
    this.step = 16000 / rate
    this.ease = 1 - Math.exp(-1 / (rate * 0.018))
    this.fit(null)
  }
  fit(name) {
    this.base = Exhaust.names.indexOf(name) * 8192
    this.a = this.b = this.drive = this.level = this.speed = this.blend = 0
  }
  // One featured engine per listener. Same cost in a duel and a 201-rover grid.
  mix(data, out, offset, aim, k, at, top) {
    if (!data || this.base < 0 || !(top > 0)) return
    const crop = Exhaust.crop
    const speed = crop(aim[k + at.A_REV] / top)
    const air = crop(aim[k + at.A_AIR]),
      load = crop(aim[k + at.A_LOAD])
    const over = crop(aim[k + at.A_OVER]),
      spool = crop(aim[k + at.A_SURGE])
    const on = aim[k + at.A_ON] > 0 && aim[k + at.A_CRANK] <= 0
    const level = on ? crop(aim[k + at.A_GAIN]) * (1 - 0.76 * crop(aim[k + at.A_CUT])) : 0
    const want =
      level *
      crop(air * 0.4 + load * 0.62 + over * 0.15 + spool * 0.22) *
      crop((speed - 0.06) * 3.75)
    const mix = crop((speed - 0.38) * 2.6)
    const goal = mix * mix * (3 - 2 * mix)
    const s = this.step,
      e = this.ease
    let a = this.a,
      b = this.b,
      drive = this.drive,
      blend = this.blend,
      rpm = this.speed
    const first = this.base,
      second = first + 4096
    for (let i = offset; i < offset + at.QUANTUM; i++) {
      drive += (want - drive) * e
      rpm += (speed - rpm) * e
      blend += (goal - blend) * e
      const lo = a | 0,
        hi = b | 0
      const x = data[first + lo] + (data[first + ((lo + 1) & 4095)] - data[first + lo]) * (a - lo)
      const y =
        data[second + hi] + (data[second + ((hi + 1) & 4095)] - data[second + hi]) * (b - hi)
      const low = 1 - blend
      const note = x * low * (1 + 0.43 * blend) + y * blend * (1 + 0.43 * low)
      out[i] = out[i] * (1 - drive * 0.29) + note * (0.53 / 32768) * drive
      a += s * Math.min(1.79, 0.48 + 1.39 * rpm)
      b += s * (0.23 + 1.0 * rpm)
      if (a >= 4096) a -= 4096
      if (b >= 4096) b -= 4096
    }
    this.drive = drive
    this.blend = blend
    this.speed = rpm
    this.a = a
    this.b = b
  }
}
