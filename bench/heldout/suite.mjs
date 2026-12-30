export const names = [
  'Sort with a heap',
  'Steer a flock',
  'Filter a sound',
  'Julia set',
  'Move points',
  'Count islands',
  'Compare texts',
  'Hash table',
  'Draw triangles',
  'Pull a cloth',
  'Count words',
  'March rays',
]

// The programs of suite.vey in JavaScript with typed arrays, as a browser
// game would hold them. Intermediate values are doubles, so real results differ
// in the last digits.
export function suite() {
  const ints = () => new Int32Array(16384)
  const reals = () => new Float32Array(16384)
  const [a, b, c, d] = [ints(), ints(), ints(), ints()]
  const [x, y, z, w] = [reals(), reals(), reals(), reals()]
  const t = new Uint8Array(16384)
  function sift(start, size) {
    const value = b[start]
    let at = start
    while (at * 2 + 1 < size) {
      let child = at * 2 + 1
      if (child + 1 < size && b[child + 1] > b[child]) child++
      if (b[child] <= value) break
      b[at] = b[child]
      at = child
    }
    b[at] = value
  }
  function find(i) {
    let at = i
    while (c[at] !== at) {
      c[at] = c[c[at]]
      at = c[at]
    }
    return at
  }
  function join(i, j) {
    const p = find(i)
    const q = find(j)
    if (p !== q) c[Math.max(p, q)] = Math.min(p, q)
  }
  function probe(key) {
    let slot = (Math.imul(key, 0x9e3779b1) >>> 18) & 16383
    while (b[slot] !== -1 && b[slot] !== key) slot = (slot + 1) & 16383
    return slot
  }
  function tie(i, j) {
    const dx = z[j] - z[i]
    const dy = w[j] - w[i]
    const far = Math.sqrt(dx * dx + dy * dy) + 0.0001
    const pull = ((far - 1) / far) * 0.5
    z[i] += dx * pull
    w[i] += dy * pull
    z[j] -= dx * pull
    w[j] -= dy * pull
  }
  return {
    arrays: { a, x, y, t },
    task0() {
      for (let i = 0; i < 4096; i++) b[i] = a[i]
      for (let i = 2047; i >= 0; i--) sift(i, 4096)
      for (let last = 4095; last > 0; last--) {
        const top = b[0]
        b[0] = b[last]
        b[last] = top
        sift(0, last)
      }
      return b[0] ^ (b[1000] * 3) ^ b[4095]
    },
    task1() {
      for (let i = 0; i < 256; i++) {
        const px = x[i]
        const py = y[i]
        let ax = 0
        let ay = 0
        let seen = 0
        for (let j = 0; j < 256; j++) {
          const dx = x[j] - px
          const dy = y[j] - py
          if (dx * dx + dy * dy < 64) {
            ax += dx
            ay += dy
            seen++
          }
        }
        z[i] = ax / seen
        w[i] = ay / seen
      }
      return z[7] + w[200]
    },
    task2() {
      let p = 0
      let q = 0
      let r = 0
      let s = 0
      for (let i = 0; i < 16384; i++) {
        const sample = x[i]
        const first = sample * 0.0675 + p
        p = sample * 0.1349 + first * 1.143 + q
        q = sample * 0.0675 - first * 0.4128
        const second = first * 0.0675 + r
        r = first * 0.1349 + second * 1.143 + s
        s = first * 0.0675 - second * 0.4128
        w[i] = second
      }
      return w[5000] + w[16383]
    },
    task3() {
      let sum = 0
      for (let row = 0; row < 96; row++)
        for (let column = 0; column < 96; column++) {
          let u = (column - 48) * 0.03125
          let v = (row - 48) * 0.03125
          let n = 0
          while (n < 48 && u * u + v * v < 4) {
            const next = u * u - v * v - 0.745
            v = 2 * u * v + 0.113
            u = next
            n++
          }
          sum += n
        }
      return sum
    },
    task4() {
      const [m0, m1, m2, m3, m4, m5, m6, m7, m8, m9] = x.subarray(8200, 8210).map(v => v * 0.1)
      for (let i = 0; i < 4096; i++) {
        const px = x[i]
        const py = y[i]
        const pz = x[i + 4096]
        const scale = 1 / (px * m8 + py * m9 + pz + 1)
        z[i] = (px * m0 + py * m1 + pz * m2 + m3) * scale
        w[i] = (px * m4 + py * m5 + pz * m6 + m7) * scale
      }
      return z[77] + w[4000]
    },
    task5() {
      for (let i = 0; i < 16384; i++) c[i] = i
      for (let i = 0; i < 16384; i++)
        if (a[i] & 1) {
          if ((i & 127) > 0 && a[i - 1] & 1) join(i, i - 1)
          if (i >= 128 && a[i - 128] & 1) join(i, i - 128)
        }
      let islands = 0
      for (let i = 0; i < 16384; i++) if (a[i] & 1 && c[i] === i) islands++
      return islands
    },
    task6() {
      for (let j = 0; j < 257; j++) d[j] = j
      for (let i = 1; i < 257; i++) {
        let corner = d[0]
        d[0] = i
        const letter = t[i - 1]
        for (let j = 1; j < 257; j++) {
          const above = d[j]
          const change = letter === t[511 + j] ? 0 : 1
          d[j] = Math.min(above + 1, d[j - 1] + 1, corner + change)
          corner = above
        }
      }
      return d[256]
    },
    task7() {
      b.fill(-1)
      for (let i = 0; i < 8192; i++) {
        const key = a[i]
        const slot = probe(key)
        b[slot] = key
        d[slot] = i
      }
      let sum = 0
      for (let i = 4096; i < 12288; i++) {
        const key = a[i]
        const slot = probe(key)
        if (b[slot] === key) sum += d[slot]
      }
      return sum
    },
    task8() {
      z.fill(1000)
      d.fill(0)
      for (let i = 0; i < 64; i++) {
        const ax = x[i] * 4
        const ay = y[i] * 4
        const bx = ax + x[i + 64] - 16
        const by = ay + y[i + 64] - 16
        const cx = ax + x[i + 128] - 16
        const cy = ay + y[i + 128] - 16
        const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
        if (area * area <= 1) continue
        const turn = 1 / area
        const left = Math.max(Math.trunc(Math.min(ax, bx, cx)), 0)
        const right = Math.min(Math.trunc(Math.max(ax, bx, cx)) + 1, 128)
        const top = Math.max(Math.trunc(Math.min(ay, by, cy)), 0)
        const bottom = Math.min(Math.trunc(Math.max(ay, by, cy)) + 1, 128)
        for (let row = top; row < bottom; row++)
          for (let column = left; column < right; column++) {
            const px = column + 0.5
            const py = row + 0.5
            const u = ((cx - bx) * (py - by) - (cy - by) * (px - bx)) * turn
            const v = ((ax - cx) * (py - cy) - (ay - cy) * (px - cx)) * turn
            const s = 1 - u - v
            if (u >= 0 && v >= 0 && s >= 0) {
              const depth = u * x[i + 192] + v * x[i + 256] + s * x[i + 320]
              const at = row * 128 + column
              if (depth < z[at]) {
                z[at] = depth
                d[at] = i + 1
              }
            }
          }
      }
      let sum = 0
      for (let i = 0; i < 16384; i++) sum += d[i]
      return sum
    },
    task9() {
      for (let i = 0; i < 2048; i++) {
        z[i] = (i & 63) + x[i] * 0.02
        w[i] = (i >> 6) + y[i] * 0.02
      }
      for (let pass = 0; pass < 4; pass++) {
        for (let row = 0; row < 32; row++)
          for (let column = 0; column < 63; column++) tie(row * 64 + column, row * 64 + column + 1)
        for (let row = 0; row < 31; row++)
          for (let column = 0; column < 64; column++) tie(row * 64 + column, row * 64 + column + 64)
      }
      return z[1000] + w[2000]
    },
    task10() {
      d.fill(0, 0, 1024)
      let hash = 5381
      let length = 0
      let words = 0
      for (let i = 0; i < 16384; i++) {
        const letter = t[i]
        if (letter < 4) {
          if (length > 0) {
            d[hash & 1023]++
            words++
          }
          hash = 5381
          length = 0
        } else {
          hash = Math.imul(hash, 33) ^ letter
          length++
        }
      }
      let most = 0
      for (let i = 0; i < 1024; i++) most = Math.max(most, d[i])
      return words * 1000 + most
    },
    task11() {
      let total = 0
      for (let row = 0; row < 32; row++)
        for (let column = 0; column < 64; column++) {
          const u = (column - 32) * 0.03125
          const v = (16 - row) * 0.03125
          const k = 1 / Math.sqrt(u * u + v * v + 1)
          let far = 0
          for (let s = 0; s < 32; s++) {
            const px = u * k * far
            const py = v * k * far + 1
            const pz = k * far
            let near = py
            for (let ball = 0; ball < 6; ball++) {
              const dx = px - x[ball] * 0.25 + 4
              const dy = py - 1
              const dz = pz - y[ball] * 0.25 - 3
              const gap = Math.sqrt(dx * dx + dy * dy + dz * dz) - 0.8
              if (gap < near) near = gap
            }
            if (near < 0.001 || far > 20) break
            far += near
          }
          total += far
        }
      return total
    },
  }
}
