import { id } from './materials.mjs'
import { rng } from '../paint.mjs'

export const span = 3.8,
  ceiling = 2.74
export const east = [0, 1, 0, -1],
  south = [-1, 0, 1, 0]
export function centre(index, n) {
  return [(index % n) * span, Math.floor(index / n) * span]
}

// One continuous batch for structural faces and a small independent batch
// for chalk. Orientation is clockwise from north. Every opening reads the
// very same bit that permits a forward step in the simulation.
class Batch {
  constructor() {
    this.p = []
    this.uv = []
    this.light = []
    this.indices = []
    this.x = this.z = 0
    this.brightness = 1
    this.walls = 0
  }
  quad(tile, origin, right, down, exposure = 1) {
    const first = this.p.length / 3
    for (const [u, v] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]) {
      for (let d = 0; d < 3; d++) this.p.push(origin[d] + right[d] * u + down[d] * v)
      this.uv.push(u, v)
      this.light.push(tile, this.brightness * exposure, this.walls)
    }
    this.indices.push(first, first + 2, first + 1, first, first + 3, first + 2)
  }
  // Facing the viewer on the inside of a room.
  face(tile, d, offset, y, width, height, depth = 0, light = 1) {
    const fx = east[d],
      fz = south[d],
      rx = -fz,
      rz = fx
    const px = this.x + fx * (span / 2 - depth) + rx * (offset - width / 2)
    const pz = this.z + fz * (span / 2 - depth) + rz * (offset - width / 2)
    this.quad(tile, [px, y + height, pz], [rx * width, 0, rz * width], [0, -height, 0], light)
  }
  sheet(tile, x, z, y, w, h, light = 1, d = 0) {
    const fx = east[d],
      fz = south[d],
      rx = -fz,
      rz = fx
    const px = x + (fx * h) / 2 - (rx * w) / 2,
      pz = z + (fz * h) / 2 - (rz * w) / 2
    this.quad(tile, [px, y, pz], [rx * w, 0, rz * w], [-fx * h, 0, -fz * h], light)
  }
  box(tile, x, z, y, w, h, depth, light = 1) {
    const x0 = x - w / 2,
      z0 = z - depth / 2,
      x1 = x + w / 2,
      z1 = z + depth / 2
    this.quad(tile, [x0, y + h, z1], [w, 0, 0], [0, -h, 0], light)
    this.quad(tile, [x1, y + h, z0], [-w, 0, 0], [0, -h, 0], light * 0.97)
    this.quad(tile, [x1, y + h, z1], [0, 0, -depth], [0, -h, 0], light * 0.79)
    this.quad(tile, [x0, y + h, z0], [0, 0, depth], [0, -h, 0], light * 0.79)
    this.sheet(tile, x, z, y + h, w, depth, light * 1.1)
    if (y > 0) this.sheet(tile, x, z, y, w, depth, light * 0.65)
  }
  // A solid fixture, offset from the wall towards the middle of the room.
  fixture(tile, d, offset, y, w, h, thickness, depth = 0, light = 1) {
    const fx = east[d],
      fz = south[d],
      dx = offset
    const x = this.x + fx * (span / 2 - depth - thickness * 0.5) - fz * dx
    const z = this.z + fz * (span / 2 - depth - thickness * 0.5) + fx * dx
    this.box(tile, x, z, y, fx ? thickness : w, h, fx ? w : thickness, light)
  }
}

function lift(batch, opened) {
  const d = 2
  batch.fixture(id.steel, d, 0, 0, 2.1, 2.43, 0.14, 0.026)
  batch.face(id.black, d, 0, 0, 1.93, 2.35, 0.17)
  batch.face(opened ? id.exitOpen : id.door, d, 0, 0, 1.82, 2.32, 0.19, opened ? 4 : 1.15)
  batch.face(id.panel, d, 1.25, 1.04, 0.21, 0.53, 0.069, 1.09)
  batch.face(id.exit, d, 0, 2.44, 1, 0.25, 0.07, 1.5)
  batch.face(id.warning, d, 0, 0.03, 1.81, 0.06, 0.21)
  batch.sheet(id.steel, batch.x, batch.z + span / 2 - 0.24, 0.014, 2.02, 0.16)
}

function fixtures(batch, d, row, random, letter) {
  const roll = random()
  const offset = random() > 0.5 ? 1.09 : -1.09
  if (roll < 0.18) {
    batch.fixture(id.paint, d, offset, 0, 0.84, 1.42, 0.51, 0.036, 0.78)
    batch.face(id.cabinet, d, offset, 0.02, 0.8, 1.38, 0.56, 1.07)
    batch.fixture(id.carton, d, offset + 0.08, 1.42, 0.54, 0.35, 0.37, 0.09, 0.81)
  } else if (roll < 0.28) {
    batch.fixture(id.paint, d, offset, 0, 1.24, 0.74, 0.15, 0.035)
    batch.face(id.vent, d, offset, 0.08, 1.18, 0.61, 0.19)
    batch.face(id.clock, d, offset, 1.79, 0.4, 0.4, 0.041)
  } else if (roll < 0.38) {
    batch.fixture(id.rubber, d, offset, 1.01, 0.57, 0.67, 0.16, 0.03)
    batch.face(id.alarm, d, offset, 1.04, 0.54, 0.61, 0.195)
    batch.face(id.pipe, d, offset, 1.69, 0.06, 1.05, 0.05)
  } else if (roll < 0.47) {
    batch.face(id.vent, d, -offset, 2.14, 0.61, 0.29, 0.04)
    batch.face(id.switch, d, offset, 0.32, 0.21, 0.13, 0.04)
  } else if (roll < 0.57) {
    batch.fixture(id.board, d, offset, 1.01, 0.77, 0.71, 0.036, 0.026)
    batch.face(id.poster, d, offset, 1.05, 0.69, 0.63, 0.07)
  } else if (roll < 0.66) {
    batch.fixture(id.carton, d, offset, 0, 0.73, 0.46, 0.54, 0.05)
    batch.fixture(id.carton, d, offset - 0.063, 0.46, 0.49, 0.42, 0.49, 0.08, 0.91)
  } else if (roll < 0.77) {
    batch.face(id.letter + letter, d, offset, 1.08, 0.87, 0.96, 0.04, 0.94)
    batch.face(id.sign + row, d, -offset, 1.6, 0.38, 0.28, 0.05)
  }
}

function cassette(batch, unit) {
  const { x, z } = batch
  // A tape sits on an old metal return trolley. Each approach sees the
  // numbered face. The path along the centre stays clear after pickup.
  batch.box(id.cable, x, z, 0.025, 0.5, 0.054, 0.5, 0.83)
  batch.box(id.brass, x, z, 0.076, 0.08, 0.95, 0.08, 0.86)
  batch.box(id.rubber, x, z, 0.974, 0.78, 0.08, 0.78)
  batch.sheet(id.brass, x, z, 1.06, 0.7, 0.7, 0.9)
  batch.box(id.black, x, z, 1.066, 0.59, 0.39, 0.59, 0.86)
  for (let d = 0; d < 4; d++) {
    batch.face(
      unit === 4 ? id.master : id.cassette + unit - 1,
      d,
      0,
      1.068,
      0.593,
      0.385,
      span / 2 + 0.299,
      1.55,
    )
    batch.face(unit === 4 ? id.gold : id.lit, d, 0, 0.978, 0.59, 0.05, span / 2 + 0.393, 1.7)
  }
  batch.sheet(id.warning, x, z, 1.46, 0.57, 0.58)
  batch.box(id.black, x, z, ceiling - 0.36, 0.042, 0.32, 0.042)
  batch.box(id.alarm, x, z, ceiling - 0.53, 0.19, 0.16, 0.19)
  batch.box(unit === 4 ? id.gold : id.lit, x, z, ceiling - 0.56, 0.18, 0.065, 0.18, 2)
}

export function buildFloor(app, open = false) {
  const { a, get } = app
  const batch = new Batch(),
    n = get('size'),
    phase = get('found'),
    home = get('home')
  for (let i = 0; i < n * n; i++) {
    const [x, z] = centre(i, n)
    const random = rng(973 + get('floorCode') * 119 + 743 * i)
    batch.x = x
    batch.z = z
    const doors = a['cell.links'][i]
    const letter = i % n,
      row = Math.floor(i / n)
    const lamp =
      ((i % 2) + Math.floor(i / n)) % 2 === 0 || random() > 0.46 || i === home || a['cell.tape'][i]
    const on = lamp && (phase === 0 || random() > 0.17 || i === home || a['cell.tape'][i])
    const variation = random()
    batch.brightness = on ? 0.94 + variation * 0.14 : 0.53 + variation * 0.15
    batch.walls = 15 - doors
    batch.sheet(id.carpet, x, z, 0, span, span)
    batch.sheet(id.ceiling, x, z, ceiling, span, span)
    if (lamp) {
      const cross = random() > 0.49
      const w = cross ? 1.35 : 0.65,
        h = cross ? 0.65 : 1.35
      batch.sheet(id.rubber, x, z, ceiling - 0.009, w + 0.08, h + 0.07, 0.66)
      batch.sheet(id.light, x, z, ceiling - 0.021, 1.35, 0.65, on ? 1.28 : 0.39, cross ? 0 : 1)
    } else {
      batch.sheet(id.vent, x, z, ceiling - 0.015, 0.62, 0.62, 0.72)
    }
    for (let d = 0; d < 4; d++) {
      if (doors & (1 << d)) {
        if (d > 1) continue
        if (get('sideB') && a.held[i] & (1 << d)) {
          batch.sheet(
            id.splice,
            x + east[d] * span * 0.5,
            z + south[d] * span * 0.5,
            0.014,
            span - 0.63,
            0.234,
            1.05,
            d,
          )
          for (const side of [-1, 1])
            batch.fixture(id.splice, d, side * 1.52, 0, 0.088, ceiling, 0.086, -0.043)
          batch.fixture(id.splice, d, 0, ceiling - 0.31, span - 0.5, 0.107, 0.118, -0.059)
        }
        const frame = random()
        if (frame < 0.41) {
          const depth = 0.18 + random() * 0.13
          for (const sign of [-1, 1]) {
            const w = frame < 0.19 ? 0.48 : 0.31,
              offset = sign * (span - w) * 0.5
            batch.fixture(id.paint, d, offset, 0, w, ceiling, depth, -depth / 2)
            batch.fixture(
              id.rubber,
              d,
              offset,
              0,
              w + 0.022,
              0.128,
              depth + 0.025,
              -depth / 2 - 0.012,
            )
          }
          batch.fixture(id.paint, d, 0, ceiling - 0.21, span, 0.21, depth, -depth / 2)
        }
        continue
      }
      const old = random() < 0.22
      batch.face(old ? id.damaged : id.wall, d, 0, 0, span, ceiling, 0.022)
      batch.face(id.rubber, d, 0, 0, span, 0.145, 0.036)
      batch.face(id.brass, d, 0, 0.14, span, 0.018, 0.039, 0.86)
      batch.face(id.paint, d, 0, ceiling - 0.08, span, 0.09, 0.036, 0.62)
      if (i === home && d === 2) {
        lift(batch, open)
        continue
      }
      if (i === home && d === 1) {
        batch.face(id.letter + letter, d, 0.74, 1.1, 0.95, 1.07, 0.043)
        batch.face(id.sign + row, d, -0.16, 1.46, 0.41, 0.27, 0.055)
        batch.fixture(id.board, d, -1.26, 1.06, 0.72, 0.69, 0.04, 0.026)
        batch.face(id.poster, d, -1.26, 1.102, 0.65, 0.6, 0.07)
      } else fixtures(batch, d, row, random, letter)
      if ((d % 2 === 1 && (i % n) % 3 === 0) || (d % 2 === 0 && Math.floor(i / n) % 5 === 0)) {
        for (let cable = 0; cable < 2; cable++) {
          batch.fixture(
            cable ? id.cable : id.pipe,
            d,
            0,
            ceiling - 0.21 - 0.092 * cable,
            span - 0.065,
            0.062,
            0.067,
            0.053,
            0.87,
          )
        }
        for (const m of [-1.4, 0.08, 1.46])
          batch.face(id.rubber, d, m, ceiling - 0.33, 0.043, 0.19, 0.125)
      }
    }
    // A structural column at every intersection makes repeating wings hard
    // to tell apart. The room code and player chalk survive reconfiguration.
    const px = x + span / 2,
      pz = z + span / 2
    const w = 0.24 + 0.075 * (i % 3)
    batch.box(id.paint, px, pz, 0, w, ceiling, w)
    batch.box(id.rubber, px, pz, 0, w + 0.034, 0.14, w + 0.034)
    batch.box(id.paint, px, pz, ceiling - 0.12, w + 0.06, 0.12, w + 0.06, 0.87)
    if (a['cell.tape'][i]) {
      const current = app.e.wanted()
      if (current && a['cell.tape'][i] !== current) batch.brightness *= 0.36
      cassette(batch, a['cell.tape'][i])
      if (current === a['cell.tape'][i]) {
        for (let d = 0; d < 4; d++) batch.fixture(id.splice, d, 0, 0.026, 1.4, 0.046, 0.16, 1.1)
      }
    }
  }
  return batch
}

export function buildChalk(app) {
  const { a, get } = app
  const batch = new Batch(),
    n = get('size')
  for (let i = 0; i < n * n; i++) {
    if (i === get('inkRoom')) {
      const [x, z] = centre(i, n)
      batch.x = x
      batch.z = z
      batch.sheet(id.marker, x, z, 0.024, 1.53, 1.53, 1.4)
      for (let d = 0; d < 4; d++) {
        batch.face(id.marker, d, 0, 1.68, 0.64, 0.64, span / 2 + 0.058, 1.76)
        batch.fixture(id.gold, d, 0, ceiling - 0.12, 1.18, 0.081, 0.099, 1.03)
      }
    }
    if (!a['cell.note'][i]) continue
    const [x, z] = centre(i, n)
    batch.x = x
    batch.z = z
    const direction = a['cell.facing'][i],
      links = a['cell.links'][i]
    batch.sheet(
      id.marker,
      x + east[direction] * 1.18,
      z + south[direction] * 1.18,
      0.017,
      1.08,
      1.03,
      1.25,
      direction,
    )
    let target = -1
    for (const d of [direction, (direction + 1) % 4, (direction + 3) % 4, (direction + 2) % 4]) {
      if (!(links & (1 << d)) && !(i === get('home') && d === 2)) {
        target = d
        break
      }
    }
    const note = String(a['cell.note'][i]).padStart(2, '0')
    // In a four-way crossing attach the mark to the south-east column.
    const wall = target >= 0 ? target : 1
    const width = target >= 0 ? 0.86 : 0.22
    const anchor = target >= 0 ? 0 : span / 2
    const depth = target >= 0 ? 0.09 : (0.24 + 0.075 * (i % 3)) * 0.5 + 0.008
    batch.face(id.marker, wall, anchor, 1.22, width, width, depth, 1.18)
    const w = Math.min(width * 0.35, width / note.length)
    for (const [j, digit] of [...note].entries()) {
      const dx = (j - (note.length - 1) * 0.5) * w
      batch.face(
        id.digit + Number(digit),
        wall,
        anchor + dx,
        1.22 - w * 1.14,
        w,
        w * 1.26,
        depth + 0.003,
        1.22,
      )
    }
  }
  return batch
}

// Rebuild only this small strip as rooms disappear. The large architectural
// mesh and texture atlas stay resident for the whole return trip.
export function buildErase({ a, e, get }) {
  const b = new Batch()
  if (!get('budget')) return b
  const n = get('size'),
    master = get('gold'),
    head = get('head'),
    used = get('used')
  const history = a['frames.room']
  function room(k) {
    b.x = (k % n) * span
    b.z = Math.floor(k / n) * span
  }
  if (master >= 0 && get('goldAt') < 0 && !e.burned(master)) {
    room(master)
    cassette(b, 4)
    for (let d = 0; d < 4; d++) {
      b.fixture(id.gold, d, 0, 0.02, 1.64, 0.018, 0.063, 0.95)
      b.fixture(id.brass, d, 0, ceiling - 0.13, 1.24, 0.099, 0.063, 1.16)
      b.fixture(id.gold, d, 0, ceiling - 0.16, 1.05, 0.043, 0.074, 1.16)
    }
  }
  for (let k = 0; k <= head; k++) {
    const i = history[k]
    if (a.printed[i] !== k) continue
    for (let d = 0; d < 4; d++) {
      if (!(a['cell.links'][i] & (1 << d))) continue
      const j = i + east[d] + south[d] * n
      if (e.burned(j)) continue
      room(j)
      const face = (d + 2) % 4
      b.face(id.static, face, 0, 0, span, ceiling, 0.047)
      b.fixture(id.ember, face, 0, ceiling - 0.34, span - 0.5, 0.07, 0.07, 0.27)
      b.sheet(
        id.leader,
        b.x + east[face] * 1.46,
        b.z + south[face] * 1.46,
        0.022,
        span - 0.32,
        0.45,
        1.16,
        face,
      )
      for (const side of [-1, 1])
        b.fixture(id.ember, face, side * 1.42, 0.09, 0.04, ceiling - 0.4, 0.063, 0.24)
    }
  }
  // The unconsumed stretch of oxide is visible if the player looks back.
  for (let k = Math.max(1, head + 1); k <= used; k++) {
    const i = history[k - 1],
      j = history[k]
    if (e.burned(j)) continue
    const [x, z] = centre(j, n),
      [xx, zz] = centre(i, n)
    const d = z === zz ? 1 : 0
    b.sheet(id.track, (x + xx) * 0.5, (z + zz) * 0.5, 0.008, 0.147, span, 0.95, d)
  }
  return b
}
