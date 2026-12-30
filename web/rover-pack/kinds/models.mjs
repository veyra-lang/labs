// The models of all kinds, built from the numbers in kinds.mjs. Works in the page
// and in Node: `game` brings the mesh builder and the tires of the game.
import { DEFAULT, MOUNTS } from '../kinds.mjs'
import { tools } from './tools.mjs'
import * as pebble from './pebble.mjs'
import * as picnic from './picnic.mjs'
import * as pip from './pip.mjs'
import * as barrow from './barrow.mjs'
import * as cupid from './cupid.mjs'

const BODIES = { pebble, picnic, pip, barrow, cupid }

/**
 * The knee of a leg of two equal links between two points, bent along `to` in z.
 * Points are [x, y, z].
 */
export function knee(hip, foot, long, to) {
  const d = foot.map((v, i) => v - hip[i])
  const far = Math.hypot(...d)
  const out = Math.sqrt(Math.max(0, long * long - (far * far) / 4))
  // Across the leg, in the plane of the leg and the z axis.
  const n = [(-d[2] * d[0]) / far, (-d[2] * d[1]) / far, far - (d[2] * d[2]) / far]
  const l = Math.hypot(...n) || 1
  return hip.map((v, i) => v + d[i] / 2 + (to * out * n[i]) / l)
}
export const LINK = 0.2

/** game: { Build, ink, lens, bolt, tire(detail, loadout) -> { mesh, fits } } */
export function models(game) {
  const t = tools(game)
  const build = (detail, id, part) => {
    const b = new game.Build(detail)
    const mark = BODIES[id][part](b, MOUNTS[id], t)
    b.region = 0
    return { b, mark }
  }
  const has = (id, part) => id !== DEFAULT && !!BODIES[id]?.[part]
  return {
    has,
    /** Meshes under construction; the paint still has to lay out the painted sides. */
    tub: (detail, id) => build(detail, id, 'tub').b,
    lid: (detail, id) => build(detail, id, 'lid'),
    parcel(detail, id) {
      const b = new game.Build(detail)
      t.parcel(b, MOUNTS[id].cargo)
      return b.geometry()
    },
    /** A wheel in metres, its axis along y, the outer side up. */
    wheel(detail, id, loadout) {
      const { r, w } = MOUNTS[id].wheel
      const { mesh, fits } = game.tire(detail, loadout)
      if (!fits) mesh.scale(r / 0.103, w / 0.037, r / 0.103)
      if (!has(id, 'rim')) return mesh
      const b = new game.Build(detail)
      const copy = (list, name) => {
        for (const v of mesh.attributes[name].array) list.push(v)
      }
      copy(b.points, 'position')
      copy(b.normals, 'normal')
      copy(b.colours, 'color')
      copy(b.finishes, 'finish')
      copy(b.uv, 'uv')
      for (const i of mesh.index.array) b.indices.push(i)
      mesh.dispose()
      b.region = 4
      BODIES[id].rim(b, MOUNTS[id], t)
      return b.geometry()
    },
    /** The rim of a kind alone, or null. */
    rim(detail, id) {
      if (!has(id, 'rim')) return null
      const b = new game.Build(detail)
      b.region = 4
      BODIES[id].rim(b, MOUNTS[id], t)
      return b.geometry()
    },
    /** A leg in the frame of the game, or one link of a leg with joints. */
    leg(detail, id) {
      if (!has(id, 'link')) return build(detail, id, 'leg').b.geometry()
      const b = new game.Build(detail)
      BODIES[id].link(b, LINK, t)
      return b.geometry()
    },
  }
}
