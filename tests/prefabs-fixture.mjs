import { scene, node } from '../packages/engine/scene.mjs'

export const make = (mode = '3d') =>
  scene({
    mode,
    name: 'Round trip',
    nodes: [
      node('player', { id: 'hero', x: -6 }),
      node('floor', { id: 'road', width: 20 }),
      node('group', { id: 'arch', x: -4 }),
      node('switch', { id: 'lever', channel: 3, parent: 'arch' }),
      node('door', { id: 'door', x: 1.2, channel: 3, parent: 'arch' }),
      node('light', { id: 'lamp', parent: 'arch', x: 1.95, y: 0.28 }),
      node('tree', {
        id: 'tree',
        parent: 'arch',
        x: 2.55,
        track: { mode: 'loop', keys: [{ frame: 0 }, { frame: 60, y: 0.25 }] },
      }),
      node('grass', { id: 'grass', parent: 'tree', x: 0.9 }),
      node('hazard', { id: 'spike', parent: 'arch', x: 1.8, z: 0 }),
      node('wall', { id: 'outer', x: -8 }),
      node('portal', { id: 'exit', x: 7 }),
    ],
    actions: [
      { when: 'OPENED', source: 'lever', do: 'disable', target: 'spike' },
      { when: 'COLLECTED', source: 'lamp', do: 'award', value: 25 },
      { when: 'COLLECTED', source: 'lamp', do: 'disable', target: 'outer' },
      { when: 'FINISHED', do: 'award', value: 7 },
    ],
  })
