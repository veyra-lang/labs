// The Long reign and the daily court. The Veyra rules deal every hand and
// every gift. This file opens them, keeps the score and shows the offers.
import { instantiate, Timeline } from '../../src/index.mjs'
import { runFrame, runMode } from '../run.mjs'
import { passport } from '../passport.mjs'
import { offerSheet } from '../offer.mjs'
import { courtPar } from './clerk.mjs'
import { houses } from './writs.mjs'

export const reignMarks = [4, 8, 13]
export const courtOfDay = seed => ({ number: 1 + (seed % 1000), custom: 1 + ((seed >>> 10) % 10) })
export const courtMarks = par => [par + 5, par + 2, par]

const heart = 'M12 20C4 14 3 9 6 6c2-2 5-1 6 2 1-3 4-4 6-2 3 3 2 8-6 14Z',
  blade = 'M19 3 9 15M7 13l5 5M9 15l-5 6M19 3l1 3-9 11',
  cup = 'M6 4h12c0 6-2 9-6 9S6 10 6 4ZM12 13v6M8 20h8',
  seal =
    'M12 3l2.4 2.3 3.3-.4.6 3.3 2.9 1.6L19.700 13l1.500 3-2.900 1.600-.6 3.300-3.300-.4L12 21l-2.400-.5-3.300.4-.6-3.300L2.800 16l1.500-3L2.800 9.800l2.900-1.600.6-3.300 3.300.4ZM8.500 12h7',
  scroll = 'M7 4h11v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2h9v2M10 8h5M10 12h5',
  key = 'M8 9a4 4 0 1 1 0 6 4 4 0 0 1 0-6ZM12 12h9M18 12v4'
const plain = {
  0: [heart, 'The physician', 'Heal 16.'],
  1: [cup, 'A longer table', '+6 maximum health. Heal 8.'],
  2: [blade, 'A whetstone', '+1 damage on every attack.'],
  11: [seal, 'Oath of fasting', '+2 damage. Nobody can heal from now on.'],
  12: [seal, 'Oath of peace', '+2 damage. Nobody can use armour from now on.'],
  13: [seal, 'Oath of revenge', '+8 maximum health, heal 8. All attacks gain 3.'],
  14: [key, 'A pardon', 'Break every sealed law. Heal 6.'],
}
const customs = [
  '',
  'Steel',
  'Oak',
  'Longbow',
  'Grail',
  'Hourglass',
  'Ambush',
  '',
  'Dawn',
  '',
  'Fresh ink',
]

export function longReign(app) {
  const mode = runMode()
  if (!mode) return null
  const { e, a, get, $ } = app,
    daily = mode === 'daily'
  document.body.classList.add('reign')
  const history = new Timeline(app.vm, { steps: 24 }),
    offer = offerSheet('courtGift')
  let wait = 0,
    ended = false
  const run = runFrame(app, {
    mode,
    low: daily,
    words: n =>
      daily ? 'Crowned in ' + n + ' turns' : n + (n === 1 ? ' ruler' : ' rulers') + ' dethroned',
    mark: n => (daily ? n + ' turns' : n + ' rulers'),
    marks: reignMarks,
    retry: () => court.retry(),
  })
  const today = courtOfDay(run.seed)
  if (daily) {
    const vm = instantiate(app.vm.module)
    run.marks = courtMarks(courtPar(vm, () => vm.exports.dailyCourt(today.number, today.custom)))
  }
  const card = kind => {
    const custom = e.customOf(kind)
    return custom ? [scroll, 'Custom of ' + customs[custom], houses[custom]] : plain[kind]
  }
  const court = {
    daily,
    history,
    commands: [],
    refresh: () => {},
    retry() {},
    // The run card or the gift sheet replaces the panel of the classic game.
    get panel() {
      return daily && get('outcome') === 1
    },
    get heading() {
      return daily ? 'AUDIENCE   ' + (get('act') + 1) + ' / 3' : 'RULER   ' + (get('reign') + 1)
    },
    start() {
      run.cancel()
      offer.close()
      wait = 0
      ended = false
      history.clear()
      if (daily) e.dailyCourt(today.number, today.custom)
      else e.reignOpen(run.seed & 0x3fffffff)
    },
    act(kind, i, value) {
      history.save()
      if (kind === 'finish') {
        if (daily) e.finish()
        else e.reignEnd()
        // The next hand is on the table. There is no way back from here.
        history.clear()
      } else if (kind === 'seal') {
        e.seal(i, value)
        history.clear()
      } else e.enact(i, kind === 'edict' ? value : 0)
      const out = get('outcome')
      if (out) history.clear()
      if (out === 1 && !daily) wait = 1.15
      if (out === 2 || out === -1) court.end(out)
    },
    undo: () => history.rewind(),
    end(out) {
      if (ended) return
      ended = true
      if (!daily) {
        run.finish(get('reign'), { wait: 1300, title: 'The reign is over' })
        return
      }
      run.finish(get('turns'), {
        wait: 1300,
        lost: out < 0,
        note: out < 0 ? 'Exiled by ruler ' + (get('act') + 1) + ' of 3.' : houses[today.custom],
      })
    },
    status() {
      const line = $('courtLine')
      const custom = houses[get('house')]
      line.firstChild.textContent = daily ? 'Custom of the day' : 'Long reign'
      line.lastChild.textContent =
        custom || (get('extra') ? 'Attacks +' + get('extra') : 'Each ruler leaves a gift.')
    },
    tick(dt) {
      if (wait <= 0 || (wait -= dt) > 0) return
      e.reignOffer()
      offer.show({
        label:
          'Ruler ' + (get('reign') + 1) + ' has fallen · Health ' + get('hp') + '/' + get('cap'),
        title: 'Take one gift',
        cards: [...a.gifts].map(card),
        pick(i) {
          e.reignTake(i)
          if (get('reign') === 5) passport.report('cards', 'feat', { id: 'fiverulers' })
          court.refresh()
        },
      })
    },
  }
  return court
}
