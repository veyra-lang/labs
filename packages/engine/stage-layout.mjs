// The numeric event table and parent-first row order are shared by
// Veyra sources, browser players, audio and desktop metadata.
export const playerSize = Object.freeze([0.58, 1.07, 0.58])
export const events = Object.freeze([
  '',
  'JUMPED',
  'LANDED',
  'COLLECTED',
  'RESPAWNED',
  'LAUNCHED',
  'SAVED',
  'OPENED',
  'FINISHED',
  'LOCKED',
])

export function ordered(level) {
  const by = new Map(level.nodes.map(o => [o.id, o]))
  const sorted = new Map()
  function visit(o) {
    if (sorted.has(o.id)) return
    if (o.parent) visit(by.get(o.parent))
    sorted.set(o.id, o)
  }
  for (const o of level.nodes) visit(o)
  return [...sorted.values()]
}
