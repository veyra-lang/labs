// What a night of deliveries is worth. The endless night counts legs. The
// daily one counts postage, as a share of what its letters are worth.
export const nightMarks = [3, 7, 11]
export const dailyLegs = 4
export const dailyShare = [1, 2.8, 5.6]
export const nightMedals = ['No medal', 'Bronze', 'Silver', 'Gold']
export const nightKits = [
  ['thermos', 'Hot thermos', 'Dig yourself out of the snow once.'],
  ['scarf', 'Long scarf', 'The ring stays gold for longer.'],
  ['ink', 'Gold ink', 'Golden boxes pay double.'],
  ['wax', 'Fast wax', 'The board runs quicker on every straight.'],
  ['bell', 'Loud bell', 'Each letter holds the snow back longer.'],
  ['stamp', 'Air stamp', 'Letters thrown from a jump pay one more time.'],
  ['wings', 'Paper wings', 'Jumps hang in the air.'],
  ['satchel', 'Second satchel', 'Five more letters, and spare ones pay more.'],
  ['fence', 'Snow fence', 'Three gates in a row hold the snow back.'],
]
const first = 20817
const today = () => globalThis.veyraPassport?.day?.() ?? Math.floor(Date.now() / 864e5)
function seedOf(day) {
  return globalThis.veyraPassport?.seed?.(day) ?? (Math.imul(day, 2654435761) >>> 1 || 1)
}
export function planNight(kind, { day, seed } = {}) {
  const now = today()
  if (kind === 'daily') {
    const date = Number.isInteger(day) && day >= first && day <= now ? day : now
    return { kind, day: date, counted: date === now, seed: seedOf(date) }
  }
  const given = Number.isInteger(seed) && seed > 0 && seed < 2 ** 31
  return {
    kind: 'rush',
    counted: true,
    seed: given ? seed : (crypto.getRandomValues(new Uint32Array(1))[0] % 2147483639) + 1,
  }
}
export function dailyMarks(api, seed) {
  const par = api.nightPar(seed, dailyLegs)
  return dailyShare.map(share => Math.round((par * share) / 10) * 10)
}
export function judgeNight(plan, state, marks) {
  const legs = state.nightPhase === 1 ? state.nightLeg : state.nightLeg - 1
  const score = plan.kind === 'daily' ? state.postage : legs
  return { legs, score, medal: marks.filter(mark => score >= mark).length }
}
const key = 'veyra.lastlight.night.1'
export function bestNight() {
  try {
    const kept = JSON.parse(localStorage.getItem(key))
    return Number.isInteger(kept?.legs) ? kept : { legs: 0, postage: 0 }
  } catch {
    return { legs: 0, postage: 0 }
  }
}
export function keepNight(legs, postage) {
  const old = bestNight()
  if (legs < old.legs || (legs === old.legs && postage <= old.postage)) return false
  try {
    localStorage.setItem(key, JSON.stringify({ legs, postage }))
  } catch {}
  return old.legs > 0
}
