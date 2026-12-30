// The long winter and the daily post. The Veyra program deals the road, the
// raiders and the relics, and it keeps the score.
import { runFrame, runMode } from '../run.mjs'
import { offerSheet } from '../offer.mjs'
import { passport } from '../passport.mjs'
import { tones } from '../tones.mjs'

export const dailyWaves = 10
export const winterMarks = [8, 13, 18]
// Every raider stopped is worth 10 and every letter at home 25 a wave.
export const perfect = raiders => raiders * 10 + dailyWaves * 8 * 25
export const dailyMarks = raiders =>
  [0.6, 0.8, 0.95].map(k => Math.floor((perfect(raiders) * k) / 50) * 50)

const relics = [
  ['Deep snow', 'Every raider walks slower'],
  ['Light bows', 'Archers shoot faster'],
  ['Cold wells', 'Ice towers shoot faster'],
  ['Dry powder', 'Mortars shoot faster'],
  ['Royal stamp', '14 more gold after every wave'],
  ['Good timber', '12 gold back for every tower you build'],
  ['Old satchel', 'One lost letter comes home'],
  ['Snare', 'Every fifth raider arrives half hurt'],
]
const art = [
  'M12 3v18M4 7.500l16 9M20 7.500l-16 9M9 4l3 2 3-2M9 20l3-2 3 2',
  'M5 19 19 5M19 5h-5M19 5v5M6 5c8 0 13 5 13 13',
  'M6 9h12l-1.500 11h-9ZM8 9c0-6 8-6 8 0M12 12v4',
  'M13 21a7 7 0 1 0-7-7 7 7 0 0 0 7 7M17 9l3-3M20 3v1M22 6h-1',
  'M5 21h14M7 17h10M9 17c1-3-1-5-1-8a4 4 0 0 1 8 0c0 3-2 5-1 8',
  'M4 8h13a3 3 0 0 1 0 6H4ZM4 8a3 3 0 0 0 0 6M8 17h11M9 5h9',
  'M4 9h16v11H4zM8 9V6a4 4 0 0 1 8 0v3M4 13l8 3 8-3',
  'M4 14a8 5 0 1 0 16 0 8 5 0 1 0-16 0M12 9V3M9 5l3-2 3 2',
]
const twists = [
  'Wolves come in a pack.',
  'Foxes run fast. Slow them with ice.',
  'Bears are tough. A mortar hits the whole group.',
  'A chief leads. It can carry four letters.',
  'Snow foxes stay hidden until they leave the cabin.',
  'Ice bears do not feel the cold.',
]

export function longWinter(app) {
  const mode = runMode()
  if (!mode) return null
  const { e, a, get } = app,
    daily = mode === 'daily'
  const run = runFrame(app, {
    mode,
    words: n => (daily ? n + ' points' : n + (n === 1 ? ' wave held' : ' waves held')),
    mark: n => (daily ? n + ' pt' : n + ' waves'),
    marks: winterMarks,
    retry: () => long.retry(),
  })
  const shop = offerSheet('winterShop')
  let held = 0,
    raiders = 0,
    over = false,
    wait = 0,
    due = false
  function offer() {
    const label =
      'Wave ' +
      get('wave') +
      ' held · ' +
      get('letters') +
      ' of 8 letters · ' +
      get('coins') +
      ' gold'
    shop.show({
      label,
      title: 'Pick a relic',
      cards: [...a.relicOffer].map(k => [
        art[k],
        relics[k][0] + (a.relic[k] && k !== 6 ? ' ' + 'I'.repeat(Math.min(3, a.relic[k] + 1)) : ''),
        relics[k][1],
      ]),
      pick(i) {
        if (!e.winterTake(i)) return false
        long.refresh()
      },
      extra: {
        text: 'Three others · 30 gold',
        disabled: get('coins') < 30,
        run() {
          if (e.winterReroll()) offer()
        },
      },
    })
  }
  const long = {
    daily,
    run,
    retry: () => {},
    refresh: () => {},
    get busy() {
      return shop.open || due || over
    },
    get climate() {
      return Math.floor(Math.max(0, get('wave') - (get('phase') === 0 ? 0 : 1)) / 3) % 5
    },
    get goal() {
      return daily ? '/' + dailyWaves : ''
    },
    preview() {
      return (
        'Wave ' +
        (get('wave') + 1) +
        ' · ' +
        get('winterCount') +
        ' raiders. ' +
        twists[get('winterTwist')]
      )
    },
    open() {
      run.cancel()
      shop.close()
      e.openWinter(run.seed)
      held = raiders = wait = 0
      due = over = false
    },
    start() {
      if (long.busy || !e.winterStart()) return false
      raiders += get('winterCount')
      tones.note(196, { type: 'sawtooth', dur: 0.5, gain: 0.07, wet: 0.9 })
      tones.note(294, { type: 'sawtooth', dur: 0.7, gain: 0.06, after: 0.16, wet: 0.9 })
      return true
    },
    // Watch for the end of a wave or of the mail.
    follow(dt) {
      if (over) return
      const phase = get('phase')
      if (phase === -1) {
        over = true
        const waves = get('wave') - 1
        run.finish(daily ? get('winterPoints') : waves, {
          note: 'The last letter left in wave ' + get('wave') + '. ' + facts(),
          wait: 1100,
        })
        return
      }
      if (phase === 0 && get('wave') > held) {
        held = get('wave')
        if (held >= 10) passport.report('frost', 'feat', { id: 'tenwaves' })
        if (daily && held === dailyWaves) {
          over = true
          run.marks = dailyMarks(raiders)
          run.finish(get('winterPoints'), {
            title: get('winterPoints') === perfect(raiders) ? 'Every letter home' : '',
            note: get('letters') + ' of 8 letters home. ' + facts(),
            wait: 900,
          })
          return
        }
        tones.play('level')
        e.winterOffer()
        due = true
        wait = 1.1
      }
      if (due) {
        wait -= dt
        if (wait <= 0) {
          due = false
          offer()
        }
      }
    },
  }
  const facts = () => get('caught') + ' raiders stopped · ' + get('winterBuilt') + ' towers built.'
  if (daily) {
    // The raiders of all ten waves are known before the first one starts.
    let total = 0
    e.openWinter(run.seed)
    for (let i = 0; i < dailyWaves; i++) total += e.winterMuster(i + 1)
    run.marks = dailyMarks(total)
  }
  return long
}
