// Things of the scenery that move on every island: boats on the waves, cable
// cars, the load of a crane, strings of lamps and small flags in the wind.
//
// The game builds all scenery into large still meshes. While it builds one of
// these things it asks for a mesh of its own here and gets one.
import { BULB_F, BULB_V, ROPE_F, ROPE_V, rope } from './fest.mjs'

const TAU = Math.PI * 2
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const smooth = v => ((v = clamp(v)), v * v * (3 - 2 * v))

/** There and back between -1 and 1 with a rest at both ends. */
export function ferry(time, period, rest) {
  const t = (((time / period) % 1) + 1) % 1
  const way = t < 0.5 ? t * 2 : 2 - t * 2
  return smooth((way - rest) / (1 - 2 * rest)) * 2 - 1
}

export function motion(T, W, n) {
  const loose = []
  const wires = []
  const bulbs = []
  const flags = []
  const colour = new T.Color()
  const root = new T.Group()
  root.name = 'Moving things'

  /** An empty mesh that turns and slides around `pivot`. */
  function part(kind, pivot, data) {
    const out = new (n.batch('structure', pivot).constructor)()
    loose.push({ kind, pivot: { x: pivot.x, y: pivot.y, z: pivot.z }, out, ...data })
    return out
  }
  /** The stage for one builder of the game: everything lands in the same mesh. */
  function only(out, stage = n) {
    const copy = Object.create(stage)
    copy.batch = () => out
    return copy
  }

  const self = {
    boat(s, out) {
      const p = n.edge(s, -1, out)
      p.y = n.seaLevel + 0.18
      return only(part('boat', p, { phase: s * 1.7, yaw: p.yaw }))
    },
    gondola(at, u) {
      const pivot = W.turn(at, u, 5.06, u > 0 ? 0.76 : -0.76)
      const reach = at.width + 0.9
      return part('gondola', pivot, { yaw: at.yaw, u, reach, way: Math.sign(u) })
    },
    /** The load of a crane at `at`: the stage and the mesh for its parts. */
    crane(at) {
      const more = { yaw: at.yaw, phase: at.s ?? 0, before: 0, swing: 0 }
      const out = part('crane', W.turn(at, -0.54, 7.65, 0), more)
      return { stage: only(out), out }
    },
    /** A string of lamps. It replaces the still one of the game. */
    wire(a, b, sag, colours, step) {
      const long = a.distanceTo(b)
      const phase = wires.length * 1.7
      wires.push({ a, b, sag, phase, kind: 0 })
      const count = Math.max(2, Math.floor(long / step))
      for (let k = 1; k < count; k++)
        bulbs.push({
          a,
          b,
          hang: [k / count, sag + 0.066, phase, 0.036],
          colour: colours[k % colours.length],
        })
      return true
    },
    flag(p, side, k) {
      n.batch('structure', p).rod(W.up(p, -0.16), W.up(p, 1.28), 0.018, 0x534151, 10, 0.014)
      flags.push({ p, side, colour: [0xc4e7ba, 0xff6310, 0xffbf45][((k % 3) + 3) % 3] })
      return true
    },
    /** Called when all scenery stands. */
    finish() {
      for (const x of loose) {
        const { pos } = x.out
        for (let k = 0; k < pos.length; k += 3) {
          pos[k] -= x.pivot.x
          pos[k + 1] -= x.pivot.y
          pos[k + 2] -= x.pivot.z
        }
        const mesh = x.out.bake(n.materials.structure)
        x.out = null
        if (!mesh) continue
        mesh.name = 'Moving ' + x.kind
        mesh.matrixAutoUpdate = true
        mesh.receiveShadow = true
        mesh.castShadow = x.kind === 'crane' && n.quality > 0
        mesh.position.set(x.pivot.x, x.pivot.y, x.pivot.z)
        root.add(mesh)
        x.mesh = mesh
      }
      if (wires.length) lamps()
      if (flags.length) cloth()
      n.root.add(root)
    },
    update(time, dt) {
      for (let k = 0; k < loose.length; k++) {
        const x = loose[k]
        const { mesh } = x
        if (mesh) MOVES[x.kind](x, mesh, time, dt)
      }
    },
  }

  function lamps() {
    const { clock, quality } = n
    const flat = (list, get) => new Float32Array(list.flatMap(get))
    const point = key => o => [o[key].x, o[key].y, o[key].z]
    const one = new T.Plane(1, 1)
    const uniforms = { seconds: clock }
    const m = new T.Instanced(
      one,
      new T.Shader({
        vertexShader: BULB_V,
        fragmentShader: BULB_F,
        uniforms,
        transparent: true,
        depthWrite: false,
        blending: 2,
        fog: false,
      }),
      bulbs.length,
    )
    const put = (name, size, list) => one.setAttribute(name, new T.InstancedAttribute(list, size))
    put('from', 3, flat(bulbs, point('a')))
    put('to', 3, flat(bulbs, point('b')))
    put(
      'hang',
      4,
      flat(bulbs, o => o.hang),
    )
    put(
      'tint',
      3,
      flat(bulbs, o => {
        const c = colour.set(o.colour)
        return [c.r * 2.3, c.g * 2.3, c.b * 2.3]
      }),
    )
    put('beat', 1, new Float32Array(bulbs.length).fill(-1))
    sphere(m, wires)
    m.renderOrder = 5
    m.name = 'Lamps on wires'
    root.add(m)
    rope(
      T,
      wires,
      root,
      new T.Shader({
        vertexShader: ROPE_V,
        fragmentShader: ROPE_F,
        uniforms,
        side: 2,
        fog: false,
      }),
      Math.random,
      quality,
      quality ? [12, 4] : [8, 3],
    )
  }

  /** Everything on wires is one mesh: it is always near, so it is never culled. */
  function sphere(mesh) {
    mesh.frustumCulled = false
  }

  function cloth() {
    const g = new T.Plane(0.46, 0.31, 7, 2)
    const at = g.attributes.position.array
    for (let k = 0; k < at.length; k += 3) {
      at[k] += 0.23
      // It gets narrow at the free end.
      at[k + 1] = at[k + 1] * (1 - at[k] * 1.5) - at[k] * 0.13
    }
    const material = new W.Lambert({ side: 2 })
    material.customProgramCacheKey = () => 'rally-flag'
    material.onBeforeCompile = s => {
      s.uniforms.seconds = n.clock
      s.vertexShader =
        'uniform float seconds;\n' +
        s.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float ph=instanceMatrix[3].x*1.7+instanceMatrix[3].z;
          float sway=sin(seconds*6.1-position.x*13.+ph)*.6+sin(seconds*3.7-position.x*7.+ph*2.)*.4;
          transformed.z+=sway*.2*position.x;
          transformed.y+=.03*sin(seconds*2.3+ph)*position.x;`,
        )
      s.fragmentShader = s.fragmentShader.replace(
        '#include <opaque_fragment>',
        'outgoingLight+=diffuseColor.rgb*.09;\n#include <opaque_fragment>',
      )
    }
    const m = new T.Instanced(g, material, flags.length)
    const matrix = new T.Matrix()
    const turn = new T.Quat()
    const size = new T.V3(1, 1, 1)
    const Y = new T.V3(0, 1, 0)
    flags.forEach(({ p, side, colour: c }, k) => {
      // The wind blows the same way on the whole island.
      turn.setFromAxisAngle(Y, 0.6 + side * 0.12)
      matrix.compose(W.up(p, 1.12), turn, size)
      m.setMatrixAt(k, matrix)
      m.setColorAt(k, colour.set(c))
    })
    m.frustumCulled = false
    m.name = 'Flags'
    root.add(m)
  }

  return self
}

const MOVES = {
  boat({ pivot, phase, yaw }, mesh, time) {
    const t = time + phase
    mesh.position.y = pivot.y + 0.05 * Math.sin(t * 0.9) + 0.03 * Math.sin(t * 1.7 + 1)
    // It rolls about its own length, which lies across the view from the road.
    const roll = 0.055 * Math.sin(t * 0.8 + 0.6) + 0.02 * Math.sin(t * 2.1)
    const pitch = 0.03 * Math.sin(t * 1.1)
    mesh.rotation.set(
      roll * Math.sin(yaw) + pitch * Math.cos(yaw),
      0.04 * Math.sin(t * 0.21),
      -roll * Math.cos(yaw) + pitch * Math.sin(yaw),
    )
  },
  gondola({ pivot, yaw, u, reach, way }, mesh, time) {
    const x = ferry(time, 34, 0.12) * way * reach - u
    mesh.position.x = pivot.x + Math.cos(yaw) * x
    mesh.position.z = pivot.z + Math.sin(yaw) * x
    const swing = 0.03 * Math.sin(time * 1.6 + way)
    mesh.rotation.set(-swing * Math.sin(yaw) * way, 0, swing * Math.cos(yaw))
  },
  crane(x, mesh, time, dt) {
    const { pivot, yaw } = x
    const move = -0.25 + 1.05 * ferry(time + x.phase, 26, 0.14)
    // The load hangs behind the trolley and swings out.
    const speed = dt > 0 ? (move - x.before) / Math.max(dt, 1 / 120) : 0
    if (dt > 0) x.before = move
    x.swing += (-clamp(speed, -1, 1) * 0.09 - x.swing) * clamp(dt * 1.4)
    const a = x.swing + 0.012 * Math.sin((time * TAU) / 3.1)
    mesh.position.x = pivot.x + Math.cos(yaw) * move
    mesh.position.z = pivot.z + Math.sin(yaw) * move
    mesh.rotation.set(-a * Math.sin(yaw), 0, a * Math.cos(yaw))
  },
}
