// Animation values are functions of time, never an evolving playback
// cursor. Both backends compile the same balanced tree of time comparisons.
import { generated, fail } from '../../src/parser.mjs'
import { constantScope } from '../../src/check.mjs'

const modes = ['once', 'loop', 'pingpong']
const easing = {
  linear: ['u', '1.0'],
  hold: ['0.0', '0.0'],
  smooth: ['u * u * (3.0 - 2.0 * u)', '6.0 * u * (1.0 - u)'],
  smoother: ['u * u * u * (u * (u * 6.0 - 15.0) + 10.0)', '30.0 * u * u * (1.0 - u) * (1.0 - u)'],
  easeIn: ['u * u', '2.0 * u'],
  easeOut: ['u * (2.0 - u)', '2.0 * (1.0 - u)'],
}
function decimal(n) {
  const literal = Object.is(n, -0) ? '-0' : String(n)
  return /[.eE]/.test(literal) ? literal : literal + '.0'
}
function describe(d, scope) {
  if (d.keys.length < 2 || d.keys.length > 256) fail(d.id, 'Use 2 to 256 keys in a curve.')
  const mode = d.mode?.text ?? 'once'
  if (!modes.includes(mode)) fail(d.mode, 'Choose once, loop or pingpong.')
  const keys = []
  for (const [i, p] of d.keys.entries()) {
    const time = scope.readReal(p.time)
    const value = scope.readReal(p.value)
    const ease = p.easing?.text ?? 'linear'
    if (!Number.isFinite(time))
      fail(p.time.t, 'A curve time must be a finite real constant in seconds.')
    if (!Number.isFinite(value)) fail(p.value.t, 'A curve value must be a finite real constant.')
    if (!i && time !== 0) fail(p.time.t, 'The first key starts at 0s.')
    if (i && time <= keys[i - 1].time)
      fail(p.time.t, 'Key times must increase after rounding to real.')
    if (!i && p.easing)
      fail(p.easing, 'Write an easing on the destination key, starting at the second key.')
    if (!Object.hasOwn(easing, ease))
      fail(p.easing, 'Choose ' + Object.keys(easing).join(', ') + '.')
    if (i && ease !== 'hold') {
      const delta = Math.fround(value - keys[i - 1].value)
      const peak = { linear: 1, easeIn: 2, easeOut: 2, smooth: 1.5, smoother: 1.875 }[ease]
      if (
        !Number.isFinite(
          Math.fround(Math.fround(delta / Math.fround(time - keys[i - 1].time)) * peak),
        )
      )
        fail(
          p.value.t,
          'This segment is too steep for real. Increase the time or reduce the distance.',
        )
    }
    keys.push({ time, value, easing: ease })
  }
  const duration = keys.at(-1).time
  const period = mode === 'pingpong' ? Math.fround(duration * 2) : duration
  if (!Number.isFinite(period)) fail(d.id, 'The return trip exceeds the range of real seconds.')
  return { name: d.id.text, mode, duration, period, keys }
}
function functionText({ name, mode, keys, duration, period }, speed) {
  const time = decimal(duration)
  const first = speed ? '0.0' : decimal(keys[0].value)
  const last = speed ? '0.0' : decimal(keys.at(-1).value)
  const body = ['pub fn ' + name + (speed ? '_velocity' : '_at') + '(seconds: real) -> real {']
  if (mode === 'once') {
    body.push(
      'if seconds < 0.0 { return ' + first + ' }',
      'if seconds >= ' + time + ' { return ' + last + ' }',
      'let cursor = seconds',
    )
  } else {
    // Do the division in double. With a small period a finite real time
    // can otherwise overflow before its fractional part is extracted.
    const period64 = decimal(period) + 'f64'
    body.push('let phase = real(fract(double(seconds) / ' + period64 + ') * ' + period64 + ')')
    if (mode === 'loop') body.push('let cursor = phase')
    else {
      if (speed) body.push('if phase == 0.0 || phase == ' + time + ' { return 0.0 }')
      else body.push('if phase == ' + time + ' { return ' + last + ' }')
      body.push('let cursor = phase > ' + time + ' ? ' + decimal(period) + ' - phase : phase')
    }
  }
  function tree(lo, hi) {
    if (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      body.push('if cursor < ' + decimal(keys[mid].time) + ' {')
      tree(lo, mid)
      body.push('} else {')
      tree(mid, hi)
      body.push('}')
      return
    }
    const a = keys[lo],
      b = keys[hi]
    if (b.easing === 'hold' || a.value === b.value) {
      body.push('return ' + (speed ? '0.0' : decimal(a.value)))
      return
    }
    const dt = decimal(Math.fround(b.time - a.time))
    const distance = decimal(Math.fround(b.value - a.value))
    const formula = easing[b.easing][Number(speed)]
    if (formula.includes('u')) body.push('let u = (cursor - ' + decimal(a.time) + ') / ' + dt)
    if (speed) {
      const sign = mode === 'pingpong' ? '(phase > ' + time + ' ? -1.0 : 1.0) * ' : ''
      body.push('return ' + sign + '(' + distance + ' / ' + dt + ') * (' + formula + ')')
    } else {
      body.push('return ' + decimal(a.value) + ' + ' + distance + ' * (' + formula + ')')
    }
  }
  tree(0, keys.length - 1)
  body.push('}')
  return body.join('\n')
}
export function lowerCurves(defs, options) {
  if (!defs.some(d => d.kind === 'curve')) return { defs, curves: [], functions: [] }
  const scope = constantScope(),
    map = new Map(),
    out = [],
    functions = []
  let total = 0
  for (const d of defs) {
    if (d.kind !== 'curve') {
      scope.record(d)
      out.push(d)
      continue
    }
    total += d.keys.length
    if (total > 4096) fail(d.id, 'Use at most 4,096 animation keys in a module.')
    const spec = describe(d, scope)
    map.set(spec.name, spec)
    const source = [false, true].map(speed => functionText(spec, speed)).join('\n')
    functions.push(...generated(source, '<curve ' + spec.name + '>'))
  }
  function visit(o) {
    if (!o || typeof o !== 'object') return
    if (o.kind === 'call' && o.name.includes('.')) {
      const [owner, method] = o.name.split('.')
      if (map.has(owner)) {
        if (!['at', 'velocity'].includes(method))
          fail(o.t, 'Use ' + owner + '.at(seconds) or ' + owner + '.velocity(seconds).')
        o.name = owner + '_' + method
        o.t = { ...o.t, text: o.name }
      }
    } else if (o.kind === 'member' && o.a.kind === 'id' && map.has(o.a.name)) {
      const spec = map.get(o.a.name)
      if (!['duration', 'period', 'keys'].includes(o.prop))
        fail(o.t, 'A curve exposes keys, duration and period. Call at or velocity to sample it.')
      const count = o.prop === 'keys'
      Object.assign(o, {
        kind: 'num',
        value: count ? spec.keys.length : spec[o.prop],
        type: count ? 'integer' : 'real',
      })
      delete o.a
      delete o.prop
      return
    }
    for (const k of Object.keys(o))
      if (k !== 't' && k !== 'file' && k !== 'id' && k !== 'label') visit(o[k])
  }
  for (const d of out) if (!d.generated && (d.test === undefined || options.tests)) visit(d)
  return { defs: out, curves: [...map.values()], functions }
}
