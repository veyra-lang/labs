import { controls } from '../scene.mjs'

export const playtestLimits = Object.freeze({
  ticks: 36000,
  history: 64 * 1024 * 1024,
  steps: 1000000,
  milliseconds: 15000,
  radius: 5,
  offset: 600,
  probes: 72,
  fields: 16,
})

export function integer(value, low, high, name) {
  if (!Number.isSafeInteger(value) || value < low || value > high)
    throw RangeError('Choose ' + name + ' from ' + low + ' through ' + high + '.')
  return value
}

const buttonNames = {
  left: 'Left|Налево',
  right: 'Right|Направо',
  up: 'Forward|Вперёд',
  down: 'Back|Назад',
  jump: 'Jump|Прыжок',
}
const pointer = '@pointer'
const pointMask = ~1023
const heldMask = 3072

// A press starts on its first active tick, numbered from one. The release
// belongs to the first inactive tick, possibly just beyond the recording.
export function indexInputs(project, commands) {
  const stage = project.format === 'veyra.scene.1'
  const length = integer(commands?.length, 1, playtestLimits.ticks, 'the length of the recording')
  const words = new Int32Array(length)
  for (let i = 0; i < length; i++) {
    const word = commands[i]
    if (
      !Number.isInteger(word) ||
      word < (stage ? 0 : -2147483648) ||
      word > (stage ? 31 : 2147483647)
    )
      throw RangeError('Invalid command at tick ' + (i + 1) + '.')
    words[i] = word
  }
  const options = stage
    ? Object.entries(controls).map(([id, mask]) => ({ id, mask, label: buttonNames[id] }))
    : [
        ...project.actions.map(({ id, label }, i) => ({ id, label, mask: 1 << i })),
        { id: pointer, label: 'Pointer press|Касание', mask: heldMask },
      ]
  const controlsById = new Map()
  for (const action of options) {
    const mask = action.mask
    const windows = []
    let active = false
    for (let i = 0; i < words.length; i++) {
      const down = (words[i] & mask) === mask
      if (down !== active) windows.push(i + 1)
      active = down
    }
    if (active) windows.push(words.length + 1)
    if (windows.length) controlsById.set(action.id, { ...action, edges: Uint16Array.from(windows) })
  }
  const actions = Array.from(controlsById.values(), ({ id, label, edges }) => ({
    id,
    label,
    count: edges.length / 2,
  }))
  function locate(action, index) {
    const channel = controlsById.get(action)
    if (!channel) throw RangeError('Choose a recorded action.')
    const { edges } = channel
    const n = 2 * integer(index, 0, edges.length / 2 - 1, 'a press index')
    return {
      action,
      index,
      press: edges[n],
      release: edges[n + 1],
      first: n ? edges[n - 1] + 1 : 1,
      last: n + 2 < edges.length ? edges[n + 2] - 1 : words.length + 1,
    }
  }
  function shifted({ action, index, pressBy = 0, releaseBy = 0 }) {
    const base = locate(action, index)
    const limit = playtestLimits.offset
    const press = base.press + integer(pressBy, -limit, limit, 'a press offset')
    const release = base.release + integer(releaseBy, -limit, limit, 'a release offset')
    const invalid =
      press >= release
        ? 'empty'
        : press < 1 || release > words.length + 1
          ? 'outside'
          : press < base.first || release > base.last
            ? 'adjacent'
            : null
    return { action, index, pressBy, releaseBy, press, release, invalid }
  }
  function change(input) {
    const edit = shifted(input)
    if (edit.invalid) throw RangeError('Invalid press interval: ' + edit.invalid + '.')
    const { action, index, press, release } = edit
    const old = locate(action, index)
    const out = words.slice()
    const mask = controlsById.get(action).mask
    if (action === pointer) {
      // A vacated press becomes a hover. Preserve the path's speed, clipping
      // its end for a short hold and staying at the last point for a long one.
      for (let i = old.press - 1; i < old.release - 1; i++) out[i] &= ~2048
      for (let tick = press; tick < release; tick++) {
        const src = Math.min(old.release - 1, old.press + tick - press)
        out[tick - 1] = (out[tick - 1] & ~pointMask) | (words[src - 1] & pointMask)
      }
    } else {
      for (let i = old.press - 1; i < old.release - 1; i++) out[i] &= ~mask
      for (let i = press - 1; i < release - 1; i++) out[i] |= mask
    }
    return out
  }
  return { words, actions, locate, shifted, change }
}
