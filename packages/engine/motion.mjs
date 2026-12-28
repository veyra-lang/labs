// Author in simulation ticks so the exact same stop is reached after a seek,
// a native replay, or any number of full cycles.
export const stepRate = 120
export const easings = Object.freeze(['linear', 'smooth', 'smoother', 'easeIn', 'easeOut', 'hold'])
export const playback = Object.freeze(['once', 'loop', 'pingpong'])
export const maxKeys = 64
export const maxFrame = stepRate * 180
const axes = ['x', 'y', 'z']

export function readTrack(track) {
  if (!track || !playback.includes(track.mode)) throw TypeError('Choose once, loop or pingpong.')
  if (!Array.isArray(track.keys) || track.keys.length < 2 || track.keys.length > maxKeys)
    throw RangeError('Give each path 2 to ' + maxKeys + ' keys.')
  let last = -1
  const keys = track.keys.map((raw, i) => {
    const frame = raw?.frame
    if (!Number.isInteger(frame) || frame <= last || frame > maxFrame || (!i && frame !== 0))
      throw RangeError('Start at frame zero. Key times must increase, up to 180 seconds.')
    last = frame
    const ease = raw.ease ?? 'linear'
    if (!easings.includes(ease))
      throw TypeError('Choose an easing listed in the animation inspector.')
    const key = { frame, ease: i ? ease : 'linear' }
    for (const axis of axes) {
      const offset = raw[axis] ?? 0
      if (!Number.isFinite(offset) || Math.abs(offset) > 160)
        throw RangeError('Use motion offsets between -160 and 160 m.')
      if (i === 0 && offset !== 0)
        throw RangeError('The first key is the origin. Edit the node position to move it.')
      key[axis] = offset
    }
    return key
  })
  return { mode: track.mode, keys }
}
const literal = n => (/[eE.]/.test(String(n)) ? String(n) : n + '.0')
export function trackAxes(track) {
  return axes.filter(k => track.keys.some(p => p[k] !== 0))
}
export function trackSource(input, name = 'Motion') {
  if (typeof name !== 'string' || !/^[A-Za-z][A-Za-z0-9_]{0,62}$/.test(name))
    throw TypeError('Invalid animation name.')
  const track = readTrack(input)
  return trackAxes(track)
    .map(axis => {
      const values = track.keys.map((p, i) => {
        const time =
          p.frame % stepRate === 0
            ? p.frame / stepRate + 's'
            : (p.frame * 1000) % stepRate === 0
              ? (p.frame * 1000) / stepRate + 'ms'
              : p.frame + 's / ' + stepRate + '.0'
        return (
          '    ' + time + ': ' + literal(p[axis]) + (i && p.ease !== 'linear' ? ' ' + p.ease : '')
        )
      })
      return 'curve ' + name + '_' + axis + ' ' + track.mode + ' {\n' + values.join(',\n') + '\n}'
    })
    .join('\n\n')
}
// The integer remainder avoids accumulating a floating-point phase error.
// A pingpong track folds at its final key, even with odd frame durations.
export function trackFrame(track, frame) {
  if (!Number.isSafeInteger(frame) || frame < 0)
    throw RangeError('Use a nonnegative simulation tick.')
  const end = track.keys.at(-1).frame
  if (track.mode === 'once') return Math.min(frame, end)
  if (track.mode === 'loop') return frame % end
  const folded = frame % (2 * end)
  return Math.min(folded, 2 * end - folded)
}
export function motionSource(nodes) {
  const curves = [],
    active = []
  for (const [id, n] of nodes.entries()) {
    if (!n.track) continue
    const prefix = 'Motion' + id
    const axes = trackAxes(n.track)
    if (!axes.length) continue
    curves.push(trackSource(n.track, prefix))
    const { mode, keys } = n.track,
      end = keys.at(-1).frame
    const statements = []
    if (mode === 'pingpong') {
      statements.push(
        'let phase = frame % ' + end * 2,
        'let local = min(phase, ' + end * 2 + ' - phase)',
      )
    } else
      statements.push(
        'let local = ' + (mode === 'once' ? 'min(frame, ' + end + ')' : 'frame % ' + end),
      )
    statements.push('let seconds = real(local) / 120.0')
    for (const axis of axes)
      statements.push('item[i].' + axis + ' += ' + prefix + '_' + axis + '.at(seconds)')
    active.push({ id, statements })
  }
  function dispatch(a, b, indent) {
    if (a >= b) return []
    if (a + 1 === b) return active[a].statements.map(s => indent + s)
    const mid = (a + b) >> 1
    return [
      indent + 'if i < ' + active[mid].id + ' {',
      ...dispatch(a, mid, indent + '    '),
      indent + '} else {',
      ...dispatch(mid, b, indent + '    '),
      indent + '}',
    ]
  }
  return (
    [
      ...curves,
      'fn followPath(i: int, frame: int) {\n' +
        dispatch(0, active.length, '    ').join('\n') +
        '\n}',
    ].join('\n\n') + '\n'
  )
}
