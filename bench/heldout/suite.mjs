// Use fround for every non-exact binary32 operation. The input bounds keep
// every integer in the wallet exactly representable by a JavaScript number.
export const names = [
  'Sort draw layers',
  'Find a cheap route',
  'Count contacts',
  'Follow a target',
  'Blend sprites',
  'Limit rewards',
  'Cast row shadows',
  'Measure a streak',
  'Project a camera',
  'Scan a heat map',
  'Pick opponents',
  'Total a wallet',
]
export function suite() {
  const a = new Int32Array(16384),
    b = new Int32Array(16384),
    c = new Int32Array(16384)
  const x = new Float32Array(16384),
    y = new Float32Array(16384),
    z = new Float32Array(16384)
  const t = new Uint8Array(16384),
    round = Math.fround
  return {
    arrays: { a, x, y, t, b, c, z },
    task0() {
      c.fill(0, 0, 16)
      for (let i = 0; i < t.length; i++) c[t[i] & 15]++
      let start = 0
      for (let k = 0; k < 16; k++) {
        const count = c[k]
        c[k] = start
        start += count
      }
      for (let i = 0; i < t.length; i++) b[c[t[i] & 15]++] = a[i]
      return b[0] ^ b[1234] ^ b[16383]
    },
    task1() {
      for (let i = 0; i < 128; i++) b[i] = a[i] & 255
      for (let row = 1; row < 128; row++) {
        for (let col = 0; col < 128; col++) {
          const i = row * 128 + col,
            up = i - 128
          b[i] = (a[i] & 255) + Math.min(b[up - Number(col > 0)], b[up], b[up + Number(col < 127)])
        }
      }
      let best = b[16256]
      for (let i = 16257; i < 16384; i++) best = Math.min(best, b[i])
      return best
    },
    task2() {
      let contacts = 0
      for (let i = 0; i < 192; i++) {
        const px = a[i] & 1023,
          py = (a[i] >>> 10) & 1023,
          radius = 16 + t[i]
        for (let j = i + 1; j < 192; j++) {
          const dx = (a[j] & 1023) - px,
            dy = ((a[j] >>> 10) & 1023) - py,
            limit = radius + t[j]
          if (dx * dx + dy * dy <= limit * limit) contacts++
        }
      }
      return contacts
    },
    task3() {
      let estimate = 0
      for (let i = 0; i < x.length; i++) {
        const delta = round(x[i] - y[i])
        estimate = round(estimate + round(round(delta - estimate) * 0.0625))
        z[i] = estimate
      }
      return estimate
    },
    task4() {
      for (let i = 0; i < a.length; i++) {
        const k = t[i] & 15,
          back = 16 - k
        const rb = ((a[i] & 0xff00ff) * k + 0x200080 * back) >>> 4
        const g = ((a[i] & 0x00ff00) * k + 0x004000 * back) >>> 4
        b[i] = (rb & 0xff00ff) | (g & 0x00ff00)
      }
      return b[3] ^ b[8191]
    },
    task5() {
      b.fill(0, 0, 1024)
      let granted = 0
      for (let i = 0; i < a.length; i++) {
        const target = a[i] & 1023
        if (i >= b[target]) {
          granted++
          b[target] = i + 16 + t[i] * 3
        }
      }
      return granted
    },
    task6() {
      for (let row = 0; row < 128; row++) {
        let horizon = 0
        for (let col = 0; col < 128; col++) {
          const i = row * 128 + col
          horizon = Math.max(x[i], round(horizon - 0.375))
          z[i] = horizon - x[i]
        }
      }
      return round(z[400] + z[16000])
    },
    task7() {
      let best = 0,
        streak = 0,
        previous = 0
      for (let i = 0; i < t.length; i++) {
        const power = t[i]
        streak = power === 0 ? 0 : power < previous ? 1 : streak + 1
        previous = power
        best = Math.max(streak, best)
      }
      return best
    },
    task8() {
      const ux = round(x[13] * 0.015625),
        uy = round(y[31] * 0.015625),
        cx = x[9],
        cy = y[7]
      for (let i = 0; i < x.length; i++) {
        z[i] = round(round(x[i] - cx) * ux) + round(round(y[i] - cy) * uy)
      }
      return round(z[512] + z[4095])
    },
    task9() {
      for (let row = 0; row < 128; row++) {
        let sum = 0
        for (let col = 0; col < 128; col++) {
          const i = row * 128 + col
          sum += a[i] & 255
          b[i] = sum + (row === 0 ? 0 : b[i - 128])
        }
      }
      let peak = 0
      for (let row = 8; row < 128; row++)
        for (let col = 8; col < 128; col++) {
          const i = row * 128 + col
          peak = Math.max(peak, b[i] - b[i - 8] - b[i - 1024] + b[i - 1032])
        }
      return peak
    },
    task10() {
      b.fill(-1, 0, 16)
      for (let i = 0; i < a.length; i++) {
        const value = a[i]
        if (value > b[15]) {
          let j = 15
          while (j > 0 && b[j - 1] < value) {
            b[j] = b[j - 1]
            j--
          }
          b[j] = value
        }
      }
      return b[0] - b[15]
    },
    task11() {
      let total = 0
      for (let i = 0; i < a.length; i++) total += a[i] * ((t[i] & 15) + 1)
      return Math.floor(total / 4294967296) ^ (total | 0)
    },
  }
}
