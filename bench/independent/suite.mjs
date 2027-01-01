export const names = [
  'Dither heights',
  'Local contrast',
  'Energy by channel',
  'Compact visible IDs',
  'Flood a room',
  'Rising sequence',
  'Assign points',
  'Overlapping boxes',
  'Audio correlation',
  'Envelope follower',
  'Smooth a curve',
  'Rotate points',
  'Matrix product',
  'Connected components',
  'Quoted fields',
  'Changed bits',
]

export function suite() {
  const ints = () => new Int32Array(16384)
  const reals = () => new Float32Array(16384)
  const planes = {
    a: ints(),
    e: ints(),
    x: reals(),
    y: reals(),
    t: new Uint8Array(16384),
    b: ints(),
    c: ints(),
    z: reals(),
  }
  const { a, e, x, y, t, b, c, z } = planes
  const f = Math.fround
  function visit(cell, d, tail) {
    if (!b[cell] && t[cell] & 7) {
      b[cell] = d
      c[tail++] = cell
    }
    return tail
  }
  function root(node) {
    while (b[node] !== node) {
      b[node] = b[b[node]]
      node = b[node]
    }
    return node
  }
  const cosine = f(0.6),
    sine = f(0.8)
  const tasks = [
    function dither() {
      for (let i = 0; i < 16384; i++) b[i] = Math.min(255, (a[i] + 16384 + (t[i] & 127)) >> 7)
      return b[0] + b[767] + b[16383]
    },
    function contrast() {
      for (let row = 1; row < 127; row++)
        for (let col = 1; col < 127; col++) {
          const p = row * 128 + col
          const hi = Math.max(a[p], a[p - 1], a[p + 1], a[p - 128], a[p + 128])
          const lo = Math.min(a[p], a[p - 1], a[p + 1], a[p - 128], a[p + 128])
          b[p] = hi - lo
        }
      return b[129] ^ b[529] ^ b[16254]
    },
    function channel() {
      b.fill(0, 0, 64)
      c.fill(0, 0, 64)
      for (let i = 0; i < 16384; i++) {
        const slot = t[i] >> 2
        b[slot] += a[i]
        c[slot]++
      }
      return b[3] ^ b[57] ^ c[31]
    },
    function compact() {
      let count = 0
      for (let i = 0; i < 16384; i++)
        if (a[i] >= 0 && t[i] < 128) {
          b[count] = i
          c[count] = e[i]
          count++
        }
      return count
    },
    function flood() {
      b.fill(0, 0, 9216)
      c[0] = 0
      b[0] = 1
      let head = 0,
        tail = 1
      while (head < tail) {
        const cell = c[head++],
          d = b[cell] + 1,
          col = cell % 96
        if (col > 0) tail = visit(cell - 1, d, tail)
        if (col < 95) tail = visit(cell + 1, d, tail)
        if (cell >= 96) tail = visit(cell - 96, d, tail)
        if (cell < 9120) tail = visit(cell + 96, d, tail)
      }
      return tail + b[9215]
    },
    function tails() {
      let length = 0
      for (let i = 0; i < 16384; i++) {
        const key = a[i]
        let low = 0,
          high = length
        while (low < high) {
          const mid = (low + high) >> 1
          if (b[mid] < key) low = mid + 1
          else high = mid
        }
        b[low] = key
        if (low === length) length++
      }
      return length
    },
    function assign() {
      for (let i = 0; i < 2048; i++) {
        let best = 4096,
          chosen = 0
        for (let j = 0; j < 16; j++) {
          const dx = f(x[i] - x[j + 2048]),
            dy = f(y[i] - y[j + 2048])
          const d = f(f(dx * dx) + f(dy * dy))
          if (d < best) {
            best = d
            chosen = j
          }
        }
        b[i] = chosen
        z[i] = best
      }
      return b[15] + b[2047]
    },
    function boxes() {
      let count = 0
      for (let i = 0; i < 160; i++)
        for (let j = i + 1; j < 160; j++) {
          const span = t[i] + t[j]
          if (Math.abs(a[i] - a[j]) <= 128 + span && Math.abs(e[i] - e[j]) <= 64 + span) count++
        }
      return count
    },
    function correlation() {
      // Each product is at most 2^28 in magnitude, each sum at most 2^39.
      for (let lag = 0; lag < 8; lag++) {
        let sum = 0
        for (let i = 0; i < 2048; i++) sum += a[i] * e[i + lag]
        b[lag] = sum | 0
        c[lag] = Math.floor(sum / 4294967296)
      }
      return b[1] ^ c[5]
    },
    function envelope() {
      let level = 0
      for (let i = 0; i < 16384; i++) {
        const value = Math.abs(f(x[i] - y[i]))
        const speed = value > level ? 0.125 : 0.03125
        level = f(level + f(f(value - level) * speed))
        z[i] = level
      }
      return level
    },
    function smooth() {
      for (let i = 2; i < 16382; i++) {
        let v = f(x[i - 2] + f(x[i - 1] * 4))
        v = f(v + f(x[i] * 6))
        v = f(v + f(x[i + 1] * 4))
        z[i] = f(v + x[i + 2]) * 0.0625
      }
      return f(z[45] + z[16000])
    },
    function rotate() {
      let count = 0
      for (let i = 0; i < 16384; i++) {
        const u = f(x[i] - 16),
          v = f(y[i] - 16)
        z[i] = f(u * sine) + f(v * cosine)
        if (f(f(u * cosine) - f(v * sine)) >= 0) count++
      }
      return count
    },
    function matrix() {
      for (let row = 0; row < 32; row++)
        for (let col = 0; col < 32; col++) {
          let sum = 0
          for (let k = 0; k < 32; k++) sum = f(sum + f(x[row * 32 + k] * y[k * 32 + col]))
          z[row * 32 + col] = sum
        }
      return f(z[0] + z[1023])
    },
    function components() {
      for (let i = 0; i < 4096; i++) b[i] = i
      let groups = 4096
      for (let i = 0; i < 16384; i++) {
        const u = root(a[i] & 4095),
          v = root(e[i] & 4095)
        if (u !== v) {
          b[Math.max(u, v)] = Math.min(u, v)
          groups--
        }
      }
      return groups
    },
    function quotedFields() {
      let quoted = false,
        escaped = false,
        count = 0
      for (let i = 0; i < 16384; i++) {
        const ch = t[i]
        if (escaped) escaped = false
        else if (quoted && ch === 92) escaped = true
        else if (ch === 34) quoted = !quoted
        else if (!quoted && ch === 44) b[count++] = i
      }
      return count
    },
    function bitChanges() {
      let sum = 0
      for (let i = 0; i < 16384; i++) {
        let v = a[i] ^ e[i]
        v -= (v >>> 1) & 0x55555555
        v = (v & 0x33333333) + ((v >>> 2) & 0x33333333)
        const n = Math.imul((v + (v >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24
        b[i] = n
        sum += n
      }
      return sum
    },
  ]
  return { planes, tasks }
}
