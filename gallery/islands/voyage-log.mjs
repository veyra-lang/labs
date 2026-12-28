import { instantiate } from '../../src/index.mjs'

// A voyage is a seed, three little arrangements and the pilot's inputs.
// Re-simulate the record on import. Do not trust a saved score or position.
const check = ok => {
  if (!ok) throw Error('Invalid wind route')
}
export const voyageKey = 'skyloam.wind.1'
export function leg(vm) {
  const { arrays: a, exports: e } = vm
  const cells = Array.from(a['yard.tool'], (kind, i) =>
    kind ? kind * 4 + a['yard.heading'][i] : 0,
  )
  const flight =
    e.voyage.value === 1
      ? ''
      : btoa(String.fromCharCode(...a.commands.subarray(0, e.airTicks.value)))
  return { cells, flight }
}
export function writeVoyage(vm, landed) {
  const e = vm.exports
  return JSON.stringify({
    format: voyageKey,
    seed: e.worldSeed.value,
    landed,
    now: e.voyage.value === 5 ? null : leg(vm),
    phase: e.voyage.value,
    retries: e.retries.value,
    borrowed: e.borrowed.value,
  })
}
function replay(vm, record, phase) {
  const { arrays: a, exports: e } = vm
  check(record && Array.isArray(record.cells) && record.cells.length === 49)
  check(typeof record.flight === 'string' && record.flight.length <= 5464)
  for (let i = 0; i < 49; i++) if (a['yard.tool'][i]) check(e.fit(i, 0, 0))
  record.cells.forEach((code, i) => {
    check(Number.isInteger(code) && code >= 0 && code <= 15)
    if (code) check(code >= 4 && e.fit(i, code >> 2, code & 3))
  })
  e.undos.value = e.historyEnd.value = e.turns.value = 0
  if (phase !== 1) {
    check(e.launch())
    const sequence = atob(record.flight)
    check(sequence.length <= 4096)
    for (let i = 0; i < sequence.length; i++) check(e.flyInput(sequence.charCodeAt(i)))
  } else check(record.flight === '')
  check(e.voyage.value === phase)
}
export function readVoyage(vm, json) {
  check(typeof json === 'string' && json.length <= 24000)
  const s = JSON.parse(json)
  check(s?.format === voyageKey && Array.isArray(s.landed))
  check(Number.isInteger(s.seed) && s.seed >= 1 && s.seed <= 9999999)
  check(Number.isInteger(s.phase) && s.phase >= 1 && s.phase <= 5)
  check(s.phase === 5 ? s.landed.length === 3 && s.now === null : s.landed.length < 3)
  check(Number.isSafeInteger(s.retries) && s.retries >= 0 && s.retries < 1e6)
  check(Number.isFinite(s.borrowed) && s.borrowed >= 0 && s.borrowed < 1e6)
  const next = instantiate(vm.module),
    e = next.exports
  e.beginVoyage(s.seed)
  for (const record of s.landed) {
    replay(next, record, 4)
    check(e.unload())
  }
  if (s.phase !== 5) replay(next, s.now, s.phase)
  e.retries.value = s.retries
  e.borrowed.value = s.borrowed
  e.flowClock.value = 30
  const generation = vm.exports.revision.value + 1
  const circuit = vm.exports.circuit.value + 1
  new Uint8Array(vm.exports.memory.buffer).set(new Uint8Array(e.memory.buffer))
  for (const g of vm.manifest.globals) vm.exports[g.name].value = e[g.name].value
  vm.exports.revision.value = generation
  vm.exports.circuit.value = circuit
  return s.landed
}
