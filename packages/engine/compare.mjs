// Compare the same input on fresh instances. Recording only the requested
// scalars keeps scrubbing independent of the size of the simulation world.
const slots = 36000
const maxPayload = 16 * 1024 * 1024

function check(instance) {
  if (!instance || typeof instance.step !== 'function')
    throw new TypeError('Supply a factory for a game with a step method.')
  return instance
}

function channels(left, right, keys) {
  const names = keys ?? Object.keys(left)
  if (
    !Array.isArray(names) ||
    !names.length ||
    names.length > 64 ||
    new Set(names).size !== names.length
  )
    throw new RangeError('Choose between one and 64 distinct scalar fields.')
  if (!keys && Object.keys(right).length !== names.length)
    throw new TypeError('The fields changed. Choose fields common to both runs.')
  return names.map(key => {
    if (
      typeof key !== 'string' ||
      key.length < 1 ||
      key.length > 120 ||
      !Object.hasOwn(left, key) ||
      !Object.hasOwn(right, key)
    )
      throw new TypeError('Choose scalar fields available in both runs.')
    const type = typeof left[key]
    if ((type !== 'number' && type !== 'boolean') || type !== typeof right[key])
      throw new TypeError(key + ' must have the same scalar type in both runs.')
    return { key, type }
  })
}

export function compareRuns(commands, original, proposed, options = {}) {
  return replay(commands, original, proposed, options, true)
}

// A rule check only needs to know where a difference first occurred,
// which fields it affected and how the run ended. Keep one simultaneous
// observation of every field, including brief changes on earlier ticks.
export function summarizeRuns(commands, original, proposed, options = {}) {
  return replay(commands, original, proposed, options, false)
}

function summaryFrame(tick, tracks) {
  const values = i => Object.fromEntries(tracks.map(row => [row.key, row.final[i]]))
  return { tick, before: values(0), after: values(1) }
}

function replay(commands, original, proposed, options, history) {
  const ticks = commands?.length
  if (!Number.isSafeInteger(ticks) || ticks < 0 || ticks > slots)
    throw new RangeError('Expected at most 36,000 input ticks.')
  const read = options.observe ?? (game => game.state)
  const inputs = new Int32Array(ticks)
  for (let i = 0; i < ticks; i++) {
    const input = commands[i]
    if (!Number.isInteger(input) || input < -2147483648 || input > 2147483647)
      throw new RangeError('Expected a signed 32-bit command at tick ' + (i + 1) + '.')
    inputs[i] = input
  }
  let a, b
  try {
    a = check(original())
    b = check(proposed())
    if (a === b) throw new TypeError('Create independent runs for each revision.')
    let left = read(a),
      right = read(b)
    const fields = channels(left, right, options.fields)
    const bytes = (ticks + 1) * (fields.length * 16 + 1)
    if (history && bytes > maxPayload)
      throw new RangeError('Choose fewer fields or a shorter run for the 16 MiB comparison buffer.')
    const tracks = fields.map(f => ({
      ...f,
      first: null,
      count: 0,
      peak: 0,
      ...(history
        ? { before: new Float64Array(ticks + 1), after: new Float64Array(ticks + 1) }
        : { firstValues: null, final: [null, null] }),
    }))
    const changes = history ? new Uint8Array(ticks + 1) : null
    let firstFrame = null
    let first = null,
      count = 0,
      stopA = null,
      stopB = null
    for (let i = 0; i <= ticks; i++) {
      if (i) {
        const code = inputs[i - 1]
        if (stopA === null && a.step(code) === false) stopA = i - 1
        if (stopB === null && b.step(code) === false) stopB = i - 1
        left = read(a)
        right = read(b)
      }
      let changed = 0
      for (const row of tracks) {
        const x = left[row.key],
          y = right[row.key]
        if (
          typeof x !== row.type ||
          typeof y !== row.type ||
          !Number.isFinite(+x) ||
          !Number.isFinite(+y)
        )
          throw new TypeError('Invalid ' + row.key + ' at tick ' + i + '.')
        if (history) {
          row.before[i] = x
          row.after[i] = y
        } else if (first === null || i === ticks) {
          row.final[0] = x
          row.final[1] = y
        }
        if (!Object.is(x, y)) {
          if (row.first === null) {
            row.first = i
            if (!history) row.firstValues = [x, y]
          }
          row.count++
          row.peak = Math.max(row.peak, Math.abs(x - y))
          changed++
        }
      }
      if (history) changes[i] = changed
      if (changed || stopA !== stopB) {
        if (first === null) {
          first = i
          if (!history) firstFrame = summaryFrame(i, tracks)
        }
        count++
      }
    }
    if (history) return { ticks, bytes, tracks, changes, first, count, stopA, stopB }
    return {
      ticks,
      tracks,
      first,
      count,
      stopA,
      stopB,
      firstFrame,
      finalFrame: summaryFrame(ticks, tracks),
    }
  } finally {
    try {
      a?.dispose?.()
    } finally {
      if (b !== a) b?.dispose?.()
    }
  }
}

export function comparisonState(result, side, tick) {
  if (side !== 'before' && side !== 'after') throw new TypeError('Choose before or after.')
  if (!Number.isInteger(tick) || tick < 0 || tick > result.ticks)
    throw new RangeError('Choose a tick in the recording.')
  return Object.fromEntries(
    result.tracks.map(row => [
      row.key,
      row.type === 'boolean' ? !!row[side][tick] : row[side][tick],
    ]),
  )
}
