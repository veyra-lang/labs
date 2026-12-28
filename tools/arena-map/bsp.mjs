// Read geometry and gameplay entities only. The original archive is a build
// input. It never has to ship, and we never open WAD, HTML or script entries.
import { readFileSync as read } from 'node:fs'
import { unzipSync } from 'fflate'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { load } from '../../src/index.mjs'

const width = [1, 20, 1, 12, 1, 24, 40, 20, 1, 8, 28, 2, 4, 4, 64]
const safe = (x, limit) => {
  assert.ok(Number.isInteger(x) && x >= 0 && x < limit, 'Invalid geometry index')
  return x
}
const vec3 = (d, offset = 0) => {
  const values = [0, 4, 8].map(i => d.readFloatLE(offset + i))
  assert.ok(values.every(x => Number.isFinite(x) && Math.abs(x) < 1 << 20))
  return values
}
const integers = (v, base) => [0, 4, 8, 12].map(i => v.readInt32LE(i + base))
const extract = name => {
  const input = read(name)
  assert.ok(input.byteLength <= 32 << 20, 'Expected a local map of at most 32 MiB')
  if (name.toLowerCase().endsWith('.bsp')) return input
  let paths = 0
  const files = unzipSync(input, {
    filter: e => {
      if (!/^(?:[\w-]+\/)*maps\/[\w-]+\.bsp$/i.test(e.name)) return false
      assert.ok(++paths === 1 && e.originalSize <= 32 << 20, 'Provide a single BSP file')
      return true
    },
  })
  assert.equal(paths, 1, 'Missing BSP file')
  return Buffer.from(Object.values(files)[0])
}

export function readGeometry(file) {
  const source = extract(file)
  assert.ok(source.length >= 124 && source.readInt32LE() === 30, 'Expected version 30')
  const sections = width.map((stride, n) => {
    const from = source.readUInt32LE(4 + n * 8),
      bytes = source.readUInt32LE(8 + n * 8)
    assert.ok(
      from + bytes <= source.length && (!bytes || from >= 124) && bytes % stride === 0,
      'Invalid section size',
    )
    return source.subarray(from, from + bytes)
  })
  const array = (id, fn, limit = 65535) => {
    const size = sections[id].length / width[id]
    assert.ok(size <= limit, 'Section too large')
    return Array.from({ length: size }, (_, i) =>
      fn(sections[id].subarray(i * width[id], (i + 1) * width[id])),
    )
  }
  assert.ok(sections[0].length <= 131072)
  const entities = [...sections[0].toString('latin1').matchAll(/\{([^{}]*)\}/g)].map(([, entry]) =>
    Object.fromEntries([...entry.matchAll(/"([^"]+)"\s*"([^"]*)"/g)].map(([, k, v]) => [k, v])),
  )
  assert.ok(entities.length <= 1024)
  const planes = array(1, d => [...vec3(d), d.readFloatLE(12)], 32768)
  const table = sections[2],
    n = table.readUInt32LE()
  assert.ok(n < 1024)
  const materials = Array.from({ length: n }, (_, i) => {
    const o = table.readInt32LE(4 + 4 * i)
    if (o === -1) return { name: '-', width: 64, height: 64 }
    assert.ok(o >= 0 && o + 40 <= table.length)
    const name = table
      .toString('latin1', o, o + 16)
      .split('\0')[0]
      .toLowerCase()
    const width = table.readUInt32LE(o + 16),
      height = table.readUInt32LE(o + 20)
    assert.ok(width > 0 && height > 0 && width <= 4096 && height <= 4096)
    return { name, width, height }
  })
  const vertices = array(3, d => vec3(d))
  const leaves = array(10, d => d.readInt32LE())
  const nodes = sections[5].length / 24
  function branch(id) {
    if (id >= 0) return safe(id, nodes)
    const kind = leaves[safe(~id, leaves.length)]
    return kind === -1 || kind === -6 ? kind : -2
  }
  const split = array(
    5,
    d => [safe(d.readInt32LE(), planes.length), branch(d.readInt16LE(4)), branch(d.readInt16LE(6))],
    32768,
  )
  const axes = array(6, d => ({
    u: [...vec3(d), d.readFloatLE(12)],
    v: [...vec3(d, 16), d.readFloatLE(28)],
    ...materials[safe(d.readInt32LE(32), n)],
  }))
  const edges = array(
    12,
    d => [safe(d.readUInt16LE(), vertices.length), safe(d.readUInt16LE(2), vertices.length)],
    256000,
  )
  const starts = array(
    13,
    d => {
      const i = d.readInt32LE()
      return edges[safe(Math.abs(i), edges.length)][Number(i < 0)]
    },
    512000,
  )
  const faces = array(7, d => {
    const first = d.readUInt32LE(4),
      number = d.readUInt16LE(8)
    assert.ok(number >= 3 && number < 256 && first + number <= starts.length)
    return {
      plane: safe(d.readUInt16LE(), planes.length),
      sign: d.readUInt16LE(2) ? -1 : 1,
      axis: safe(d.readUInt16LE(10), axes.length),
      points: starts.slice(first, first + number),
      offset: d.readInt32LE(16),
      styles: [...d.subarray(12, 16)].filter(x => x !== 255),
    }
  })
  function origin(e) {
    const vector = e?.origin?.trim().split(/\s+/).map(Number) ?? [0, 0, 0]
    assert.ok(vector.length === 3 && vector.every(v => Number.isFinite(v) && Math.abs(v) < 8192))
    return vector
  }
  const bodies = array(
    14,
    d => {
      const begin = d.readInt32LE(56),
        len = d.readInt32LE(60)
      assert.ok(begin >= 0 && begin + len <= faces.length && len >= 0)
      return {
        start: vec3(d),
        end: vec3(d, 12),
        root: integers(d, 36)[0],
        faces: faces.slice(begin, begin + len),
      }
    },
    400,
  )
  for (const [i, body] of bodies.entries()) {
    const item = i === 0 ? entities[0] : entities.find(e => e.model === '*' + i)
    body.kind = item?.classname
    body.move = i === 0 ? [0, 0, 0] : origin(item)
    body.lo = body.start.map((v, k) => v + body.move[k])
    body.hi = body.end.map((v, k) => v + body.move[k])
    body.middle = body.lo.map((v, k) => (v + body.hi[k]) / 2)
  }
  const spawns = entities
    .filter(x => ['info_player_start', 'info_player_deathmatch'].includes(x.classname))
    .map(e => [...origin(e), Number(e.classname !== 'info_player_start')])
  const digest = createHash('sha256').update(source).digest('hex')
  return {
    digest,
    sourceBytes: source.length,
    bodies,
    planes,
    split,
    axes,
    lighting: sections[8],
    vertices,
    spawns,
  }
}

// Partial cells are resolved by the original clipping planes. Doorways
// stay open and grilles start unlocked in this arena.
export function bakeGrid(map, cell = 16, faces = []) {
  const { bodies, planes, split } = map
  const { arrays: data, exports: solver } = load(
    read('web/goldsrc/hull.vey', 'utf8') + '\n;\n' + read('tools/arena-map/sun.vey', 'utf8'),
  )
  const bounds = bodies[0]
  const x0 = Math.floor(bounds.lo[0] / cell) * cell,
    z0 = Math.floor(-bounds.hi[1] / cell) * cell
  const nx = Math.ceil((bounds.hi[0] - x0) / cell),
    nz = Math.ceil((-bounds.lo[1] - z0) / cell)
  const columns = bodies.filter(
    x =>
      ['worldspawn', 'func_wall', 'func_vehicle'].includes(x.kind) ||
      (x.kind === 'func_breakable' && x.faces.some(f => map.axes[f.axis].name.includes('wood'))),
  )
  for (const [column, base] of [
    [planes, ['plane.x', 'plane.y', 'plane.z', 'plane.distance']],
    [split, ['split.planeID', 'split.positive', 'split.negative']],
  ]) {
    for (const [j, key] of base.entries())
      data[key].set(column.map(row => (column === split && row[j] === -6 ? -2 : row[j])))
  }
  for (const [j, part] of columns.entries()) {
    for (const [key, value] of Object.entries({
      root: safe(part.root, split.length),
      x0: part.lo[0],
      x1: part.hi[0],
      y0: part.lo[1],
      y1: part.hi[1],
      moveX: part.move[0],
      moveY: part.move[1],
      moveZ: part.move[2],
    })) {
      data['solid.' + key][j] = value
    }
  }
  const rows = solver.bake(nx, nz, x0, z0, cell, bounds.lo[2], bounds.hi[2], columns.length)
  assert.ok(rows > 0, 'Invalid column grid or interval budget exceeded (' + rows + ')')
  if (faces.length) {
    // Collision treats the sky as solid. Light probes need a third kind
    // of leaf to distinguish direct daylight from an occluded endpoint.
    for (const [i, [, a, b]] of split.entries()) {
      if (a === -6) data['split.positive'][i] = a
      if (b === -6) data['split.negative'][i] = b
    }
    for (const f of faces) {
      data.shine.set(f.data)
      solver.relight(f.u.n, f.v.n, ...lightingBasis(map, f))
      f.data.set(data.shine.subarray(0, f.data.length))
    }
  }
  return {
    nx,
    nz,
    x0,
    z0,
    cell,
    offsets: data.starts.slice(0, nx * nz + 1),
    spans: data.spans.slice(0, rows * 2),
  }
}

// Invert the two texture axes and the face plane. Starting slightly in
// front of each sample avoids hitting the surface that owns that sample.
function lightingBasis(map, f) {
  const { u, v } = map.axes[f.axis]
  const n = map.planes[f.plane],
    offset = map.bodies[f.part].move
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ]
  const p = cross(v, n),
    q = cross(n, u),
    r = cross(u, v)
  const d = u[0] * p[0] + u[1] * p[1] + u[2] * p[2]
  assert.ok(Math.abs(d) > 1e-8, 'Degenerate light projection')
  const position = p.map(
    (_, j) =>
      (p[j] * (f.u.start * 16 - u[3]) + q[j] * (f.v.start * 16 - v[3]) + r[j] * n[3]) / d +
      offset[j] +
      n[j] * f.sign * 1.25,
  )
  return [...position, ...p.map(x => (x * 16) / d), ...q.map(x => (x * 16) / d)]
}
