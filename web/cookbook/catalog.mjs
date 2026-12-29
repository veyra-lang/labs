export const areas = {
  world: 'Worlds & controls',
  studio: 'Game design',
  lighting: 'Lighting & materials',
  models: 'Learning & inference',
  compute: 'Threads & GPU',
  memory: 'Memory',
  agents: 'Coding agents',
  language: 'Language tools',
  data: 'Data',
  services: 'Network & services',
  apps: 'Web apps',
  release: 'Shipping a game',
}
const firstSteps = [
  'jump-window',
  'real-debris',
  'lighting-occlusion',
  'order-query',
  'local-flags',
  'island-bridge',
  'worker-flow',
  'pad-jump',
  'focused-edit',
  'queue-time',
  'sparse-sheet',
  'touch-offline',
  'island-recipes',
  'pilot-learning',
  'motion-curves',
  'live-recovery',
  'independent-looks',
  'character-flight-path',
  'lighting-program',
  'compare-rewards',
  'moonwheel',
  'compiler-rebuild',
  'unreal-bridge',
  'steam-preflight',
]
const aliases = {
  'lighting-occlusion': 'ao ssao ambient contact shadows',
  'lighting-environment': 'hdri hdr image based lighting sky',
  'lighting-shadows': 'soft shadows penumbra',
  'lighting-noise': 'procedural noise texture tile',
  'lighting-normal': 'normal maps bumps',
  'lighting-scattering': 'subsurface sss',
  'lighting-reflection': 'planar surface reflections mirror',
  'lighting-particles': 'emitter sparkling dust',
  'lighting-shafts': 'volumetric light fog',
  'lighting-grade': 'color grading colour grading',
  'lighting-focus': 'depth of field bokeh',
  'lighting-blur': 'motion blur',
  'lighting-bloom': 'glow halo',
  'order-query': 'local llm transformer ledger orders language model',
  'query-transfer': 'llm adapter training fine tuning',
  'pilot-learning': 'train neural network autopilot ml',
  'local-flags': 'buffer scratch array memory',
  'small-repeat': 'buffer literal list initialize array',
  'real-debris': 'voxels blast explosion blocks island',
  crater: 'voxel blast terrain edit undo explosion',
  'pad-jump': 'gamepad controller joystick',
  'pad-disconnect': 'gamepad controller joystick',
  'independent-looks': 'skin outfits wardrobe cheese mouse',
  'character-clearance': 'spring arm camera collision',
  'arcade-spawns': 'multiplayer fps first person shooter',
  snow: 'ski racing replay ghost',
  adaptive: 'adaptive resolution fps device pixel ratio',
  'original-assertions': 'agent ai coding tests',
  'worker-flow': 'multithreading wasm parallel cpu',
  'queue-time': 'timeout deadline rpc relay',
  'reply-budget': 'backpressure relay rpc',
}
export const clean = text =>
  text
    .toLowerCase()
    .replace(/[-_/.,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
export const keyFor = row =>
  clean(
    [row.id, areas[row.area], row.title, row.outcome, row.prompt, row.file, aliases[row.id]].join(
      ' ',
    ),
  )
export function matches(key, query) {
  return clean(query)
    .split(' ')
    .every(token => key.includes(token))
}
export function catalogue(rows) {
  const keys = new Set()
  for (const row of rows) {
    if (!/^[a-z][a-z0-9-]+$/.test(row.id) || keys.has(row.id))
      throw Error('Duplicate or invalid recipe ' + row.id)
    if (!Object.hasOwn(areas, row.area)) throw Error('Choose a topic for ' + row.id)
    if (!['labs', 'engine'].includes(row.repo)) throw Error('Unexpected repository')
    if (
      !/^(?:engine:)?[a-z][a-z0-9./?#%=_&:+-]*$/i.test(row.path) ||
      row.path.includes('..') ||
      row.path.includes('//') ||
      row.path.replace(/^engine:/, '').includes(':')
    )
      throw Error('Unexpected recipe path ' + row.path)
    if (!/^[a-z0-9][a-z0-9./_-]+$/i.test(row.file) || row.file.includes('..'))
      throw Error('Unexpected source path ' + row.file)
    for (const k of ['title', 'outcome', 'evidence', 'scope', 'prompt', 'command']) {
      if (!row[k]?.trim()) throw Error('Missing ' + k + ' in ' + row.id)
    }
    keys.add(row.id)
  }
  for (const id of firstSteps) if (!keys.has(id)) throw Error('Missing featured recipe ' + id)
  const rank = new Map(firstSteps.map((id, i) => [id, i]))
  return [...rows].sort(
    (a, b) =>
      (rank.get(a.id) ?? 1000) - (rank.get(b.id) ?? 1000) || a.title.localeCompare(b.title, 'en'),
  )
}
