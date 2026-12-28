import { node, scene } from './scene.mjs'

const p = (id, x, y, z, width, depth, extra = {}) =>
  node('floor', { id, x, y, z, width, depth, name: 'Terrace', ...extra })
const n = (kind, id, x, y, z, extra = {}) => node(kind, { id, x, y, z, ...extra })
const group = (id, name, x = 0, y = 0, z = 0) => n('group', id, x, y, z, { name })
export const templates = Object.freeze({
  orchard: 'Orchard run',
  crossing: 'Signal crossing',
  midnight: 'Night ferry',
  empty: 'New stage',
})
export function sampleScene(id = 'orchard') {
  if (!Object.hasOwn(templates, id)) throw RangeError('Unknown template.')
  const name = templates[id]
  if (id === 'orchard')
    return scene({
      name,
      camera: 23.5,
      nodes: [
        n('player', 'pilot', -8, 0, 0, { name: 'Pip' }),
        group('grove', 'Apricot grove', -6.5),
        p('west', 0, 0, 0, 7, 5, { name: 'West bank', height: 2.6, parent: 'grove' }),
        n('tree', 'apricot', -2.4, 0, -1.69, {
          name: 'Apricot',
          parent: 'grove',
          color: '#dc7556',
          height: 3.85,
          width: 2.5,
        }),
        n('tree', 'cypress', 0.75, 0, -1.71, {
          name: 'Cypress',
          parent: 'grove',
          height: 3.2,
          width: 1.55,
        }),
        n('grass', 'grove-grass', -1.6, 0, 1.67, { parent: 'grove' }),
        n('light', 'first', 0.9, 0.26, 0, { name: 'First light', parent: 'grove' }),
        n('decor', 'sign', 2.55, 0, 1.4, { name: 'Wind vane', parent: 'grove' }),
        group('quay', 'Spring quay', 1.25, 0.4, 0),
        p('middle', 0, 0, 0, 5, 4, { height: 2.35, parent: 'quay', color: '#a7b570' }),
        n('flag', 'save', -1.62, 0, -0.55, { name: 'Checkpoint', parent: 'quay' }),
        n('light', 'second', 0, 0.28, 0, { name: 'Second light', parent: 'quay' }),
        n('pad', 'launch', 1.78, 0, 0, {
          name: 'Launch pad',
          width: 1,
          depth: 2.4,
          force: 11.2,
          parent: 'quay',
        }),
        n('grass', 'quay-grass', -0.65, 0, 1.54, { parent: 'quay' }),
        group('tower', 'Beacon hill', 7.9, 1.35, 0),
        p('east', 0, 0, 0, 5.6, 5.5, { height: 3.6, parent: 'tower', color: '#78aa76' }),
        n('light', 'third', -0.25, 0.29, 0, { name: 'Last light', parent: 'tower' }),
        n('portal', 'exit', 1.4, 0, 0, { name: 'Observatory', parent: 'tower' }),
        n('tree', 'maple', 0.35, 0, -1.92, {
          name: 'Red maple',
          color: '#d66446',
          width: 2.4,
          height: 3.6,
          parent: 'tower',
        }),
        n('tree', 'poplar', -1.7, 0, -1.83, {
          name: 'Poplar',
          height: 2.95,
          width: 1.6,
          parent: 'tower',
        }),
        n('grass', 'hill-grass', 1.72, 0, 2.1, { parent: 'tower' }),
        n('decor', 'mast', -1.52, 0, 2.1, { name: 'Wind vane', parent: 'tower' }),
      ],
      actions: [{ when: 'FINISHED', do: 'award', value: 200 }],
    })
  if (id === 'crossing')
    return scene({
      name,
      camera: 22,
      theme: 'dusk',
      nodes: [
        n('player', 'pilot', -6.8, 0, 1.7, { name: 'Pip' }),
        p('depot', -5.3, 0, 0, 6.6, 10, { name: 'Station', height: 2.4, color: '#658e8e' }),
        n('light', 'blue', -4.4, 0.28, 1.7, { name: 'Platform light' }),
        n('switch', 'plate', -4.4, 0, -3.15, { name: 'Bridge lever', channel: 1 }),
        p('bridge', 0.3, 0, 1.7, 4.6, 2.3, { name: 'Footbridge', height: 0.55, color: '#c4a785' }),
        n('door', 'gate', -0.15, 0, 1.7, { name: 'Gate 1', channel: 1 }),
        n('light', 'yellow', 1.5, 0.32, 1.7, { name: 'Bridge light' }),
        p('park', 5.45, 0, 0, 5.7, 10, { name: 'Gardens', height: 2.55 }),
        n('flag', 'save', 3.65, 0, 1.7, { name: 'Checkpoint' }),
        n('hazard', 'bar', 5.45, 0, -0.65, { width: 5.7, depth: 0.65, name: 'Spikes' }),
        n('light', 'red', 5.5, 0.3, -2.5, { name: 'Garden light' }),
        n('portal', 'exit', 6.9, 0, -3.6, { name: 'Lighthouse' }),
        n('tree', 'old', -7, 0, -3.3, { height: 4.15, width: 2.5, color: '#ca7049' }),
        n('tree', 'young', -7.8, 0, -1.8, { height: 2.7, width: 1.3 }),
        n('tree', 'small', 4, 0, -3.8, { height: 3.1, width: 1.65 }),
        n('decor', 'mast', -2.82, 0, 4.08),
        n('grass', 'bush', 5.4, 0, 3.85),
      ],
      actions: [{ when: 'OPENED', do: 'award', value: 200 }],
    })
  if (id === 'midnight')
    return scene({
      name,
      camera: 20,
      theme: 'midnight',
      mode: '2d',
      nodes: [
        n('player', 'pilot', -8, 0, 0, { name: 'Pip' }),
        p('pier', -7, 0, 0, 6, 2, { name: 'Departure', height: 3.4 }),
        n('light', 'first', -5.65, 0.4, 0),
        n('tree', 'birch', -9, 0, 0, { height: 4.8 }),
        group('ferry', 'Ferry', -0.62, 0.22),
        p('boat', 0, 0, 0, 3.8, 2, {
          name: 'Ferry deck',
          height: 0.6,
          parent: 'ferry',
          color: '#ce7354',
        }),
        n('light', 'second', 0, 0.4, 0, { parent: 'ferry' }),
        p('shore', 5.9, 0.75, 0, 5.6, 2, { name: 'Landing', height: 4 }),
        n('hazard', 'spikes', 5.4, 0.75, 0, { width: 0.9, height: 0.46 }),
        n('light', 'third', 5.5, 2.2, 0),
        n('portal', 'exit', 7.8, 0.75, 0, { name: 'North light' }),
        n('tree', 'oak', 8.55, 0.75, 0, { height: 3.7, width: 2.7, color: '#72aaa0' }),
      ].map(n => (n.id === 'ferry' ? { ...n, axis: 'x', travel: 0.7, duration: 3.2 } : n)),
    })
  return scene({
    name,
    camera: 14,
    nodes: [
      n('player', 'pilot', -3, 0, 0, { name: 'Pip' }),
      p('floor', 0, 0, 0, 10, 5, { height: 2 }),
      n('portal', 'exit', 3.45, 0, 0),
    ],
  })
}
