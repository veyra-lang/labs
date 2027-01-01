import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { KINDS, mounts, chassis } from '../web/rover-pack/kinds.mjs'
import { beltInstances, rollingBelt } from '../web/rover-pack/kinds/rolling-belt.mjs'
import { spec, plain, full } from '../web/rover-pack/upgrades.mjs'
import { Forge } from '../web/rover-pack/parts/forge.mjs'
import { LIME } from '../web/rover-pack/parts/metal.mjs'
import { guard, guardLine, guardRise } from '../web/rover-pack/parts/belt-shield.mjs'
import { models } from '../web/rover-pack/parts/kit.mjs'
import { parts } from '../web/rover-pack/parts.mjs'
import { Data, Paint, T } from './rover-parts-scene.mjs'

const solver = readFileSync(new URL('../web/rover-pack/sim/base.vey', import.meta.url), 'utf8')
const coefficient = name => Number(solver.match(new RegExp('const ' + name + ' = ([.0-9-]+)'))[1])
const BUMP = coefficient('FULL'),
  DROP = coefficient('DROOP')

// Exact minimum on each folded edge against an elliptical drive. Testing
// vertices alone misses an intersection midway along the upper return.
function distance(line, z, y, rz, ry = rz) {
  let least = Infinity
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1],
      b = line[i]
    const x = (a[0] - z) / rz,
      h = (a[1] - y) / ry
    const u = (b[0] - a[0]) / rz,
      v = (b[1] - a[1]) / ry
    const t = Math.max(0, Math.min(1, -(x * u + h * v) / (u * u + v * v)))
    const d = (x + u * t) ** 2 + (h + v * t) ** 2
    if (d < least) least = d
  }
  return (Math.sqrt(least) - 1) * Math.min(rz, ry)
}
function height(line, z) {
  if (z < line[0][0]) return Infinity
  for (let i = 1; i < line.length; i++) {
    const [zb, yb] = line[i]
    if (z <= zb) {
      const [za, ya] = line[i - 1]
      return ya + ((yb - ya) * (z - za)) / (zb - za)
    }
  }
  return Infinity
}
function lowest(path, p, side, lift, high, lean, roll) {
  const x = (side ? 1 : -1) * (p.wheel.x + 0.11)
  const c = Math.cos(lean),
    s = Math.sin(lean)
  return path.map(([z, top]) => {
    // Allow the full 10 mm of the rolled lip at every x, even along the
    // thinner inner skin. Then turn as the complete visual chassis does.
    const y = (top + lift - 0.01) * Math.cos(roll) + x * Math.sin(roll)
    return [z * c + y * s, high - 0.12 * lean + y * c - z * s]
  })
}

function step(options, results) {
  const { kind, wheels, springs } = options
  const build = { ...plain(), wheels, springs, tire: 'tracks', kit: 2 }
  const load = { kind, build }
  const p = mounts(load),
    shape = chassis(load)
  const travel = shape.travel * (1 + 0.7 * Math.max(0, spec(build, kind).springs - 0.5))
  const level = [DROP * travel, 0, BUMP * travel]
  const r = p.wheel.r,
    span = p.axles.at(-1)
  const yscale = r / 0.103
  const path = guardLine(p)
  const w = p.axles.length
  const roll = Array.from({ length: w * 2 }, () => ({ travel: 0, rest: 0 }))
  const chain = rollingBelt()
  const id = kind + '-' + wheels + '-' + springs
  function check(key, d, k, lean) {
    if (!results[key] || d < results[key].d) results[key] = { d, id, k, lean }
  }
  assert.ok(path.every(([z, y], i) => Number.isFinite(y) && (!i || z > path[i - 1][0])))
  for (const side of [0, 1]) {
    for (const wide of [false, true]) {
      const f = new Forge(1, p)
      guard(f, side ? 1 : -1, LIME, wide)
      const outside = Math.max(...f.p.filter((_, j) => j % 3 === 0).map(Math.abs))
      const rubber = p.track
        ? (0.056 * p.wheel.w) / 0.036
        : Math.max((0.044 * p.wheel.x) / 0.235, p.wheel.w)
      check('lateral', outside - p.wheel.x - rubber)
      assert.equal(f.centre, null)
      for (let i = 0; i < f.count; i++) {
        assert.equal(f.uv[i * 2], -24)
        assert.equal(f.uv[i * 2 + 1], side ? 1 : -1)
      }
    }
    for (let k = 0; k < 3 ** w; k++) {
      let top = 0
      for (let i = 0; i < w; i++) {
        const value = level[Math.floor(k / 3 ** i) % 3]
        roll[side + i * 2].travel = value
        roll[1 - side + i * 2].travel = level[0]
        top = Math.max(top, value)
      }
      for (const [lean, bank] of [
        [0, 0],
        [0.038, side ? -0.013 : 0.013],
        [-0.009, side ? -0.013 : 0.013],
      ]) {
        const high = p.up ?? 0
        const lift = guardRise(p, roll, side, high, lean, bank)
        const line = lowest(path, p, side, lift, high, lean, bank)
        // Actual tyre, drive hub and the axle at either extreme of the stroke.
        for (let i = 0; i < w; i++) {
          const y = p.wheel.y + high + roll[side + 2 * i].travel
          check('drive', distance(line, p.axles[i], y, r), k, lean)
        }
        // Measure all the actual moving tangents, including the two
        // outside corners of each link at two phases of the tread.
        chain.fit(p, roll, side, high, lean, bank)
        const links = p.track ? 52 : 56
        const pitch = chain.length / links
        const rubber = p.track ? 0.0175 : 0.008 * yscale
        let nose = Infinity,
          tail = Infinity,
          clip = Infinity,
          above = Infinity,
          step = Infinity
        let lastZ = 0,
          lastY = 0
        for (let j = 0; j <= links * 2; j++) {
          const { z, y, nz, ny } = chain.point((chain.length * j) / (2 * links))
          if (j) step = Math.min(step, pitch * 0.5 - Math.hypot(z - lastZ, y - lastY))
          lastZ = z
          lastY = y
          if (!Number.isFinite(nz + ny + z + y)) throw Error(id + ' invalid tangent')
          for (let a = 0; a < chain.count; a++) {
            const c = chain.wheels[a]
            clip = Math.min(clip, (z - c.z) * nz + (y - c.y) * ny - c.r)
          }
          for (let h = -1; h <= 1; h += 2) {
            const length = h * 0.542 * pitch
            const tip = z + rubber * nz + ny * length
            const crest = y + rubber * ny - nz * length
            if (ny >= 0) {
              nose = Math.min(nose, tip - line[0][0])
              tail = Math.min(tail, line.at(-1)[0] - tip)
            }
            above = Math.min(above, height(line, tip) - crest)
          }
        }
        if (clip < -1e-7 || step < -1e-7)
          throw Error(id + ' open or intersecting belt ' + [clip, step])
        check(p.track ? 'gooseFront' : 'front', nose, k, lean)
        check(p.track ? 'gooseRear' : 'rear', tail, k, lean)
        check(p.track ? 'goose' : 'capsule', above, k, lean)
        if (p.track) {
          const [z, y, r] = p.track.at(-1)
          check('idler', distance(path, z, y, r + 0.01), k, lean)
        } else {
          const ez = span,
            ey = p.wheel.y + high + top
          for (const sign of [-1, 1]) {
            check('caps', distance(line, sign * ez, ey, 0.108 * yscale), k, lean)
            check(
              'rollers',
              distance(line, (sign * ez) / 2, ey + 0.062 * yscale, 0.033 * yscale),
              k,
              lean,
            )
          }
        }
      }
    }
  }
}
test('guards clear both drive ends, the capsule, return rollers and Goose through full travel', t => {
  const results = {}
  for (const { id: kind } of KINDS)
    for (let wheels = 0; wheels <= 4; wheels++)
      for (let springs = 0; springs <= 4; springs++) step({ kind, wheels, springs }, results)
  t.diagnostic(JSON.stringify(results))
  for (const [what, min] of Object.entries(results))
    assert.ok(min.d > 0.005, what + ' ' + JSON.stringify(min))
})

test('compressed guards clear side pods, intakes, tanks, trusses and wings', t => {
  const worst = {}
  for (const { id: kind } of KINDS)
    for (const wheels of [0, 4])
      for (const springs of [0, 4]) {
        const build = {
          ...full('tracks', 'diesel'),
          wheels,
          springs,
          tank: 3,
          kit: wheels === springs ? 4 : 2,
          wing: wheels === springs ? 4 : 0,
        }
        const load = { kind, build },
          p = mounts(load),
          { body } = models(build, 1, p)
        const path = guardLine(p)
        const travel =
          chassis(load).travel * (1 + 0.7 * Math.max(0, spec(build, kind).springs - 0.5))
        const axles = Array.from({ length: p.axles.length * 2 }, (_, i) => ({
          travel: travel * (i < 2 ? DROP : BUMP),
          rest: 0.005,
        }))
        const names = ['pod', 'saddle', 'truss', 'canard', 'dive', 'duct']
        const skirts = body.parts.filter(x => x.name.startsWith('skirt-'))
        assert.equal(skirts.length, 2)
        for (const { first, last, name } of body.parts) {
          const id = name.split('-')[0]
          if (!names.includes(id)) continue
          const side = Number(name.endsWith('-right'))
          const lift = guardRise(p, axles, side, p.up ?? 0, 0.038, side ? -0.013 : 0.013)
          for (let i = first * 3; i < last * 3; i += 3) {
            const x = Math.abs(body.p[i]),
              y = body.p[i + 1],
              z = body.p[i + 2]
            if (x < p.hull.w - 0.002 || z < path[0][0] || z > path.at(-1)[0]) continue
            const d = y - lift - height(path, z) - 0.005
            if (!worst[id] || d < worst[id].d) worst[id] = { kind, wheels, springs, d }
          }
        }
      }
  t.diagnostic(JSON.stringify(worst))
  for (const part of ['pod', 'saddle', 'truss', 'canard', 'dive', 'duct'])
    assert.ok(worst[part]?.d > 0.005, part + ' ' + JSON.stringify(worst[part]))
})

// Build actual player and low-detail opponent rigs on the headless scene.
// Their mesh can be shared, but no spring or movement state is shared.
test('one side follows a single compressed wheel and returns on refit', () => {
  const camera = new T.Group()
  camera.position.set(0, 1, 2.6)
  const pack = { types: { mounts }, profile: { looks: {} } }
  const shadows = []
  class Depth {
    constructor() {
      shadows.push(this)
    }
    dispose() {
      this.disposed = true
    }
  }
  parts(
    { T, yard3d: { Depth }, parts3d: { Data }, race: () => null, stage: () => ({ camera }) },
    pack,
  )
  const scene = new T.Group()
  function rig(hero) {
    const root = new T.Group(),
      lid = new T.Group(),
      material = new Paint()
    const build = { ...plain(), tire: 'tracks', kit: 2, springs: 3, wheels: 2 }
    const loadout = { kind: 'courier', build, skin: 0 }
    root.userData ??= {}
    root.userData.stand = mounts
    const wheels = {
      wheels: new T.Mesh(pack.tire(1, loadout)),
      struts: new T.Mesh(pack.leg(1, loadout)),
    }
    root.add(lid, wheels.wheels, wheels.struts)
    scene.add(root)
    const kit = pack.fit({
      root,
      lid,
      material,
      loadout,
      wheels,
      hero,
      quality: hero ? 1 : 0,
      belts: null,
    })
    const car = {
      x: 0,
      y: 0,
      z: 0,
      yaw: 0,
      pitch: 0,
      speed: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      boost: 0,
      wheels: Array.from({ length: 6 }, () => ({ load: 1, surface: 0, travel: 0 })),
    }
    let frame = 0
    function update(axle = -1) {
      car.wheels.forEach((w, i) => (w.travel = i === axle ? 0.11 : 0))
      kit.update(car, ++frame / 60)
    }
    update()
    return { kit, build, update, lift: material.userData.rig.snout.value }
  }
  const a = rig(true),
    b = rig(false)
  for (const { lift } of [a, b]) assert.deepEqual([lift.z, lift.w], [0, 0])
  assert.equal(shadows.length, 1)
  const shader = { uniforms: {}, vertexShader: '#include <begin_vertex>' }
  shadows[0].onBeforeCompile(shader)
  assert.equal(shader.uniforms.snout.value, a.lift)
  assert.match(shader.vertexShader, /snout\.z/)
  a.update(2)
  assert.ok(a.lift.z > 0.09 && a.lift.w === 0)
  assert.equal(b.lift.z, 0)
  b.update(5)
  assert.ok(b.lift.w > 0.09 && b.lift.z === 0)
  assert.equal(a.lift.w, 0)
  a.update()
  assert.deepEqual([a.lift.z, a.lift.w], [0, 0])
  b.kit.wear({ ...b.build, tire: 'road' })
  b.update(1)
  assert.deepEqual([b.lift.z, b.lift.w], [0, 0])
  b.kit.wear(b.build)
  b.update(3)
  assert.ok(b.lift.w > 0.09 && b.lift.z === 0)
  a.kit.dispose()
  b.kit.dispose()
  assert.equal(shadows[0].disposed, true)
  assert.equal(pack.parts.kits.length, 0)
})

// Exercise the exact matrices read by the display and the dirt pass.
// Raising a wheel must move the drive by the same number of millimetres,
// even when the tire radius has changed. The top idler moves with the tub.
test('belt instances follow hubs without a second scale or a spin seam', () => {
  const mesh = () => ({
    frames: [],
    instanceMatrix: {},
    setMatrixAt(i, m) {
      this.frames[i] = m.row
    },
  })
  const near = (v, expected) => assert.ok(Math.abs(v - expected) < 1e-8, v + ' vs ' + expected)
  for (const { id: kind } of KINDS) {
    const m = mounts({ kind, build: full('tracks') })
    const root = { userData: { mounts: m } },
      belt = mesh(),
      rollers = m.track ? null : mesh()
    const links = m.track ? 52 : 56,
      matrix = {
        set(...row) {
          this.row = row
        },
      }
    const guide = beltInstances({ root, belt, links, pitch: 0.031, rollers, matrix })
    const wheels = Array.from({ length: m.axles.length * 2 }, (_, i) => ({
      travel: i % 2 ? -0.06 : 0.082,
      rest: 0.003,
      spin: 0,
    }))
    const car = { wheels }
    const pose = m.track ? guide.afterBody() : guide.update
    if (m.track) {
      guide.update(car)
      assert.equal(belt.frames.length, 0, 'idlers wait for the tub transform')
    }
    pose(car)
    const original = belt.frames.slice()
    assert.equal(original.length, 2 * links)
    for (const row of original) {
      assert.ok(row.every(Number.isFinite))
      assert.ok(row[0] * (row[5] * row[10] - row[6] * row[9]) > 0, 'positive orientation')
      near(Math.abs(row[3]), m.wheel.x)
    }
    if (rollers) assert.equal(rollers.frames.length, 4)
    const loop = rollingBelt().fit(m, wheels, 0)
    near(loop.wheels[0].y, (m.track ? m.track[0][1] : m.wheel.y + m.up) + 0.085)
    if (m.track) {
      near(loop.wheels[3].y, m.track.at(-1)[1] + m.up)
      const idle = loop.fit(m, null, 0)
      near(idle.wheels[3].y, m.track.at(-1)[1] + m.up)
    }
    for (const w of wheels) w.spin = 2 * Math.PI
    pose(car)
    for (const [i, row] of belt.frames.entries())
      for (let k = 0; k < 16; k++) near(row[k], original[i][k])
    for (let i = 0; i < wheels.length; i += 2) wheels[i].travel += 0.021
    pose(car, m.up + 0.021)
    for (let i = 0; i < links; i++) {
      near(belt.frames[i][7], original[i][7] + 0.021)
      if (!m.track) near(belt.frames[links + i][7], original[links + i][7])
    }
  }
})
