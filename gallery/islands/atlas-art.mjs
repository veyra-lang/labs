import { Boxes } from './boxes.mjs'
const tau = 2 * Math.PI
const cream = '#fff1bc',
  berry = '#eb5068',
  berryDark = '#941e40',
  jade = '#33b691',
  aqua = '#7dfff8'
const ore = '#812f32',
  orange = '#ff833a',
  gold = '#ffc844',
  ink = '#143755',
  cloud = '#caedff'
const swatches = [gold, aqua, orange, berry, '#ec91f4']
const signs = [jade, cream, '#82cfff', orange, gold, berry]
const sides = [-1, 1]
export function routeColors(job) {
  return signs[job] ?? aqua
}
export function emblem(b, task) {
  if (!task) return
  b.add(0, 2.24, 0, 1.21, 1.21, 0.2, task === 5 ? berryDark : ink, Math.PI / 4)
  const c = signs[task]
  for (let j = 0; j < 4; j++) {
    const a = (j * tau) / 4 + Math.PI / 4
    b.add(Math.cos(a) * 0.62, 2.24 + Math.sin(a) * 0.62, 0.08, 0.096, 1.3, 0.15, c, a)
  }
  if (task === 1 || task === 4) {
    b.add(0, 2.24, 0.19, 0.59, 0.59, 0.15, c, Math.PI / 4)
    if (task === 1) b.add(0, 2.24, 0.28, 0.28, 0.28, 0.08, ink, Math.PI / 4)
    else b.add(0, 2.24, 0.19, 0.59, 0.59, 0.15, gold)
  } else
    for (const side of sides) {
      if (task === 5) b.add(0, 2.24, 0.18, 0.17, 1.13, 0.14, cream, (side * Math.PI) / 4)
      if (task === 2) b.add(side * 0.165, 2.24, 0.18, 0.18, 0.72, 0.14, c)
      if (task === 3)
        for (const d of sides)
          b.add(side * 0.149, 2.24 + d * 0.16, 0.18, 0.137, 0.49, 0.14, c, d * 0.74)
    }
}
function apiary(b, l, x, y, z, k) {
  for (let j = 0; j < 4; j++)
    b.add(x, y - j * 1.14, z, 4.7 - j * 0.88, 1.19, 3.8 - j * 0.65, j % 2 ? '#9b682d' : '#db9633')
  for (let j = 0; j < 3; j++) {
    const h = y + j * 1.81 + 0.94
    b.add(x, h, z, 4.14, 1.81, 3.35, j === 1 ? cream : gold)
    b.add(x, h + 0.81, z, 4.62, 0.26, 3.64, ore)
    b.add(x, h - 0.16, z + 1.72, 1.15, 0.66, 0.17, ink)
    l.add(x, h - 0.16, z + 1.84, 0.76, 0.41, 0.13, orange)
  }
  for (let r = 0; r < 4; r++)
    b.add(x, y + 5.73 + r * 0.43, z, 5.64 - r * 1.33, 0.51, 4.81 - r * 0.83, k % 2 ? berry : jade)
  for (let j = 0; j < 6; j++) {
    const a = (j * tau) / 6
    b.add(
      x + Math.cos(a) * 2.22,
      y + 1.4 + Math.sin(a) * 2.22,
      z + 2,
      1.32,
      0.42,
      0.23,
      k % 2 ? cream : orange,
      a,
    )
  }
  const bee = x + (x > 0 ? -4.32 : 4.32)
  for (let j = -2; j < 3; j++)
    b.add(
      bee + j * 0.4,
      y + 3.4,
      z + 1.3,
      0.41,
      1.42 - 0.19 * j * j,
      1.23 - 0.13 * j * j,
      j % 2 ? ink : gold,
    )
  for (const side of sides)
    l.add(bee + side * 0.51, y + 4.22, z + 1.19, 0.55, 1.25, 0.25, cloud, -side * 0.65)
}
function floe(b, l, x, y, z, k) {
  for (let j = -2; j < 3; j++) {
    const h = 7 + ((k + 2 * j + 10) % 6) - Math.abs(j) * 1.01
    const c = j % 2 ? '#639bc9' : '#44bccd'
    const x0 = x + j * 1.46,
      z0 = z + (j % 2) * 1.8
    b.add(x0, y + h * 0.43 - 5, z0, 1.45, h + 1, 2.28, c)
    b.add(x0, y + h - 5, z0, 1.46, 2.28, 1.69, cloud, 0.79)
    for (let i = 1; i < 4; i++)
      l.add(x0, y + h - 5 - i * 0.43, z0, 1.467, 0.11, 2.34, i % 2 ? cream : aqua)
  }
  for (let j = 0; j < 6; j++) {
    const a = (j * tau) / 6 + k
    const u = x + 2.35 * Math.cos(a),
      v = y + 2.76 + 2.35 * Math.sin(a)
    for (const s of sides)
      l.add(
        u + s * Math.cos(a + 1.57) * 0.37,
        v + s * Math.sin(a + 1.57) * 0.37,
        z + 3,
        1.12,
        0.19,
        0.18,
        aqua,
        a + s * 0.72,
      )
    l.add(x + 1.47 * Math.cos(a), y + 2.76 + 1.47 * Math.sin(a), z + 3, 2.93, 0.19, 0.18, cream, a)
  }
}
function furnace(b, l, x, y, z, k) {
  for (let j = -1; j < 2; j++) {
    const h = 4 + (j + 2) * 1.17,
      x0 = x + 2.21 * j
    b.add(x0, y - 3, z, 2.13, h + 3, 2.36, ore)
    for (let i = 0; i < 5; i++) {
      const high = y + h * 0.5 - 1.6 + i * 0.65
      b.add(x0, high, z, 1.62, 0.71, 1.65, i % 2 ? cream : berry)
      if (i === 4) {
        b.add(x0, high + 0.34, z, 1.92, 0.21, 1.88, ink)
        l.add(x0, high + 0.48, z, 1.61, 0.12, 1.58, orange)
        for (let r = 0; r < 6; r++)
          l.add(
            x0 + 0.42 * Math.cos(k + r),
            high + 0.7 + r * 0.49,
            z + 0.32 * Math.sin(r),
            0.17,
            0.34,
            0.23,
            r % 2 ? orange : gold,
            r * 0.4,
          )
      }
    }
  }
  for (let j = 0; j < 12; j++) {
    const a = (tau * j) / 12 + k
    b.add(x + 2 * Math.cos(a), y - 1.4 + 2 * Math.sin(a), z + 1.8, 0.74, 1.16, 0.85, ink, a)
    l.add(
      x + 2.31 * Math.cos(a),
      y - 1.4 + 2.31 * Math.sin(a),
      z + 2.23,
      0.29,
      0.43,
      0.21,
      orange,
      a,
    )
  }
  l.add(x, y - 1.4, z + 2, 1.32, 1.32, 0.53, gold, Math.PI / 4)
}
function ferry(b, l, x, y, z, k) {
  for (let j = 0; j < 4; j++)
    b.add(x, y - 1.5 + j * 0.57, z, 5.5 + j * 1.3, 0.58, 2.16 + j * 0.39, j === 2 ? berry : ink)
  b.add(x, y + 0.67, z, 7.3, 1.67, 2.61, berryDark)
  b.add(x, y + 1.87, z, 6.38, 1.75, 2.56, cream)
  b.add(x, y + 2.85, z, 7.1, 0.24, 2.9, ink)
  for (let j = -3; j < 4; j++) {
    b.add(x + j * 0.9, y + 1.87, z + 1.33, 0.71, 1.11, 0.26, ink)
    l.add(x + j * 0.9, y + 1.87, z + 1.47, 0.52, 0.86, 0.07, j % 2 ? gold : cream)
  }
  b.add(x, y + 5.5, z, 0.12, 5.43, 0.12, ink)
  for (let j = 0; j < 5; j++)
    b.add(x + 0.15 + j * 0.32, y + 7.86, z, 0.33, 1.16 - 0.16 * j, 0.13, k % 2 ? jade : berry)
  for (let j = -4; j <= 4; j++) {
    const h = y + 6.6 - (2.1 * Math.abs(j)) / 4
    l.add(x + j, h, z, 0.48, 0.68, 0.48, j % 2 ? orange : gold)
    b.add(x + j, h + 0.37, z, 0.53, 0.17, 0.51, ink)
    b.add(x + j * 0.51, h + 0.46, z, 0.89, 0.053, 0.08, cream, Math.sign(-j) * 0.44)
  }
}
function moon(b, l, x, y, z, k) {
  const c = swatches[k % 5]
  for (let i = 0; i < 21; i++) {
    const a = 1.36 + i * 0.203
    const r = 0.31 + 0.845 * Math.sin((i * Math.PI) / 20)
    l.add(x + 3.25 * Math.cos(a), y + 3.25 * Math.sin(a), z, 1.56 * r, 0.82, 0.26, c, a)
    b.add(
      x + 3.25 * Math.cos(a),
      y + 3.25 * Math.sin(a),
      z - 0.38,
      1.78 * r,
      0.84,
      0.61,
      '#6052b1',
      a,
    )
  }
  for (let j = 0; j < 8; j++) {
    const a = Math.sin(j * 342.354 + k)
    const u = x + 4 * a,
      v = y + 4 * Math.cos(j * 2.83 + k)
    l.add(u, v, z + 1, 0.12, 0.92, 0.16, cream)
    l.add(u, v, z + 1, 0.76, 0.12, 0.16, cream)
  }
  for (const s of sides)
    l.add(x + s * 0.11, y - 0.31, z + 1, 0.41, 2.14, 0.28, cream, (s * Math.PI) / 4)
}
const variants = [apiary, floe, furnace, ferry, moon]
// Two static batches and one gently moving batch for the whole crossing.
export function panorama(parent, card) {
  const b = new Boxes(),
    l = new Boxes(),
    p = new Boxes(),
    n = card.region
  for (let k = 0; k < 6; k++) {
    const z = -18 - k * 9.7
    const s = k % 2 ? -1 : 1
    const x = s * (11.28 + ((card.id + 2 * k) % 4) * 1.61) + card.bend * 0.31
    const y = 4.2 + Math.sin(k * 1.6 + card.bend) * 1.82
    variants[n](b, l, x, y, z, k + card.id)
    for (let j = 0; j < 13; j++) {
      const a = j * 2.4
      p.add(
        x + Math.cos(a) * 4.11,
        y + Math.sin(a) * 4.18,
        z + (j % 4),
        0.135,
        0.19,
        0.12,
        j % 3 ? swatches[n] : cream,
        a,
      )
    }
  }
  b.mesh(parent, true, false)
  l.mesh(parent, false, false)
  return p.mesh(parent, false, false)
}
