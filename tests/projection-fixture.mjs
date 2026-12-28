import { node, scene } from '../packages/engine/scene.mjs'

// A parent curve, a path confined to Z and a periodic axis. All three are
// distinct from the static depth at which the artist placed the objects.
export function depthScene() {
  return scene({
    name: 'Warehouse lift',
    nodes: [
      node('player', { id: 'courier' }),
      node('group', {
        id: 'rail',
        name: 'Moving frame',
        z: 1.75,
        track: {
          mode: 'pingpong',
          keys: [
            { frame: 0 },
            { frame: 60, x: 1, y: 0.3, z: 2, ease: 'smooth' },
            { frame: 120, x: 1.5, y: 0.6, z: 4 },
          ],
        },
      }),
      node('floor', {
        id: 'deck',
        name: 'Lift platform',
        parent: 'rail',
        z: -1.75,
        width: 6,
        depth: 4,
      }),
      node('tree', {
        id: 'pine',
        name: 'Pine',
        x: 3,
        z: -2.812543,
        axis: 'z',
        phase: 0.25,
        travel: 4,
        duration: 3,
      }),
      node('light', {
        id: 'parcel',
        name: 'Parcel',
        parent: 'rail',
        x: 1.7,
        y: 1,
        z: 0.25,
        track: { mode: 'once', keys: [{ frame: 0 }, { frame: 10, z: -2.65625 }] },
      }),
      node('grass', { id: 'leaf', name: 'Leaf', parent: 'pine', x: 0.4, z: -0.55 }),
      node('decor', {
        id: 'flag',
        name: 'Mail flag',
        parent: 'rail',
        axis: 'x',
        x: -2.5,
        y: 1,
        z: 1,
        phase: 0.125,
      }),
      node('portal', { id: 'doorway', name: 'Doorway', x: 9, z: 3 }),
    ],
  })
}
