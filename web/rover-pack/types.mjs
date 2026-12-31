// Kinds of rovers: another body, other wheels, the same parts and the same paint.
// Called once, after the hooks in pack.mjs exist. It may add hooks and wrap old ones.
import * as kinds from './kinds.mjs'
import { models } from './kinds/models.mjs'
import { LIGHT } from './tail.mjs'
import { at as along, pieces } from './kinds/belt.mjs'
import { addKind } from './paint/shell.mjs'

export * from './kinds.mjs'
const { DEFAULT, MOUNTS, SHELLS, kindOf, mounts } = kinds
const QUARTER = Math.PI / 2

// Where the game itself turns the lid, and the middle of a lid that flew off.
const STOCK = { hinge: [0, 0.58, -0.155], middle: [0, 0.5825, 0.119] }

export function types(host, pack) {
  const { T } = host
  const game = host.types3d
  for (const [kind, box] of Object.entries(SHELLS)) if (kind !== DEFAULT) addKind(kind, box)
  const make = models({
    ...game,
    // The area parts brings its own tires, already in the size of the kind.
    tire(detail, loadout) {
      const own = pack.tire?.(detail, loadout)
      return own ? { mesh: own, fits: true } : { mesh: game.tire(detail, loadout.tires) }
    },
  })
  // The game builds a rover in one go; between tub() and dress() this is its kind.
  let now = null
  let stand = MOUNTS[DEFAULT] // its places, with its wheels and springs

  /** What the material of a rover has to know about its kind. */
  const look = m => ({
    kindAxles: {
      value: new T.V4(m.axles[0], m.axles[1], m.axles[2] ?? 9, m.axles.length - 1),
    },
    kindLight: {
      value: new T.V4((m.brake.y0 + m.brake.y1) / 2, m.rear.z - 0.02, m.brake.w - 0.01, 0),
    },
    kindBody: {
      value: new T.V4(0, m.wheel.r + 0.002, m.arch.x > m.hull.w ? 1 : 0.35, m.neck ?? 0),
    },
    kindLook: { value: new T.V4(0, 0, 1, 0) },
  })
  const stock = () => ({
    kindAxles: { value: new T.V4(-0.286, 0, 0.286, 2) },
    kindLight: { value: new T.V4(LIGHT.y, 0.361, LIGHT.hw, LIGHT.r) },
    kindBody: { value: new T.V4(1, 0.105, 1, 0) },
    kindLook: { value: new T.V4(0, 0, 1, 0) },
  })

  /** The wheels and their legs, for as many axles as the kind has. */
  function wheels(root, loadout, detail, material) {
    let m = mounts(loadout)
    const kind = kindOf(loadout)
    const leg = pack.leg?.(detail, loadout) ?? (now && make.leg(detail, now, m))
    // Without the parts of the garage the game makes the wheels of its own rover.
    if (!leg) return null
    const n = m.axles.length * 2
    const tires = new T.Instanced(make.wheel(detail, kind, loadout, m), material, n)
    const legs = new T.Instanced(leg, material, n)
    Object.assign(root.userData, { kind, mounts: m, loadout })
    tires.name = 'Six independently driven tires'
    legs.name = 'Independent dampers and drive arms'
    for (const mesh of [tires, legs]) mesh.castShadow = mesh.receiveShadow = true
    root.add(tires, legs)
    const at = new T.Matrix()
    const turn = new T.Quat()
    const lay = new T.Quat()
    const [axis, across] = [new T.V3(0, 0, 1), new T.V3(1, 0, 0)]
    // Other wheels or springs in the garage: the next picture has them.
    root.userData.stand = next => {
      m = root.userData.mounts = mounts(next)
      const up = m.up ?? 0
      const k = material.userData.kind
      if (k) {
        k.kindAxles.value.set(m.axles[0], m.axles[1], m.axles[2] ?? 9, m.axles.length - 1)
        k.kindBody.value.y = m.wheel.r + 0.002
      }
      const mud = root.userData.mud
      if (mud) dirtOf(m, mud)
      const lips = root.getObjectByName('Frozen wheel arch lips')
      if (lips) lips.position.y = up
      return m
    }
    // Inside a belt there is less room.
    const round = m.track ? 0.82 : 1
    const [spot, size] = [new T.V3(), new T.V3(round, 1, round)]
    function update(car) {
      for (let i = 0; i < n; i++) {
        const wheel = car.wheels?.[i]
        const side = i % 2 ? 1 : -1
        const along = m.axles[i >> 1]
        const up = (wheel?.travel ?? 0) + (wheel?.rest ?? 0)
        const height = m.wheel.y + (m.up ?? 0) + up
        turn.setFromAxisAngle(across, -(wheel?.spin || 0) * (car.gear ?? 1))
        lay.setFromAxisAngle(axis, -side * QUARTER)
        at.compose(spot.set(side * m.wheel.x, height, along), turn.multiply(lay), size)
        tires.setMatrixAt(i, at)
        const long = m.leg.y - m.wheel.y
        at.makeRotationY(side < 0 ? Math.PI : 0)
        at.elements[5] = Math.max(0.3, (long - up) / long)
        at.setPosition(0, m.leg.y + (m.up ?? 0), along)
        legs.setMatrixAt(i, at)
      }
      tires.instanceMatrix.needsUpdate = legs.instanceMatrix.needsUpdate = true
    }
    return { update, wheels: tires, struts: legs }
  }

  // The simulation of the game has six wheels under every rover. As long as it
  // drives a kind with four, its first and its last axle count.
  const four = (car, r) => {
    const w = car.wheels
    if (w?.length !== 6) return car
    const view = Object.create(car)
    view.wheels = [w[0], w[1], w[4], w[5]]
    // They turn as fast as wheels of 10.5 cm.
    view.gear = 0.105 / r
    return view
  }
  const between = (a, b) => ({
    travel: 0,
    load: 0,
    contactY: (a.contactY + b.contactY) / 2,
    grade: (a.grade + b.grade) / 2,
    bank: (a.bank + b.bank) / 2,
  })
  /** The belts of the game want three pairs. */
  const six = car => {
    const w = car.wheels
    if (w?.length !== 4) return car
    const view = Object.create(car)
    view.wheels = [w[0], w[1], between(w[0], w[2]), between(w[1], w[3]), w[2], w[3]]
    return view
  }

  // The belts of the game run around the wheels of its own rover: stretch them.
  function belts(root, detail, material, usual) {
    const { kind } = root.userData
    if (root.userData.belts || !kind) return null
    if (MOUNTS[kind].track) return (root.userData.track ??= tracks(root, kind, detail, material))
    const group = new T.Group()
    group.name = 'Independent linked tracks of a kind'
    group.userData.belts = true
    const size = [1, 1, 1]
    let fits = null
    // They run around whatever wheels the rover has at the moment.
    function stretch() {
      const m = root.userData.mounts
      if (fits === m) return
      fits = m
      const { wheel, axles } = m
      size[0] = wheel.x / 0.235
      size[1] = wheel.r / 0.103
      size[2] = (axles.at(-1) + wheel.r) / (0.286 + 0.103)
      group.scale.set(...size)
    }
    stretch()
    root.add(group)
    const made = usual(group, detail, material)
    // Mud and snow look here for the links of the belts, in the frame of the rover.
    const array = new Float32Array(made.belt.instanceMatrix.array.length)
    return {
      links: made.links,
      belt: { instanceMatrix: { array } },
      update(car) {
        stretch()
        made.update(six(car))
        const from = made.belt.instanceMatrix.array
        for (let i = 0; i < array.length; i++) array[i] = from[i] * (size[i % 4] ?? 1)
      },
    }
  }

  const LINKS = 52
  /** The belts of a kind that always runs on them. */
  function tracks(root, kind, detail, material) {
    const { track, axles } = MOUNTS[kind]
    const line = pieces(track)
    const pitch = line.at(-1).end / LINKS
    const pads = l => make.link(detail, pitch, l?.build?.tire)
    const mesh = new T.Instanced(pads(root.userData.loadout), material, 2 * LINKS)
    // Other tires from the shop are other pads on this belt.
    root.userData.pads = loadout => {
      mesh.geometry.dispose()
      mesh.geometry = pads(loadout)
    }
    mesh.name = 'Packed rubber of two tracks'
    mesh.castShadow = mesh.receiveShadow = true
    root.add(mesh)
    const last = axles.length - 1
    const at = new T.Matrix()
    const [x, y, z] = [new T.V3(1, 0, 0), new T.V3(), new T.V3()]
    return {
      links: LINKS,
      belt: mesh,
      update(car) {
        const { wheel } = root.userData.mounts
        const wide = wheel.w / MOUNTS[kind].wheel.w
        for (const side of [0, 1]) {
          const w = axle => car.wheels?.[side + 2 * axle]
          const up = axle => (w(axle)?.travel ?? 0) + (w(axle)?.rest ?? 0)
          const [front, back] = [up(0), up(last)]
          const go = ((((w(1)?.spin ?? 0) * wheel.r) / pitch) % 1) + 1
          for (let i = 0; i < LINKS; i++) {
            const [pz, py, nz, ny] = along(line, ((i + go) % LINKS) * pitch)
            const share = (pz - axles[0]) / (axles[last] - axles[0])
            y.set(0, ny, nz)
            z.set(0, -nz, ny)
            at.makeBasis(x.set(wide, 0, 0), y, z)
            at.setPosition((side ? 1 : -1) * wheel.x, py + front + (back - front) * share, pz)
            mesh.setMatrixAt(side * LINKS + i, at)
          }
        }
        mesh.instanceMatrix.needsUpdate = true
      },
    }
  }
  const belted = pack.belted ?? (loadout => loadout.tires === 3)
  pack.belted = loadout => !!MOUNTS[kindOf(loadout)].track || belted(loadout)

  let born = 0
  /** The last step of building a rover: everything that hangs on places of the body. */
  function dress({ root, material }) {
    const kind = now
    now = null
    const point = ([a, b, c]) => new T.V3(a, b, c)
    const m = root.userData.mounts ?? stand
    // A lid that is loose rattles around an engine that stands on the frame. It opens
    // only as far as there is room.
    const held = car => {
      const most = root.userData.play
      if (most == null || car.lid === 2 || !(car.lidAngle > 0)) return car
      return { ...car, lidAngle: Math.min(car.lidAngle, most * Math.min(1, car.lidAngle * 2.5)) }
    }
    const uniforms = (material.userData.kind ??= kind ? look(m) : stock())
    root.userData.stand?.(root.userData.loadout)
    if (!kind) {
      return {
        hinge: point(STOCK.hinge),
        middle: point(STOCK.middle),
        pose: held,
      }
    }
    root.getObjectByName('Flexible mast')?.position.set(...m.pennant)
    const eyes = uniforms.kindLook.value
    const own = ((born++ * 0.618) % 1) * 5
    let last = 0
    return {
      hinge: point([0, ...m.hinge]),
      middle: point([0, m.lid.y - 0.03, (m.lid.z0 + m.lid.z1) / 2]),
      pose(car, time = 0) {
        const step = Math.min(0.1, Math.max(0, time - last))
        last = time
        const ease = 1 - Math.exp(-step * 9)
        eyes.x += (Math.max(-1, Math.min(1, car.steer || 0)) - eyes.x) * ease
        eyes.y += ((car.brake > 0.3 ? -0.5 : 0) - eyes.y) * ease
        // A blink now and then; wide open or laughing while the turbo burns.
        const beat = (time + own) % 4.3
        eyes.z = beat < 0.16 ? Math.abs(beat / 0.08 - 1) : 1
        eyes.w += ((car.boost > 0 || car.finished ? 1 : 0) - eyes.w) * ease
        return held(m.axles.length === 2 ? four(car, m.wheel.r + 0.002) : car)
      },
    }
  }

  /** Where dirt sticks to the wheels, in the frame of the rover. */
  function dirtOf(m, out) {
    out.axles = m.axles
    out.r = m.wheel.r - 0.001
    out.y = m.wheel.r + 0.002
    out.x = m.wheel.x - 0.031
    out.up = m.up ?? 0
    return out
  }
  const standOf = i => mounts(host.race()?.players?.[i]?.loadout)

  pack.types = {
    ...kinds,
    tub(detail, loadout) {
      const kind = kindOf(loadout)
      now = make.has(kind, 'tub') ? kind : null
      stand = mounts(loadout)
      return now && pack.vinyl(make.tub(detail, now), now).geometry()
    },
    lid(detail) {
      if (!now) return null
      const { b, mark } = make.lid(detail, now)
      const mesh = pack.vinyl(b, now).geometry()
      mesh.userData.badgeStart = mark
      return mesh
    },
    parcel: detail => now && make.parcel(detail, now),
    wheels,
    belts,
    /** Dirt on the tires: where the axles are, how big the wheels, no lumps on arches. */
    dirt() {
      return dirtOf(stand, { arches: !now })
    },
    /** The ghost of a time attack is the rover that drove the lap. */
    ghost(loadout) {
      const chase = host.race()?.chase
      return chase ? { ...loadout, kind: kindOf(chase) } : loadout
    },
    /** Where the camera on the roof of rover `i` is: [depth, height]. */
    seat(i) {
      const { seat, up = 0 } = standOf(i)
      return up ? [seat[0], seat[1] + up] : seat
    },
    /** Where the pennant of rover `i` begins: its lamp shines on the road. */
    foot(i) {
      const { pennant, up = 0 } = standOf(i)
      const [x, y, z] = pennant
      return [x, y + 0.085 + up, z]
    },
    get now() {
      return now
    },
    look: stock,
    dress,
    /** For the area parts: the geometry of a rim alone, of one leg (null = as before). */
    rim: (detail, loadout) => make.rim(detail, kindOf(loadout)),
    leg: (detail, loadout) =>
      make.has(kindOf(loadout), 'tub') ? make.leg(detail, kindOf(loadout), mounts(loadout)) : null,
  }
}
