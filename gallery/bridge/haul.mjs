// The mail run and the daily line. The Veyra program draws the rivers, proves
// that each can be crossed and keeps the roll of paper. This file keeps score.
import { instantiate } from '../../src/index.mjs'
import { runFrame, runMode } from '../run.mjs'
import { offerSheet } from '../offer.mjs'
import { passport } from '../passport.mjs'
import { tones } from '../tones.mjs'

export const dailyGrades = [2, 5, 8]
export const haulMarks = [4, 8, 12]
export const riverSeed = (seed, i) => ((seed ^ ((i + 1) * 7919)) & 0x3fffffff) >>> 0
// Sheets, so less is better. par is the thrifty design of the test engineer.
export const lineMarks = par => [par * 2 + 6, par + 6, par + 2]
export const linePar = e =>
  function (seed) {
    let par = 0
    dailyGrades.forEach((grade, i) => (par += e.thrift(riverSeed(seed, i), grade)))
    return par
  }

const gifts = [
  ['Fresh roll', 'Six more sheets of paper'],
  ['Rolled steel', 'The rail bends further before it tears'],
  ['Good glue', 'Folds and ribbons hold a third more'],
  ['Light mail', 'Every train weighs less'],
  ['Long strips', 'Strips reach further'],
  ['Spare train', 'One more train may fall'],
]
const art = [
  'M7 4h10v13a3 3 0 0 1-3 3H6a3 3 0 0 0 3-3V7a3 3 0 0 0-3-3M11 9h4M11 13h4',
  'M3 9h18M3 13h18M6 9v4M10 9v4M14 9v4M18 9v4M5 17h14',
  'M9 3h6v4l2 3v10H7V10l2-3ZM7 14h10M12 3V1',
  'M3 7h18v12H3ZM3 7l9 7 9-7M8 3l4-2 4 2',
  'M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4',
  'M4 16V9h9V5h6v11ZM4 19h16M8 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4M16 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4',
]

export function mailRun(app) {
  const mode = runMode()
  if (!mode) return null
  const { e, a, get } = app,
    daily = mode === 'daily'
  const run = runFrame(app, {
    mode,
    low: daily,
    words: n =>
      daily ? n + ' sheets of paper' : n + (n === 1 ? ' river' : ' rivers') + ' crossed',
    mark: n => (daily ? n + ' sheets' : n + ' rivers'),
    marks: haulMarks,
    retry: () => line.start(),
  })
  if (daily) run.marks = lineMarks(linePar(instantiate(app.vm.module).exports)(run.seed))
  const shop = offerSheet('mailGifts')
  let index = 0,
    sheets = 0,
    falls = 0,
    over = false,
    wait = 0
  const line = {
    daily,
    run,
    open: () => {},
    get over() {
      return over
    },
    get busy() {
      return shop.open || run.open
    },
    // Opens the river on screen again, with an empty drawing.
    again: () => e.riverAgain(!daily),
    get label() {
      return daily
        ? 'River ' + (index + 1) + ' of ' + dailyGrades.length
        : 'River ' + get('haulRiver')
    },
    get title() {
      if (daily) return line.sheets + (line.sheets === 1 ? ' sheet used' : ' sheets used')
      const left = get('haulTrains')
      return left + (left === 1 ? ' train left' : ' trains left')
    },
    get sheets() {
      return sheets + falls
    },
    get paper() {
      return daily
        ? 'Paper ' + (get('paper') - get('spent')) + ' · spent ' + get('spent')
        : 'Roll ' + (get('paper') - get('spent')) + ' / ' + get('paper')
    },
    get opening() {
      if (daily)
        return index
          ? 'The next river. ' + run.marks[2] + ' sheets in all earn gold.'
          : 'Three rivers. Use as little paper as you can. A fall costs one sheet.'
      return get('haulRiver') === 1
        ? 'One roll of paper for the whole line. What you save goes on to the next river.'
        : '+' + get('haulGift') + ' sheets for this river.'
    },
    deal() {
      if (daily) return e.charter(riverSeed(run.seed, index), dailyGrades[index]) > 0
      if (!get('haulRiver')) e.haulOpen(run.seed)
      return true
    },
    hint() {
      if (daily) falls++
      else e.haulHint()
      tones.play('tap')
    },
    test: () => (daily ? e.loadTest() : e.haulTest()),
    seek: tick => (daily ? e.seek(tick) : e.haulSeek(tick)),
    // The trial is over. The words go to the note under the bridge.
    settle(good) {
      if (daily) {
        if (!good) {
          falls++
          return 'The fall cost one sheet. Mend the bridge.'
        }
        sheets += get('spent')
        if (index === dailyGrades.length - 1) {
          over = true
          run.finish(line.sheets, {
            wait: 1900,
            note:
              sheets +
              ' in the bridges' +
              (falls ? ', ' + falls + ' for falls and hints.' : ' and no fall.'),
          })
          return 'The line is open.'
        }
        wait = 1.9
        return get('spent') + ' sheets. On to the next river.'
      }
      const kind = e.haulSettle()
      if (kind === 1) {
        tones.chain(get('haulDone'), { root: 57, after: 0.4 })
        if (get('haulDone') === 6) passport.report('bridge', 'feat', { id: 'sixrivers' })
        wait = 1.9
        return get('haulRoll') + ' sheets left on the roll.'
      }
      if (get('haulTrains') > 0)
        return get('haulTrains') === 1 ? 'One train left. Mend the bridge.' : 'Mend the bridge.'
      over = true
      run.finish(get('haulDone'), {
        wait: 1500,
        note: get('haulRoll') + ' sheets were left on the roll.',
      })
      return 'The last train is in the river.'
    },
    next() {
      wait = 0
      if (over) {
        run.reopen()
        return
      }
      if (daily) {
        index++
        line.open()
        return
      }
      const go = () => {
        e.haulNext()
        line.open()
      }
      if (get('haulDone') % 3) {
        go()
        return
      }
      shop.show({
        label: get('haulDone') + ' rivers crossed · ' + get('haulRoll') + ' sheets on the roll',
        title: 'Pick one for the road',
        cards: [...a.haulOffer].map(k => [art[k], ...gifts[k]]),
        pick(i) {
          e.haulTake(i)
          go()
        },
      })
    },
    // Looking at the recording stops the clock to the next river.
    hold() {
      wait = 0
    },
    start() {
      run.cancel()
      shop.close()
      index = sheets = falls = wait = 0
      over = false
      if (!daily) e.haulOpen(run.seed)
      line.open()
    },
    tick(dt) {
      if (wait > 0 && (wait -= dt) <= 0) line.next()
    },
  }
  line.book = {
    current: 0,
    practice: false,
    chapter: 'Drawn river',
    get label() {
      return line.label
    },
    get title() {
      return line.title
    },
    shown: false,
    save() {},
    slip() {},
    finish() {},
    map() {},
    next: () => line.next(),
    start: () => line.start(),
  }
  return line
}
