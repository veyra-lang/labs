export const orchardFormat = 'skyloam.orchard.1'
export const recordLimit = 96 * 1024
const valid = ok => {
  if (!ok) throw Error('Use a complete Cloud Orchard flight.')
}

export function buildBed(vm, levels) {
  const { exports: e, arrays: a } = vm
  valid(
    e.orchard.value === 1 &&
      Array.isArray(levels) &&
      levels.length === 5 &&
      levels.every(x => Number.isSafeInteger(x) && x >= 0 && x <= 3),
  )
  valid(levels.reduce((x, y) => x + y, 0) <= e.orchardStock())
  const actual = a['shoot.height']
  for (const up of [false, true])
    for (let i = 0; i < 5; i++) {
      while (up ? actual[i] < levels[i] : actual[i] > levels[i]) valid(e.plantBlock(i, +up))
    }
}

export function pickedLeg(vm) {
  const { exports: e, arrays: a } = vm
  valid(e.orchard.value === 4)
  return {
    bed: [...a['shoot.height']],
    words: Array.from(a.groveTape.subarray(0, e.groveTicks.value)),
  }
}

// A saved crossing has no positions, awards or island count to trust. Rebuild
// each actual garden, then play its exact control words up to the landing.
export function readOrchard(vm, key, raw, complete = false) {
  valid(typeof raw === 'string' && raw.length > 0 && raw.length <= recordLimit)
  const record = JSON.parse(raw)
  valid(
    record?.format === orchardFormat &&
      record.key === key &&
      Object.keys(record).length === 4 &&
      Array.isArray(record.legs) &&
      record.legs.length <= 4,
  )
  const { exports: e } = vm
  valid(e.beginOrchard(key))
  for (const leg of record.legs) {
    valid(
      leg &&
        Object.keys(leg).length === 2 &&
        Array.isArray(leg.words) &&
        leg.words.length > 0 &&
        leg.words.length <= 3600,
    )
    buildBed(vm, leg.bed)
    valid(e.launchOrchard())
    for (const word of leg.words)
      valid(Number.isInteger(word) && word >= 0 && word <= 190 && e.flightWord(word))
    valid(e.bringHome())
  }
  if (record.pending !== null) {
    valid(!complete && e.orchard.value === 1)
    buildBed(vm, record.pending)
  } else valid(e.orchard.value === 5)
  return record
}

export function writeOrchard(vm, key, legs) {
  const done = vm.exports.orchard.value === 5
  const pending = done ? null : [...vm.arrays['shoot.height']]
  const raw = JSON.stringify({ format: orchardFormat, key, legs, pending })
  valid(raw.length <= recordLimit)
  return raw
}
