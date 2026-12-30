// Mate rush and the daily ten. The Veyra program draws every position and
// proves that it has one answer. This file keeps the clock and the strikes.
import { runFrame, runMode } from '../run.mjs'
import { passport } from '../passport.mjs'
import { tones } from '../tones.mjs'

export const rushClock = 180
export const rushMarks = [8, 14, 20]
export const dailyCount = 10
export const dailyMarks = [5, 7, 9]
// 0 stands for a mate in two from the sealed files.
const dailyRanks = [1, 2, 2, 3, 0, 4, 5, 0, 7, 8]
export function position(seed, i, daily) {
  const mixed = (Math.imul(seed ^ (i + 1), 2654435761) ^ Math.imul(i + 11, 40503)) >>> 1
  const rank = daily ? dailyRanks[i] : i % 5 === 4 ? 0 : Math.min(10, 1 + Math.floor(i * 0.42))
  return { rank, seed: mixed || 1, file: 11 + (mixed % 20), form: (mixed >> 6) % 4 }
}

export function puzzleRush(app) {
  const mode = runMode()
  if (!mode) return null
  const { e, get } = app,
    daily = mode === 'daily'
  const run = runFrame(app, {
    mode,
    words: n =>
      n + (daily ? ' of ' + dailyCount : n === 1 ? ' position' : ' positions') + ' solved',
    mark: n => n + ' solved',
    marks: daily ? dailyMarks : rushMarks,
    retry: () => rush.retry(),
  })
  let index = 0,
    solved = 0,
    strikes = 0,
    streak = 0,
    longest = 0,
    clock = rushClock,
    wait = 0,
    over = false,
    started = false,
    marks = []
  const rush = {
    daily,
    run,
    retry: () => {},
    load: () => {},
    begin() {
      run.cancel()
      index = solved = strikes = streak = longest = wait = 0
      clock = rushClock
      over = started = false
      marks = []
      rush.load()
    },
    deal() {
      const next = position(run.seed, index, daily)
      return next.rank ? e.rushOpen(next.seed, next.rank) : e.rushFile(next.file, next.form)
    },
    get hold() {
      return wait > 0 || over
    },
    get over() {
      return over
    },
    get facts() {
      return { index, solved, strikes, streak, clock, marks, started }
    },
    wake() {
      started = true
    },
    solved() {
      solved++
      streak++
      longest = Math.max(longest, streak)
      marks.push(true)
      if (!daily && streak % 5 === 0) clock = Math.min(rushClock, clock + 10)
      if (streak === 8) passport.report('chess', 'feat', { id: 'eight' })
      tones.play('coin')
      tones.chain(streak, { root: 62, after: 0.12 })
      close(0.85)
    },
    missed() {
      strikes++
      streak = 0
      marks.push(false)
      tones.play('no')
      close(1.9)
    },
    // Returns true when the next position should be opened.
    tick(dt) {
      if (over) return false
      if (started && !daily && wait <= 0) {
        const before = Math.ceil(clock)
        clock = Math.max(0, clock - dt)
        if (clock < 10 && Math.ceil(clock) < before) tones.note(880, { dur: 0.05, gain: 0.06 })
        if (!clock) end()
      }
      if (wait > 0) {
        wait -= dt
        if (wait <= 0) {
          if (over) return false
          index++
          rush.load()
          return true
        }
      }
      return false
    },
  }
  function close(time) {
    if (daily ? marks.length === dailyCount : strikes >= 3) end(time)
    else wait = time
  }
  function end(time = 0.3) {
    over = true
    run.finish(solved, {
      title: daily && solved === dailyCount ? 'All ten' : '',
      note:
        'Longest streak ' +
        longest +
        (daily ? '.' : strikes >= 3 ? ' · three misses.' : ' · the clock ran out.'),
      wait: time * 1000 + 300,
    })
  }
  rush.book = {
    current: 0,
    practice: false,
    label: '',
    title: '',
    chapter: '',
    shown: false,
    save() {},
    slip() {},
    map() {},
    next() {},
    finish: () => rush.solved(),
    start: () => rush.begin(),
  }
  return rush
}
