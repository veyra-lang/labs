// Where parts sit on a rover. Every kind of rover has a body and wheels of its
// own size, so no model uses fixed places: it asks for a named one here.
// Metres, in the frame of the rover: x right, y up, z back, 0 = the road.
import { bend } from '../hull.mjs'

export const COURIER = {
  id: 'courier',
  // The box: half width, sill, where the lid starts, nose and tail.
  hull: { w: 0.235, y0: 0.186, y1: 0.548, z0: -0.393, z1: 0.39 },
  // The free plate at the back, below the brake strip.
  rear: { z: 0.389, y0: 0.18, y1: 0.49, w: 0.2 },
  nose: { z: -0.393, y0: 0.18, y1: 0.29, w: 0.2 },
  // The flat top of the lid before it is bent.
  lid: { z0: -0.152, z1: 0.389, y: 0.609, w: 0.2, bend },
  floor: 0.111,
  axles: [-0.286, 0, 0.286],
  wheel: { x: 0.235, y: 0.105, r: 0.103, w: 0.037 },
  arch: { x: 0.237, y: 0.255, half: 0.086 },
  leg: { y: 0.238 },
  mast: { y: 0.611, z: -0.248, r: 0.086 },
  brake: { y0: 0.49, y1: 0.52, w: 0.176 },
  number: { z0: -0.12, z1: 0.31, y0: 0.27, y1: 0.5 },
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const known = new WeakMap()

/** The places of a kind, with what the models work out from them. */
export function places(mounts = COURIER) {
  let p = known.get(mounts)
  if (p) return p
  const m = { ...COURIER, ...mounts }
  const { rear, lid, hull } = m
  const flat = lid.bend ?? ((y, z) => [y, z])
  const top = z => flat(lid.y, z)
  p = {
    ...m,
    bend: flat,
    // How much bigger or smaller the things at the back and on the lid are.
    back: clamp(Math.min(rear.w / 0.2, (rear.y1 - rear.y0) / 0.31), 0.8, 1.35),
    roof: clamp(Math.min(lid.w / 0.2, (lid.z1 - lid.z0) / 0.541), 0.75, 1.35),
    tire: m.wheel.r / 0.103,
    middle: (rear.y0 + rear.y1) / 2,
    // Where the free lid begins: some kinds carry the mast in front of it, some behind.
    free:
      m.mast.r && m.mast.z < (lid.z0 + lid.z1) / 2
        ? Math.max(lid.z0, m.mast.z + m.mast.r + 0.016)
        : lid.z0,
    // Free of the wheels: in front of them, behind them, between left and right.
    front: m.axles[0] - m.wheel.r - 0.008,
    behind: m.axles.at(-1) + m.wheel.r + 0.008,
    inner: m.wheel.x - m.wheel.w - 0.007,
    /** A place on the lid: height, depth and how much it leans. */
    onLid(z) {
      const [y0, z0] = top(z - 0.01)
      const [y1, z1] = top(z + 0.01)
      const [y, at] = top(z)
      return { y, z: at, lean: Math.atan2(y0 - y1, z1 - z0) }
    },
    /** Where the tail of the body is at a height. */
    tail: y => flat(y, hull.z1)[1],
    /** The height of the body at the back edge of the lid. */
    edge: top(lid.z1)[0],
  }
  known.set(mounts, p)
  return p
}
