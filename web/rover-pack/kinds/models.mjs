// The models of all kinds, built from the numbers in kinds.mjs. Works in the page
// and in Node: `game` brings the mesh builder and the tires of the game.
import { DEFAULT, MOUNTS } from '../kinds.mjs'
import { tools } from './tools.mjs'
import * as pebble from './pebble.mjs'
import * as picnic from './picnic.mjs'

const BODIES = { pebble, picnic }

/** game: { Build, ink, lens, bolt, tire(detail, loadout) } */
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
      const tire = game.tire(detail, loadout)
      tire.scale(r / 0.103, w / 0.037, r / 0.103)
      if (!has(id, 'rim')) return tire
      const b = new game.Build(detail)
      const copy = (list, name) => {
        for (const v of tire.attributes[name].array) list.push(v)
      }
      copy(b.points, 'position')
      copy(b.normals, 'normal')
      copy(b.colours, 'color')
      copy(b.finishes, 'finish')
      copy(b.uv, 'uv')
      for (const i of tire.index.array) b.indices.push(i)
      tire.dispose()
      b.region = 4
      BODIES[id].rim(b, MOUNTS[id], t)
      return b.geometry()
    },
    leg(detail, id) {
      const { b } = build(detail, id, 'leg')
      return b.geometry()
    },
  }
}
