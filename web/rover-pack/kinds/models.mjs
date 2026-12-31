// The models of all kinds, built from the numbers in kinds.mjs. Works in the page
// and in Node: `game` brings the mesh builder and the tires of the game.
import { DEFAULT, MOUNTS } from '../kinds.mjs'
import { tools } from './tools.mjs'
import * as rookie from './rookie.mjs'
import * as loaf from './loaf.mjs'
import * as pebble from './pebble.mjs'
import * as picnic from './picnic.mjs'
import * as pip from './pip.mjs'
import * as barrow from './barrow.mjs'
import * as cupid from './cupid.mjs'
import * as goose from './goose.mjs'

const BODIES = { rookie, loaf, pebble, picnic, pip, barrow, cupid, goose }

/** game: { Build, ink, lens, bolt, tire(detail, loadout) -> { mesh, fits } } */
export function models(game) {
  const t = tools(game)
  const build = (detail, id, part, m = MOUNTS[id]) => {
    const b = new game.Build(detail)
    const mark = BODIES[id][part](b, m, t)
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
    wheel(detail, id, loadout, m = MOUNTS[id]) {
      const { r, w } = m.wheel
      const { mesh, fits } = game.tire(detail, loadout)
      // One that fits already has the rim of the kind.
      if (fits || !has(id, 'rim')) return mesh
      mesh.scale(r / 0.103, w / 0.037, r / 0.103)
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
    /** One link of a belt, y outwards, z along the belt. */
    link(detail, long) {
      const b = new game.Build(detail)
      b.region = 9
      b.block(0, 0.001, 0, 0.074, 0.01, long * 1.08, t.INK.matt)
      b.block(0, 0.0065, 0, 0.08, 0.006, long * 0.52, t.INK.grey)
      if (detail) b.block(0, -0.006, 0, 0.014, 0.008, long * 0.4, t.INK.grey)
      return b.geometry()
    },
    /** A leg in the frame of the game. */
    leg: (detail, id, m) => build(detail, id, 'leg', m).b.geometry(),
  }
}
