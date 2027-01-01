// Consume the ndjson samples written by rover-economy.mjs. Iterating the
// same player through a season catches differences hidden by a fresh save
// per finish (stickers, repairs, level / medal bonuses and repeat goals).
import { readFileSync } from 'node:fs'
import { addVehicle, collection } from '../web/rover-pack/collection.mjs'
import { career, readCareer } from '../web/rover-pack/progress/model.mjs'
import { levelOf, blank } from '../web/rover-pack/driver.mjs'
import { settleRace } from '../web/rover-server/progress/career.mjs'
import { LINES, TIRES, ENGINES } from '../web/rover-pack/upgrades.mjs'
import { dice } from '../web/rover-pack/race.mjs'

function season(rows, seed) {
  const fleet = collection()
  addVehicle(fleet, 'courier')
  const state = readCareer(career({ credits: 60 }, blank(), fleet))
  let t = 0,
    n = 0,
    next = 0,
    novice = 0,
    twentieth = 0,
    early = 0,
    earned = 0,
    repairs = 0,
    track = 0,
    levelAt120 = 0
  const by = {}
  const random = dice(seed)
  let list = []
  while (t < 60 * 150 && n < 700) {
    if (!list.length) {
      list = [...rows]
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1))
        ;[list[i], list[j]] = [list[j], list[i]]
      }
    }
    const row = list.pop()
    const { run, elapsed, skill, day } = row
    t += elapsed
    n++
    if (!run || !row.valid) continue
    const outcome = settleRace(state, { ...run, skill: skill ?? 1 }, day ?? 20820)
    if (!outcome.ok) throw new Error('Invalid sample ' + row.pair)
    const reward = state.book.history[0]
    for (const line of reward.payout) {
      const name = line.name.startsWith('Place ') ? 'Place' : line.name
      by[name] = (by[name] || 0) + line.credits
    }
    earned += outcome.earned
    repairs += row.repair ?? 0
    track += run.count.cell
    if (!next && state.credits - repairs >= 1000) next = t / 60
    if (!early && state.credits - repairs >= LINES[0].steps[0].price) early = n
    const lvl = levelOf(state.book.xp).level
    if (!novice && lvl >= 2) novice = n
    if (!twentieth && lvl >= 20) twentieth = t / 60
    if (t <= 7200) levelAt120 = lvl
  }
  const rate = x => (x * 60) / t
  return {
    n,
    minutes: t / 60,
    toRover: next || Infinity,
    firstTurbo: early || Infinity,
    level2: novice,
    level20: twentieth || Infinity,
    levelAt120,
    gross: rate(earned),
    net: rate(earned - repairs),
    xp: rate(state.book.xp),
    coins: rate(track),
    repairs: rate(repairs),
    source: Object.fromEntries(
      Object.entries(by).map(([k, v]) => [k, Math.round(rate(v) * 10) / 10]),
    ),
  }
}
const prices = a => a.map(t => t.price).reduce((s, x) => s + x, 0)
const full =
  LINES.reduce((s, l) => s + prices(l.steps), 0) +
  prices(ENGINES[0].steps) +
  prices(TIRES.slice(0, 4))
const summary = {
  workshop: {
    lines: LINES.map(l => [l.id, ...l.steps.map(r => r.price)]),
    engines: ENGINES.map(e => [e.id, ...e.steps.map(r => r.price)]),
    tires: TIRES.map(t => t.price),
    full,
  },
  groups: [],
}
const groups = new Map()
for (const file of process.argv.slice(2)) {
  for (const raw of readFileSync(file, 'utf8').trim().split('\n')) {
    if (!raw) continue
    const row = JSON.parse(raw)
    if (!(row.elapsed > 0)) continue
    const name = [row.group, row.build, row.pilot, row.skill].join('/')
    if (!groups.has(name)) groups.set(name, [])
    groups.get(name).push(row)
  }
}
if (!groups.size) throw new Error('Expected samples (.ndjson) from rover-economy.mjs.')
for (const [group, rows] of groups) {
  if (!rows.some(x => x.run && x.valid)) continue
  const attempts = Array.from({ length: 24 }, (_, i) => season(rows, i + 1))
  const distribution = key => {
    const sorted = attempts.map(m => m[key]).sort((a, b) => a - b)
    return [2, 12, 21].map(i =>
      Number.isFinite(sorted[i]) ? Math.round(sorted[i] * 10) / 10 : null,
    )
  }
  const result = {
    group,
    races: rows.length,
    valid: rows.filter(x => x.valid).length,
    courses: new Set(rows.map(x => x.track)).size,
  }
  for (const key of [
    'toRover',
    'firstTurbo',
    'level2',
    'level20',
    'levelAt120',
    'gross',
    'net',
    'xp',
    'coins',
    'repairs',
  ])
    result[key] = distribution(key)
  result.samplePerMinute = attempts[0].source
  summary.groups.push(result)
}
console.log(JSON.stringify(summary, null, 2))
