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
    link(detail, long, tire = 'road') {
      const b = new game.Build(detail)
      const { matt, grey, steel, amber } = t.INK
      b.region = 9
      const wide = { tracks: 0.104, slick: 0.084, balloon: 0.088, spikes: 0.066 }[tire] ?? 0.074
      b.block(0, 0.001, 0, wide, 0.01, long * 1.08, matt)
      if (detail) b.block(0, -0.006, 0, 0.014, 0.008, long * 0.4, grey)
      // The pad outside: every tire of the shop has one, and the hull of the belt stays.
      const pad = (x, w, h, l, ink = grey, z = 0) =>
        b.block(x, 0.004 + h / 2, z * long, w, h, long * l, ink)
      const pair = (x, ...rest) => {
        pad(-x, ...rest)
        pad(x, ...rest)
      }
      const pins = (list, h) => list.forEach(([x, z]) => pad(x, 0.0038, h, 0.17, steel, z))
      if (tire === 'mud') pair(0.021, 0.036, 0.0105, 0.36)
      else if (tire === 'rain') {
        pair(0.026, 0.02, 0.006, 0.8)
        pad(0, 0.02, 0.006, 0.8)
      } else if (tire === 'studs') {
        pad(0, 0.078, 0.006, 0.56)
        pins([[-0.026, 0], [0, 0], [0.026, 0]], 0.0085) // prettier-ignore
      } else if (tire === 'cobble') pair(0.02, 0.035, 0.0065, 0.86)
      else if (tire === 'terrain') {
        pad(0, 0.03, 0.008, 0.6)
        pair(0.031, 0.018, 0.008, 0.6)
      } else if (tire === 'tracks') pad(0, 0.112, 0.008, 0.4)
      else if (tire === 'winter') {
        for (const z of [-0.26, 0.02, 0.3]) pad(0, 0.078, 0.006, 0.18, grey, z)
        pins([[-0.03, 0.02], [0.03, 0.02]], 0.008) // prettier-ignore
      } else if (tire === 'slick') {
        pad(0, 0.084, 0.0035, 1.06)
        pair(0.0415, 0.003, 0.0042, 1.06, amber)
      } else if (tire === 'balloon') pad(0, 0.09, 0.0095, 0.92)
      else if (tire === 'paddle') pad(0, 0.08, 0.013, 0.16)
      else if (tire === 'spikes') {
        pad(0, 0.066, 0.004, 0.4)
        pins([[-0.024, -0.1], [0, 0.1], [0.024, -0.1]], 0.0135) // prettier-ignore
      } else pad(0, 0.08, 0.0055, 0.52)
      return b.geometry()
    },
    /** A leg in the frame of the game. */
    leg: (detail, id, m) => build(detail, id, 'leg', m).b.geometry(),
  }
}
