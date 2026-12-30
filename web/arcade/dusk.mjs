// After dark around the rules: which street and guests a run gets, the
// syrup cards between waves, and the card at the end.
import { ico } from './icons.mjs'
import { dailyShare, dailyWaves, nightMarks } from './shifts.mjs'

const bestKey = 'veyra.fizz.dusk.1'
export const medals = ['No medal', 'Bronze', 'Silver', 'Gold']
export const syrups = [
  ['bolt', 'Extra pop', 'Every shot hits 20% harder.'],
  ['reload', 'Quick hands', 'Reload in three quarters of the time.'],
  ['jump', 'Sugar legs', 'Run 9% faster and dash more often.'],
  ['can', 'Six-pack', 'Your throwing can is back sooner.'],
  ['star', 'Big bubbles', 'Bursts reach farther and hit harder.'],
  ['shield', 'Thick glass', '25 more shield at the start of each wave.'],
  ['heart', 'Sippy straw', 'Each pop gives back 3 health.'],
  ['cup', 'Spare bottle', 'Get up once more, with a big burst.'],
  ['aim', 'Bright gas', 'Signs fill faster and burn longer.'],
]
export const guestNames = ['Fizzler', 'Chomper', 'Corker', 'Golden can', 'Keg']
const today = () => globalThis.veyraPassport?.day?.() ?? Math.floor(Date.now() / 864e5)
function seedOf(day) {
  const own = globalThis.veyraPassport?.seed?.(day)
  return own ?? (Math.imul(day, 2654435761) >>> 1 || 1)
}
export function nightPlan(mode, { day, seed, map = -1 } = {}) {
  const now = today()
  if (mode === 'daily') {
    const date = Number.isInteger(day) && day > 20000 && day <= now ? day : now
    const number = seedOf(date)
    return { mode, day: date, counted: date === now, seed: number, map: number % 4 }
  }
  const number =
    Number.isInteger(seed) && seed > 0 && seed < 2 ** 31
      ? seed
      : (crypto.getRandomValues(new Uint32Array(1))[0] % 2147483639) + 1
  return { mode: 'rush', counted: true, seed: number, map: map >= 0 && map < 4 ? map : number % 4 }
}
// What the guests of a daily run are worth with one sign lit.
export function dailyMarks(vm, plan) {
  const { e, a, s } = vm
  e.startNight(plan.map, plan.seed, 1, 0, 0)
  let sum = 0
  for (let n = 1; n <= dailyWaves; n++) {
    e.listNight(n)
    for (let k = 0; k < s.coming; k++) sum += e.worth(a.guests[k])
  }
  return dailyShare.map(part => Math.round((sum * part * 2) / 50) * 50)
}
export function readBest() {
  try {
    const data = JSON.parse(localStorage.getItem(bestKey))
    return Number.isInteger(data?.wave) ? data : { wave: 0, takings: 0 }
  } catch {
    return { wave: 0, takings: 0 }
  }
}
export function finishNight(vm, night) {
  const { s, a } = vm
  const done = s.nightPhase === 1 ? s.night : s.night - 1
  const daily = night.mode === 'daily'
  const score = daily ? s.takings : done
  const marks = daily ? night.marks : nightMarks
  let medal = 0
  marks.forEach((mark, i) => {
    if (score >= mark) medal = i + 1
  })
  const past = readBest(),
    record = !daily && (done > past.wave || (done === past.wave && s.takings > past.takings))
  if (record)
    try {
      localStorage.setItem(bestKey, JSON.stringify({ wave: done, takings: s.takings }))
    } catch {}
  const pass = globalThis.veyraPassport
  if (night.counted)
    pass?.report('medal', { mode: night.mode, medal, ...(daily ? {} : { score: done }) })
  return {
    medal,
    marks,
    done,
    score,
    record: record && past.wave > 0,
    takings: s.takings,
    pops: a.player.pops[0],
    relay: s.topRelay,
  }
}
const coin = (n, got) =>
  '<i class="coinage m' + n + (got ? ' got' : '') + '">' + ico('cup') + '</i>'
export function syrupPanel(vm) {
  const { s, a } = vm
  return (
    '<p class="waveNote"><b class="mint">' +
    s.glowing +
    '/3</b> signs lit at closing time · <b class="gold">' +
    s.takings +
    '</b> coins</p><div class="syrups">' +
    [...a.tray]
      .map((n, i) => {
        const [icon, name, text] = syrups[n]
        const have = a.syrup[n]
        return (
          '<button class="syrup s' +
          n +
          '" data-act="syrup-' +
          i +
          '"><kbd>' +
          (i + 1) +
          '</kbd><i>' +
          ico(icon) +
          '</i><b>' +
          name +
          '</b><small>' +
          text +
          '</small><span class="have">' +
          (have ? 'You have ' + have : 'New') +
          '</span></button>'
        )
      })
      .join('') +
    '</div>'
  )
}
export function nightPanel(c, mainBtn) {
  const { night } = c,
    r = night.result,
    daily = night.mode === 'daily',
    next = r.marks[r.medal]
  const unit = v => (daily ? v + ' coins' : 'Wave ' + v)
  return (
    '<div class="nightEnd"><div class="medalRow">' +
    [1, 2, 3]
      .map(
        n =>
          '<span>' + coin(n, r.medal >= n) + '<small>' + unit(r.marks[n - 1]) + '</small></span>',
      )
      .join('') +
    '</div><div class="summary">' +
    [
      [r.done, 'Waves'],
      [r.takings, 'Coins'],
      [r.pops, 'Pops'],
      ['×' + Math.max(1, r.relay), 'Best chain'],
    ]
      .map(v => '<span><b>' + v[0] + '</b>' + v[1] + '</span>')
      .join('') +
    '</div><p>' +
    (r.record ? 'A new best. ' : '') +
    (next !== undefined ? medals[r.medal + 1] + ': ' + unit(next) + '. ' : '') +
    (night.counted ? '' : 'This is a past day, so it earns no medal. ') +
    (r.lit < 1.6
      ? 'Each lit sign multiplies your coins. Walk to a dark one first.'
      : r.relay < 4
        ? 'A popped fizzler bursts. Pop one in a crowd.'
        : 'Shoot a chomper in the back, or throw a can at it.') +
    '</p><div class="prize">+' +
    c.vm.s.reward +
    ' XP</div><div class="duo">' +
    mainBtn('leave', 'back', 'Lobby') +
    mainBtn('restart', 'reload', daily ? 'Try again' : 'One more night', 'play') +
    '</div></div>'
  )
}
