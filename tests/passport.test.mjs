import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import {
  adoptSaves,
  apply,
  challengesFor,
  dailySeed,
  dayNumber,
  firstDay,
  fresh,
  levelAt,
  markDay,
  openPassport,
  oneDay,
  passportKey,
  restore,
  streakNow,
  suggest,
  utcDay,
} from '../gallery/passport.mjs'
import { badges, games, tasks } from '../gallery/passport-book.mjs'
import { medalFor } from '../gallery/run.mjs'

const memory = (start = {}) => {
  const data = new Map(Object.entries(start))
  return {
    data,
    getItem: k => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, String(v)),
  }
}

test('passport: a UTC day gives everyone the same three tasks from three games', () => {
  assert.equal(dayNumber(firstDay), 1)
  assert.equal(utcDay(Date.UTC(2026, 11, 30, 0, 0, 0)), firstDay)
  assert.equal(utcDay(Date.UTC(2026, 11, 30, 23, 59, 59)), firstDay)
  const seen = new Set()
  for (let d = firstDay; d < firstDay + 400; d++) {
    const list = challengesFor(d)
    assert.equal(list.length, 3)
    assert.equal(new Set(list.map(t => t.game)).size, 3)
    assert.deepEqual(challengesFor(d), list)
    for (const t of list) seen.add(t.id)
  }
  assert.equal(seen.size, tasks.length, 'every task comes round')
})
test('passport: seeds are positive, stable and different for each game', () => {
  const seeds = Object.keys(games).map(id => dailySeed(id, firstDay))
  assert.equal(new Set(seeds).size, seeds.length)
  for (const id of Object.keys(games))
    for (let d = 0; d < 50; d++) {
      const s = dailySeed(id, firstDay + d)
      assert.ok(Number.isInteger(s) && s > 0 && s < 2 ** 31)
      assert.equal(s, dailySeed(id, firstDay + d))
    }
})
test('passport: a streak forgives one missed day in seven', () => {
  const s = { last: 0, days: 0, best: 0, grace: 0 }
  assert.ok(markDay(s, 100))
  assert.ok(!markDay(s, 100), 'a second run on one day changes nothing')
  assert.ok(markDay(s, 101))
  assert.equal(streakNow(s, 103), 2, 'one missed day can still be saved')
  markDay(s, 103)
  assert.equal(s.days, 3)
  assert.equal(streakNow(s, 105), 0, 'a second miss in the week is not forgiven')
  markDay(s, 104)
  markDay(s, 106)
  assert.equal(s.days, 1)
  for (let d = 107; d < 111; d++) markDay(s, d)
  markDay(s, 112)
  assert.equal(s.days, 6, 'a week later there is another free day')
  assert.ok(!markDay(s, 90), 'a clock that moves back changes nothing')
  assert.equal(s.last, 112)
  assert.equal(s.best, 6)
})
test('passport: tasks pay once and all three add a sweep', () => {
  const page = fresh()
  const list = challengesFor(firstDay)
  const play = t => {
    let paid = 0
    for (let i = 0; i < (t.times ?? 1); i++)
      paid += apply(page, firstDay, t.game, t.event, {
        id: t.feat,
        stars: t.stars,
        mode: t.mode ?? 'any',
        medal: t.medal,
      }).tasks.length
    return paid
  }
  for (const t of list) {
    assert.equal(play(t), 1)
    assert.equal(play(t), 0)
  }
  assert.equal(page.sweeps, 1)
  assert.ok(page.badges.sweep)
  apply(page, firstDay + 1, 'rail', 'won')
  assert.ok(page.today.done.length < 3, 'a new day starts clean')
})
test('passport: stars and medals pay for the improvement only', () => {
  const page = fresh()
  const first = apply(page, 9, 'echo', 'won', { level: 4, stars: 1 })
  const better = apply(page, 9, 'echo', 'won', { level: 4, stars: 3 })
  const again = apply(page, 9, 'echo', 'won', { level: 4, stars: 2 })
  assert.equal(page.stars.echo[4], 3)
  assert.ok(first.xp > better.xp && better.xp > again.xp)
  apply(page, 9, 'glass', 'medal', { mode: 'daily', medal: 3 })
  apply(page, 9, 'glass', 'medal', { mode: 'daily', medal: 1 })
  assert.equal(page.today.medals.glass, 3)
  assert.equal(page.gold, 1)
  const low = (score, mode = 'sprint') =>
    apply(page, 9, 'glass', 'medal', { mode, score, low: true })
  assert.equal(low(12).record, false)
  assert.equal(low(9).record, true)
  assert.equal(low(11).record, undefined)
  assert.equal(page.best.glass.sprint, 9)
  assert.equal(medalFor(7, [999, 9, 7], true), 3)
  assert.equal(medalFor(8, [999, 9, 7], true), 2)
  assert.equal(medalFor(10, [5, 10, 15]), 2)
})
test('passport: levels rise with no gaps', () => {
  assert.deepEqual(
    [0, 79, 80, 199, 200].map(xp => levelAt(xp).level),
    [1, 1, 2, 2, 3],
  )
  for (let xp = 0; xp < 40000; xp += 37) {
    const now = levelAt(xp)
    assert.ok(now.into >= 0 && now.into < now.need)
  }
})
test('passport: damaged saves are cleaned and never throw', () => {
  for (const text of ['', '{', 'null', '[]', '5', '{"v":2}', 'x'.repeat(300000)])
    assert.deepEqual(restore(text), fresh())
  const page = restore(
    JSON.stringify({
      v: 1,
      xp: -4,
      last: 'constructor',
      runs: { rail: { n: 3, won: 'two' }, nope: { n: 9 } },
      stars: { rail: { 1: 3, 2: 9, __proto__: 3, x: 1 } },
      best: { rail: { rush: 40, BAD: 1, daily: null } },
      feats: { 'rail:ok': 2, 'rail:<b>': 5 },
      streak: { last: 1e12, days: 4 },
      today: { day: 5, done: ['rail-run', 'rail-run', 'made-up'], hits: [], medals: { rail: 7 } },
      badges: { first: 12, ghost: 3 },
    }),
  )
  assert.equal(page.xp, 0)
  assert.equal(page.last, '')
  assert.deepEqual(page.runs, { rail: { n: 3, won: 0 } })
  assert.deepEqual(page.stars, { rail: { 1: 3 } })
  assert.deepEqual(page.best, { rail: { rush: 40 } })
  assert.deepEqual(page.feats, { 'rail:ok': 2 })
  assert.deepEqual(page.today.done, ['rail-run'])
  assert.deepEqual(page.today.medals, {})
  assert.deepEqual(page.badges, { first: 12 })
})
test('passport: a blocked store keeps the tab playable', () => {
  const blocked = openPassport(
    () => {
      throw Error('SecurityError')
    },
    () => firstDay * oneDay,
  )
  assert.ok(blocked.report('rail', 'won').xp > 0)
  assert.equal(blocked.read().runs.rail.n, 1)
  assert.equal(blocked.saved, false)
  const full = memory()
  full.setItem = () => {
    throw Error('QuotaExceededError')
  }
  const p = openPassport(
    () => full,
    () => firstDay * oneDay,
  )
  p.report('rail', 'won')
  p.report('echo', 'lost')
  assert.equal(p.read().runs.rail?.n, 1)
  assert.equal(p.saved, false)
  assert.deepEqual(p.report('unknown', 'won').tasks, [])
})
test('passport: two tabs add to the same page', () => {
  const store = memory()
  const clock = () => firstDay * oneDay
  const a = openPassport(() => store, clock),
    b = openPassport(() => store, clock)
  a.report('rail', 'won')
  b.report('rail', 'won')
  a.report('echo', 'won')
  assert.equal(restore(store.getItem(passportKey)).runs.rail.n, 2)
  assert.equal(restore(store.getItem(passportKey)).runs.echo.n, 1)
})
test('passport: older campaign saves are credited once and left alone', () => {
  const rail = '{"v":1,"done":3,"last":4,"draft":null}'
  const store = memory({
    'veyra.rail.campaign.1': rail,
    'veyra.fable.echo.1': JSON.stringify({
      version: 1,
      next: 3,
      stars: [3, 2, ...Array(48).fill(0)],
    }),
    'veyra.fable.silk.1': 'broken',
  })
  const page = adoptSaves(fresh(), store)
  assert.deepEqual(page.stars.rail, { 1: 1, 2: 1, 3: 1 })
  assert.deepEqual(page.stars.echo, { 1: 3, 2: 2 })
  assert.equal(page.xp, 50)
  assert.equal(store.getItem('veyra.rail.campaign.1'), rail)
})
test('passport: there is always something to play next', () => {
  const page = fresh()
  assert.equal(suggest(page, firstDay).kind, 'task')
  page.today = { day: firstDay, hits: {}, done: challengesFor(firstDay).map(t => t.id), medals: {} }
  assert.equal(suggest(page, firstDay).kind, 'new')
  page.runs.glass = { n: 3, won: 1 }
  assert.equal(suggest(page, firstDay).kind, 'daily')
  for (const id of Object.keys(games)) {
    page.runs[id] = { n: 1, won: 1 }
    page.today.medals[id] = 3
  }
  assert.ok(games[suggest(page, firstDay).game])
})
test('passport: every task and stamp can be earned from code that exists', () => {
  assert.ok(badges.length >= 30)
  assert.equal(new Set(badges.map(b => b.id)).size, badges.length)
  assert.equal(new Set(tasks.map(t => t.id)).size, tasks.length)
  for (const t of tasks) {
    assert.ok(Object.hasOwn(games, t.game))
    if (t.to?.includes('daily')) assert.ok(games[t.game].daily, t.id)
    if (t.to?.includes('rush')) assert.ok(games[t.game].rush, t.id)
    if (!t.feat) continue
    const dir = { play: 'game', arcade: 'web/arcade', powder: 'web/powder' }[t.game]
    const at = dir ?? 'gallery/' + t.game
    const code = readdirSync(at)
      .filter(f => f.endsWith('.mjs'))
      .map(f => readFileSync(at + '/' + f, 'utf8'))
      .join('\n')
    assert.ok(code.includes("id: '" + t.feat + "'"), t.id + ' is never reported')
  }
})
