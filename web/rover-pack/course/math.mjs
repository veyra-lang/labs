// Small numbers for the circuits. No browser, no clock, no random numbers without a seed.
//
// Browsers round Math.sin and its relatives in different ways, and a race must be the
// same everywhere, bit by bit. So everything here uses + - * / and the square root only.
export const TAU = 6.283185307179586
const PI = TAU / 2
export function sin(a) {
  a -= TAU * Math.floor(a / TAU + 0.5)
  if (a > PI / 2) a = PI - a
  else if (a < -PI / 2) a = -PI - a
  const q = a * a
  return (
    a *
    (1 +
      q *
        (-1 / 6 +
          q *
            (1 / 120 +
              q *
                (-1 / 5040 +
                  q *
                    (1 / 362880 +
                      q * (-1 / 39916800 + q * (1 / 6227020800 - q / 1307674368000)))))))
  )
}
export const cos = a => sin(a + PI / 2)
export const tan = a => sin(a) / cos(a)
export const far = (x, y) => Math.sqrt(x * x + y * y)
function atan(v) {
  // Two half angles bring every number under 0.2.
  v /= 1 + Math.sqrt(1 + v * v)
  v /= 1 + Math.sqrt(1 + v * v)
  const q = v * v
  return 4 * v * (1 - q * (1 / 3 - q * (1 / 5 - q * (1 / 7 - q * (1 / 9 - q * (1 / 11 - q / 13))))))
}
export function atan2(y, x) {
  if (!x && !y) return 0
  if (Math.abs(y) > Math.abs(x)) return (y > 0 ? PI / 2 : -PI / 2) - atan(x / y)
  return atan(y / x) + (x < 0 ? (y < 0 ? -PI : PI) : 0)
}
/** e to a power that is not above zero. */
export function fade(a) {
  let v = 1 + a / 4096
  if (v <= 0) return 0
  for (let k = 0; k < 12; k++) v *= v
  return v
}
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
/** 0 to 1 with a soft start and end. */
export const smooth = v => ((v = clamp(v)), v * v * (3 - 2 * v))
export const mix = (a, b, t) => a + (b - a) * t
/** Remainder that is never negative. */
export const around = (n, m) => n - m * Math.floor(n / m)
/** An angle between -PI and PI. */
export const turn = a => a - TAU * Math.floor((a + PI) / TAU)
/** 1 inside [a, b], 0 outside, with soft edges of `soft` metres that lie inside. */
export const within = (v, a, b, soft) => smooth((v - a) / soft) * smooth((b - v) / soft)

/** Deterministic pseudo random numbers. */
export function dice(seed) {
  let a = seed >>> 0 || 1
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A periodic curve through [s, value] knots that never overshoots them. */
export function curve(knots, length) {
  const list = knots.map(([s, v]) => [around(s, length), v]).sort((a, b) => a[0] - b[0])
  const n = list.length
  if (n === 1) return () => list[0][1]
  const at = k => list[around(k, n)]
  const gap = k => around(at(k + 1)[0] - at(k)[0], length) || length
  const rise = k => (at(k + 1)[1] - at(k)[1]) / gap(k)
  // Harmonic mean of the slopes on both sides (Fritsch and Carlson).
  const slope = list.map((_, k) => {
    const a = rise(k - 1)
    const b = rise(k)
    if (a * b <= 0) return 0
    const p = gap(k - 1)
    const q = gap(k)
    return (3 * (p + q)) / ((2 * q + p) / a + (q + 2 * p) / b)
  })
  let last = 0
  return s => {
    s = around(s, length)
    let k = last
    if (!(list[k][0] <= s && (k + 1 === n || list[k + 1][0] > s))) {
      k = n - 1
      for (let i = 0; i < n; i++)
        if (list[i][0] > s) {
          k = i ? i - 1 : n - 1
          break
        }
      last = k
    }
    const h = gap(k)
    const t = around(s - list[k][0], length) / h
    const a = list[k][1]
    const b = at(k + 1)[1]
    const u = 1 - t
    return (
      a * (1 + 2 * t) * u * u +
      b * t * t * (3 - 2 * t) +
      h * (slope[k] * t * u * u - slope[around(k + 1, n)] * t * t * u)
    )
  }
}

/** The value of the last knot before s. */
export function stairs(knots, length) {
  const list = knots.map(([s, v]) => [around(s, length), v]).sort((a, b) => a[0] - b[0])
  return s => {
    s = around(s, length)
    let v = list.at(-1)[1]
    for (const [from, value] of list) {
      if (from > s) break
      v = value
    }
    return v
  }
}

/** Soften a closed row of numbers with a bell of `radius` cells. */
export function soften(row, radius) {
  const n = row.length
  const reach = Math.ceil(radius * 2.5)
  if (reach < 1) return row
  const bell = Array.from({ length: reach + 1 }, (_, k) => fade((-k * k) / (2 * radius * radius)))
  const sum = bell[0] + 2 * bell.slice(1).reduce((a, b) => a + b, 0)
  return row.map((v, i) => {
    let t = v * bell[0]
    for (let k = 1; k <= reach; k++) t += (row[around(i + k, n)] + row[around(i - k, n)]) * bell[k]
    return t / sum
  })
}
