import { TickLoop } from '../runtime.mjs'
import { MatchError, bounded, limits, mix, sum } from './wire.mjs'

export function rules(source) {
  if (
    typeof source !== 'string' ||
    !source.trim() ||
    source.length > limits.sourceBytes ||
    new TextEncoder().encode(source).length > limits.sourceBytes
  )
    throw new MatchError('rules', 'Use a Veyra rules file up to 192 KiB.')
  return source.replaceAll('\r\n', '\n').replaceAll('\r', '\n')
}
export function configuration(input) {
  const players = bounded(input.players ?? 2, 2, limits.players, 'players')
  return {
    players,
    seat: bounded(input.seat ?? 0, 0, players - 1, 'seat'),
    room: bounded(input.room ?? 0, 0, 0xffffffff, 'room'),
    hz: bounded(input.hz ?? 60, 1, 240, 'ticks per second'),
    prediction: bounded(input.prediction ?? 24, 1, limits.prediction, 'prediction window'),
    frames: bounded(input.frames ?? 1200, 1, limits.frames, 'match length'),
    maxHistory: bounded(
      input.maxHistory ?? 2 * 1024 * 1024,
      16,
      limits.historyBytes,
      'history bytes',
    ),
    budget: bounded(input.budget ?? 100000, 1000, 10000000, 'budget per tick'),
  }
}
// A game's two functions see ordinary integers. Packing four independent
// bytes into the clock's signed input stays an implementation detail.
export function program(source, players) {
  let suffix = 0
  while (source.includes('rbStart' + suffix) || source.includes('rbAdvance' + suffix)) suffix++
  const init = 'rbStart' + suffix,
    step = 'rbAdvance' + suffix
  const lane = i => '((word >>> ' + 8 * i + ') & 255)'
  const args = Array.from({ length: 4 }, (_, i) => lane(i)).join(', ')
  return {
    init,
    step,
    source:
      source +
      '\n\npub fn ' +
      init +
      '() { start(' +
      players +
      ') }\n' +
      'pub fn ' +
      step +
      '(word: int) { advance(' +
      args +
      ') }\n',
  }
}
export function simulation(source, config, replayLength = 0) {
  const p = program(source, config.players)
  const interval = replayLength ? 30 : 1
  const retained = replayLength ? Math.max(interval, replayLength + 1) : config.prediction + 1
  const count = Math.ceil(retained / interval) + 1
  const loop = new TickLoop(p.source, {
    init: p.init,
    step: p.step,
    hz: config.hz,
    budget: config.budget,
    historyTicks: retained,
    interval,
    commandLimit: retained + interval,
    maxHistory: config.maxHistory,
  })
  if (loop.frameBytes * count > config.maxHistory) {
    const needed = loop.frameBytes * count
    loop.dispose()
    throw new MatchError(
      'memory',
      'The rollback window needs ' + needed + ' bytes of checkpoints.',
      { needed },
    )
  }
  return loop
}
function names(vm) {
  return vm.manifest.globals.filter(v => !v.name.startsWith('$'))
}
export function observations(vm) {
  const values = Object.fromEntries(
    names(vm).map(v => {
      const value = vm.exports[v.name].value
      return [v.name, v.ty === 'bool' ? Boolean(value) : value]
    }),
  )
  const fields = Object.fromEntries(
    vm.manifest.arrays.map(v => [v.name, vm.arrays[v.name].slice()]),
  )
  return { values, fields }
}
// Include real state only. Runtime fuel, hidden alignment gaps, static
// compiler memory and host bookkeeping must never affect correspondence.
export function stateHasher(vm) {
  const list = names(vm).map(v => vm.exports[v.name])
  const data = new Uint8Array(list.length * 8)
  const words = new DataView(data.buffer)
  const memory = vm.exports.memory?.buffer
  const fields = vm.manifest.arrays.map(v => new Uint8Array(memory, v.offset, v.bytes))
  return tick => {
    for (let i = 0; i < list.length; i++) words.setFloat64(i * 8, list[i].value, true)
    let hash = mix(0x811c9dc5, tick)
    hash = sum(data, hash)
    for (const lane of fields) hash = sum(lane, hash)
    return hash
  }
}
