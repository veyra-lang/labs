export const names = [
  'Spread light',
  'Blur a picture',
  'Touching discs',
  'Rays and boxes',
  'Relax a rope',
  'Game of Life',
  'Value noise',
  'Terrain normals',
  'Shortest way',
  'Blend two bones',
  'Pack runs',
  'Checksum',
]

// The programs of suite.vey in JavaScript with typed arrays, as a browser
// game would hold them. Intermediate values are doubles, so real results differ
// in the last digits. Rounding every step with Math.fround makes it slower.
export function suite() {
  const ints = () => new Int32Array(16384)
  const reals = () => new Float32Array(16384)
  const [a, b, c, d] = [ints(), ints(), ints(), ints()]
  const [x, y, z, w] = [reals(), reals(), reals(), reals()]
  const t = new Uint8Array(16384)
  const u = new Uint8Array(32768)
  function corner(px, py) {
    let h = (Math.imul(px, 374761393) + Math.imul(py, 668265263)) | 0
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    return ((h ^ (h >>> 16)) & 65535) * 0.0000152587890625
  }
  return {
    arrays: { a, x, y, t },
    task0() {
      let tail = 0
      b.fill(0)
      for (let i = 0; i < 24; i++) {
        const at = a[i] & 16383
        b[at] = 24
        c[tail++] = at
      }
      let head = 0
      while (head < tail) {
        const at = c[head++ & 16383]
        const light = b[at] - 1
        if (light <= 0) continue
        const column = at & 127
        if (column > 0 && (a[at - 1] & 7) !== 0 && b[at - 1] < light) {
          b[at - 1] = light
          c[tail++ & 16383] = at - 1
        }
        if (column < 127 && (a[at + 1] & 7) !== 0 && b[at + 1] < light) {
          b[at + 1] = light
          c[tail++ & 16383] = at + 1
        }
        if (at >= 128 && (a[at - 128] & 7) !== 0 && b[at - 128] < light) {
          b[at - 128] = light
          c[tail++ & 16383] = at - 128
        }
        if (at < 16256 && (a[at + 128] & 7) !== 0 && b[at + 128] < light) {
          b[at + 128] = light
          c[tail++ & 16383] = at + 128
        }
      }
      let sum = 0
      for (let i = 0; i < 16384; i++) sum += b[i]
      return sum
    },
    task1() {
      for (let row = 0; row < 128; row++)
        for (let column = 2; column < 126; column++) {
          const i = row * 128 + column
          z[i] =
            x[i - 2] * 0.0625 + x[i - 1] * 0.25 + x[i] * 0.375 + x[i + 1] * 0.25 + x[i + 2] * 0.0625
        }
      for (let row = 2; row < 126; row++)
        for (let column = 2; column < 126; column++) {
          const i = row * 128 + column
          w[i] =
            z[i - 256] * 0.0625 +
            z[i - 128] * 0.25 +
            z[i] * 0.375 +
            z[i + 128] * 0.25 +
            z[i + 256] * 0.0625
        }
      return w[4200] + w[9000]
    },
    task2() {
      b.fill(-1, 0, 1024)
      for (let i = 0; i < 2048; i++) {
        const cell = (y[i] & 31) * 32 + (x[i] & 31)
        c[i] = b[cell]
        b[cell] = i
      }
      const near = 0.16
      let hits = 0
      for (let i = 0; i < 2048; i++) {
        const column = x[i] & 31
        const row = y[i] & 31
        for (let r = Math.max(row - 1, 0); r < Math.min(row + 2, 32); r++)
          for (let q = Math.max(column - 1, 0); q < Math.min(column + 2, 32); q++)
            for (let j = b[r * 32 + q]; j > i; j = c[j]) {
              const dx = x[i] - x[j]
              const dy = y[i] - y[j]
              if (dx * dx + dy * dy < near) hits++
            }
      }
      return hits
    },
    task3() {
      const edge = 0.8
      const middle = 15.9
      let total = 0
      for (let ray = 0; ray < 64; ray++) {
        const ox = x[ray]
        const oy = y[ray]
        const ix = 1 / (x[ray + 64] - middle)
        const iy = 1 / (y[ray + 64] - middle)
        let best = 1000
        for (let i = 0; i < 256; i++) {
          const left = (x[i + 512] - ox) * ix
          const right = (x[i + 512] + edge - ox) * ix
          const top = (y[i + 512] - oy) * iy
          const bottom = (y[i + 512] + edge - oy) * iy
          const enter = Math.max(Math.min(left, right), Math.min(top, bottom))
          const leave = Math.min(Math.max(left, right), Math.max(top, bottom))
          if (enter <= leave && leave >= 0 && enter < best) best = enter
        }
        total = total + best
      }
      return total
    },
    task4() {
      const [tenth, small, smaller, tiny] = [0.1, 0.01, 0.02, 0.0001]
      for (let i = 0; i < 1024; i++) {
        z[i] = i * tenth + x[i] * small
        w[i] = y[i] * smaller
      }
      for (let k = 0; k < 8; k++)
        for (let i = 0; i < 1023; i++) {
          const dx = z[i + 1] - z[i]
          const dy = w[i + 1] - w[i]
          const length = Math.sqrt(dx * dx + dy * dy) + tiny
          const pull = ((length - tenth) / length) * 0.5
          z[i] = z[i] + dx * pull
          w[i] = w[i] + dy * pull
          z[i + 1] = z[i + 1] - dx * pull
          w[i + 1] = w[i + 1] - dy * pull
        }
      return z[512] + w[700]
    },
    task5() {
      for (let i = 0; i < 16384; i++) b[i] = (a[i] >> 3) & 1
      let alive = 0
      for (let row = 1; row < 127; row++)
        for (let column = 1; column < 127; column++) {
          const i = row * 128 + column
          const n =
            b[i - 129] +
            b[i - 128] +
            b[i - 127] +
            b[i - 1] +
            b[i + 1] +
            b[i + 127] +
            b[i + 128] +
            b[i + 129]
          c[i] = n === 3 || (n === 2 && b[i] === 1) ? 1 : 0
          alive += c[i]
        }
      return alive
    },
    task6() {
      let sum = 0
      for (let row = 0; row < 64; row++)
        for (let column = 0; column < 64; column++) {
          let size = 0.125
          let weight = 0.5
          let value = 0
          for (let k = 0; k < 2; k++) {
            const px = column * size
            const py = row * size
            const gx = px | 0
            const gy = py | 0
            const fx = px - gx
            const fy = py - gy
            const sx = fx * fx * (3 - 2 * fx)
            const sy = fy * fy * (3 - 2 * fy)
            const top = corner(gx, gy) * (1 - sx) + corner(gx + 1, gy) * sx
            const low = corner(gx, gy + 1) * (1 - sx) + corner(gx + 1, gy + 1) * sx
            value = value + (top * (1 - sy) + low * sy) * weight
            size *= 2
            weight *= 0.5
          }
          z[row * 64 + column] = value
          sum = sum + value
        }
      return sum
    },
    task7() {
      for (let row = 1; row < 127; row++)
        for (let column = 1; column < 127; column++) {
          const i = row * 128 + column
          const dx = x[i - 1] - x[i + 1]
          const dy = x[i - 128] - x[i + 128]
          const scale = 1 / Math.sqrt(dx * dx + dy * dy + 4)
          z[i] = dx * scale
          w[i] = dy * scale
        }
      return z[5000] + w[7000]
    },
    task8() {
      b.fill(1 << 28, 0, 4096)
      b[0] = c[0] = d[0] = 0
      let size = 1
      while (size > 0) {
        const cost = c[0]
        const at = d[0]
        size--
        const lastCost = c[size]
        const lastAt = d[size]
        let hole = 0
        while (hole * 2 + 1 < size) {
          let child = hole * 2 + 1
          if (child + 1 < size && c[child + 1] < c[child]) child++
          if (c[child] >= lastCost) break
          c[hole] = c[child]
          d[hole] = d[child]
          hole = child
        }
        c[hole] = lastCost
        d[hole] = lastAt
        if (cost > b[at]) continue
        for (let side = 0; side < 4; side++) {
          const column = (at & 63) + (side === 0 ? 1 : side === 1 ? -1 : 0)
          const row = (at >> 6) + (side === 2 ? 1 : side === 3 ? -1 : 0)
          if (column < 0 || column > 63 || row < 0 || row > 63) continue
          const next = row * 64 + column
          const reach = cost + 1 + (a[next] & 15)
          if (reach < b[next]) {
            b[next] = reach
            let k = size++
            while (k > 0 && c[(k - 1) >> 1] > reach) {
              c[k] = c[(k - 1) >> 1]
              d[k] = d[(k - 1) >> 1]
              k = (k - 1) >> 1
            }
            c[k] = reach
            d[k] = next
          }
        }
      }
      return b[4095]
    },
    task9() {
      const [c0, s0, c1, s1] = [0.96, 0.28, 0.6, 0.8]
      for (let i = 0; i < 4096; i++) {
        const px = x[i]
        const py = y[i]
        const k = x[i + 4096] * 0.03125
        const ax = px * c0 - py * s0 + 1.5
        const ay = px * s0 + py * c0 - 0.5
        const bx = px * c1 - py * s1 - 2
        const by = px * s1 + py * c1 + 1
        z[i] = ax + (bx - ax) * k
        w[i] = ay + (by - ay) * k
      }
      return z[77] + w[3000]
    },
    task10() {
      let out = 0
      let i = 0
      while (i < 16384) {
        const v = t[i]
        let n = 1
        while (n < 255 && i + n < 16384 && t[i + n] === v) n++
        u[out] = n
        u[out + 1] = v
        out += 2
        i += n
      }
      let at = 0
      let sum = 0
      for (let k = 0; k < out >> 1; k++) {
        const n = u[k * 2]
        const v = u[k * 2 + 1]
        for (let j = 0; j < n; j++) sum = (Math.imul(sum, 31) + v) | 0
        at += n
      }
      return sum ^ at ^ out
    },
    task11() {
      for (let i = 0; i < 256; i++) {
        let v = i
        for (let k = 0; k < 8; k++) v = (v >>> 1) ^ (-306674912 & -(v & 1))
        d[i] = v
      }
      let crc = -1
      for (let i = 0; i < 16384; i++) crc = d[(crc ^ t[i]) & 255] ^ (crc >>> 8)
      return crc ^ -1
    },
  }
}
