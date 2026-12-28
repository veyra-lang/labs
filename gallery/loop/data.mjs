// These helpers move integers between the simulation and local files.
// The planner, the checker and every plotted sample run in WebAssembly.
export const slots = 64
export const wires = ['writer_a', 'writer_b', 'busy', 'collision', 'valid', 'outside_window']
const columns = ['a', 'b', 'busy', 'collision', 'valid', 'late']
export const bit = (a, channel, t) => Number(a['trace.' + columns[channel]][t] > 0)
export function valueChanges(a, unit = 10) {
  if (![1, 10, 100].includes(unit)) throw Error('Choose a tick of 1, 10 or 100 ns.')
  const names = 'abcdef'
  const out = [
    '$version Veyra Pocket Circuit $end',
    '$timescale ' + unit + ' ns $end',
    '$scope module shared_wire $end',
  ]
  for (const [i, name] of wires.entries())
    out.push('$var wire 1 ' + names[i] + ' ' + name + ' $end')
  out.push('$upscope $end', '$enddefinitions $end', '#0', '$dumpvars')
  const last = []
  for (let t = 0; t <= slots; t++) {
    const changes = []
    for (let i = 0; i < names.length; i++) {
      const n = t === slots ? 0 : bit(a, i, t)
      if (n !== last[i]) changes.push(n + names[i])
      last[i] = n
    }
    if (t && (changes.length || t === slots)) out.push('#' + t)
    out.push(...changes)
    if (t === 0) out.push('$end')
  }
  return out.join('\n') + '\n'
}
export function snapshot(app, selected, unit) {
  const n = app.get('queued')
  return {
    format: 'veyra.bus.1',
    scenario: app.get('scenario'),
    unit,
    selected,
    starts: Array.from(app.a['job.start'].slice(0, n)),
    locks: Array.from(app.a['job.locked'].slice(0, n), Boolean),
  }
}
export function queues(app) {
  const cases = []
  for (let i = 3; i >= 0; i--) {
    app.e.loadCase(i)
    cases[i] = Array.from(app.a['job.width'].slice(0, app.get('queued')))
  }
  return cases
}
export function restore(app, raw, cases) {
  if (
    raw?.format !== 'veyra.bus.1' ||
    !Number.isInteger(raw.scenario) ||
    raw.scenario < 0 ||
    raw.scenario > 3 ||
    ![1, 10, 100].includes(raw.unit) ||
    !Number.isInteger(raw.selected) ||
    !Array.isArray(raw.starts) ||
    !Array.isArray(raw.locks)
  )
    return false
  // Widths come from the compiled presets at startup. No input can
  // change a deadline or substitute a trace for the current execution.
  if (!validateSchedule(cases[raw.scenario], raw)) return false
  app.e.loadCase(raw.scenario)
  for (const [i, start] of raw.starts.entries()) {
    app.a['job.start'][i] = start
    app.a['job.locked'][i] = Number(raw.locks[i])
  }
  app.e.inspect()
  return true
}
function validateSchedule(widths, data) {
  if (
    !widths ||
    data.starts.length !== widths.length ||
    data.locks.length !== data.starts.length ||
    data.selected < 0 ||
    data.selected >= data.starts.length
  )
    return false
  for (let i = 0; i < data.starts.length; i++) {
    if (
      typeof data.locks[i] !== 'boolean' ||
      !Number.isInteger(data.starts[i]) ||
      data.starts[i] < 0 ||
      data.starts[i] + widths[i] > slots
    )
      return false
  }
  return true
}
