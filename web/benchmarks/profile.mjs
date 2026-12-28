// Native profiles contain measurements and scalar observations only.
// Copy the supported fields so imported files cannot add executable content.
function number(v, lo, hi) {
  if (!Number.isFinite(v) || v < lo || v > hi) throw Error('Value outside the measurement range.')
  return v
}
function integer(v, lo, hi) {
  if (!Number.isSafeInteger(v)) throw Error('Expected a whole number.')
  return number(v, lo, hi)
}
export function parseProfile(input) {
  if (
    input?.format !== 'veyra.game-profile.1' ||
    input.target !== 'macOS' ||
    !['Metal', 'Quartz'].includes(input.renderer)
  )
    throw Error('Choose a JSON file made by a Veyra game with --profile.')
  if (!Array.isArray(input.samples) || !input.samples.length || input.samples.length > 180)
    throw Error('A profile must contain 1 to 180 sampled frames.')
  const width = integer(input.width, 1, 8192),
    height = integer(input.height, 1, 8192)
  if (width * height > 16777216) throw Error('Canvas dimensions exceed the capture limit.')
  let tick = 0
  const samples = input.samples.map(s => {
    const steps = integer(s.steps, 1, 200)
    tick += steps
    if (tick !== s.tick) throw Error('Recorded steps must add up to each sample tick.')
    return {
      tick,
      steps,
      logicMs: number(s.logicMs, 0, 600000),
      frameDataMs: number(s.frameDataMs, 0, 600000),
      drawMs: number(s.drawMs, 0, 600000),
      shapes: integer(s.shapes, 0, 8192),
      events: integer(s.events, 0, 128),
      nodes: integer(s.nodes, 0, 512),
    }
  })
  const values = Object.entries(input.state ?? {})
  if (values.length > 64 || input.state?.tick !== tick || typeof input.state.won !== 'boolean')
    throw Error('Invalid final observations.')
  for (const [key, value] of values)
    if (
      !/^[A-Za-z_][A-Za-z_0-9]{0,62}$/.test(key) ||
      ['constructor', 'prototype', '__proto__'].includes(key) ||
      !(typeof value === 'boolean' || Number.isFinite(value))
    )
      throw Error('Invalid observation in this run.')
  const images = input.images
  if (
    images !== undefined &&
    (!Array.isArray(images) ||
      images.length !== samples.length ||
      !images.every(s => typeof s === 'string' && /^[0-9a-f]{64}$/.test(s)))
  )
    throw Error('Expected one PNG checksum per sample.')
  if (
    input.storage !== undefined &&
    (!input.storage || typeof input.storage !== 'object' || Array.isArray(input.storage))
  )
    throw Error('Expected memory counts for this build.')
  const storage = input.storage
    ? {
        simulation: integer(input.storage.simulation, 1, 16 * 1024 * 1024),
        board: integer(input.storage.board, 1, 16 * 1024 * 1024),
        drawingCache: integer(input.storage.drawingCache, 0, 24 * 1024 * 1024),
      }
    : null
  return {
    ...(storage ? { storage } : {}),
    ...(images ? { images: [...images] } : {}),
    format: input.format,
    target: input.target,
    renderer: input.renderer,
    width,
    height,
    hz: integer(input.hz, 1, 240),
    samples,
    state: Object.fromEntries(values),
  }
}
export function middle(a) {
  const sorted = [...a].sort((a, b) => a - b)
  const i = sorted.length >> 1
  return a.length % 2 ? sorted[i] : (sorted[i] + sorted[i - 1]) / 2
}
export function combine(runs) {
  if (!Array.isArray(runs) || !runs.length) throw Error('Expected one or more passes.')
  const [one, ...other] = runs.map(parseProfile)
  if (!other.length) return one
  for (const item of other) {
    if (
      ['width', 'height', 'hz', 'renderer'].some(k => one[k] !== item[k]) ||
      item.samples.length !== one.samples.length ||
      JSON.stringify(one.state) !== JSON.stringify(item.state) ||
      JSON.stringify(one.storage) !== JSON.stringify(item.storage) ||
      JSON.stringify(one.images) !== JSON.stringify(item.images)
    )
      throw Error('Cannot combine different workloads.')
  }
  return {
    ...one,
    samples: one.samples.map((s, i) => {
      const list = [s, ...other.map(r => r.samples[i])]
      if (
        !list.every(t => ['steps', 'tick', 'shapes', 'events', 'nodes'].every(k => t[k] === s[k]))
      )
        throw Error('Samples refer to different states.')
      const timing = k => middle(list.map(t => t[k]))
      return {
        ...s,
        logicMs: timing('logicMs'),
        frameDataMs: timing('frameDataMs'),
        drawMs: timing('drawMs'),
      }
    }),
  }
}
