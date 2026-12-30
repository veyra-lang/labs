// The night express in the classic view. The Veyra program owns the
// timetable, the offers and the score. This file shows them.
import { runFrame, runMode } from '../run.mjs'
import { tones } from '../tones.mjs'
import { passport } from '../passport.mjs'

const dt = 1 / 60
export const dailyHours = 4
export const expressMarks = [20, 50, 90]
// One mistake breaks a combo and costs about four parts in a hundred.
export const dailyMarks = best => [0.45, 0.75, 0.95].map(k => Math.round((best * k) / 50) * 50)

const twists = [
  ['Clear night', 'Set the points before each engine arrives.'],
  ['Fog', 'A sign is readable after the platform stop.'],
  ['Mail trains', 'Trains marked ✉ pay double.'],
  ['Fast trains', 'Trains marked » run ahead of the clock.'],
  ['Pairs', 'Every second train follows closely.'],
]
const perks = [
  ['Spare brake', 'One more brake every hour'],
  ['Repair', 'One mistake is forgiven'],
  ['Lantern', 'Read every sign in the fog'],
  ['Extra carriage', 'Three more riders on every train'],
  ['Steady hand', 'The first mistake of an hour keeps the combo'],
  ['Longer gaps', 'More time between trains'],
]
const art = [
  'M12 4a8 8 0 1 0 .01 0M8 12h8M4 6 2 8M20 6l2 2',
  'M14 6a4 4 0 0 1 5-3l-3 3 2 2 3-3a4 4 0 0 1-5 5L8 20l-4-4 8-8',
  'M9 3h6M8 6h8l1 12H7ZM12 9v6M9 21h6',
  'M3 7h18v9H3zM7 19a1 1 0 1 0 .01 0M17 19a1 1 0 1 0 .01 0M3 11h18',
  'M12 2 3 5.500V10q0 7 9 12 9-5 9-12V5.500ZM8 11l3 3 5-6',
  'M12 3a9 9 0 1 0 .01 0M12 7v5l4 2',
]

export function nightExpress(app) {
  const mode = runMode()
  if (!mode) return null
  const { e, a, get, extra } = app
  const daily = mode === 'daily'
  let best = 0
  const run = runFrame(app, {
    mode,
    unit: 'trains',
    words: n => (daily ? n + ' points' : n + (n === 1 ? ' train home' : ' trains home')),
    mark: n => (daily ? n + ' pt' : n + ' trains'),
    marks: expressMarks,
    retry: () => app.restartNight(),
  })
  if (daily) {
    best = e.nightRun(run.seed, dailyHours, 0.3)
    run.marks = dailyMarks(best)
  }
  const sign = document.createElement('div')
  sign.className = 'nightSign'
  sign.setAttribute('role', 'status')
  extra.append(sign)
  const shop = document.createElement('dialog')
  shop.id = 'nightBreak'
  shop.setAttribute('aria-labelledby', 'breakTitle')
  document.body.append(shop)
  shop.addEventListener('cancel', ev => ev.preventDefault())
  shop.addEventListener('keydown', ev => {
    ev.stopPropagation()
    if (/^Digit[123]$/.test(ev.code)) shop.querySelectorAll('.offer')[ev.code.at(-1) - 1]?.click()
  })
  let over = false,
    signTimer = 0
  const api = {
    night: false,
    express: true,
    daily,
    run,
    ticks: 0,
    inputs: [],
    get: name => e[name].value,
    get fog() {
      return get('nightTwist') === 1 && !a.nightPerk[2]
    },
    get twist() {
      return get('nightTwist')
    },
    mail: i => !!a['nightTrain.mail'][i],
    fast: i => !!a['nightTrain.fast'][i],
    command(bit) {
      const phase = get('phase')
      if (phase !== 0 && phase !== 1) return false
      if (bit === 1 || bit === 2) return !!e.flip(bit - 1)
      if (bit === 8) e.start()
      if (bit === 16) e.brake()
      return true
    },
    step() {
      if (get('phase') !== 1) return false
      e.nightTick(dt)
      api.ticks++
      return true
    },
    reset() {
      over = false
      run.cancel()
      if (shop.open) shop.close()
      e.openNight(run.seed)
      begin()
    },
    // Called once when an hour ends or the third mistake is made.
    end(refresh) {
      if (over) return
      const home = get('nightHome'),
        lost = get('phase') === -1
      if (lost || (daily && get('nightHour') === dailyHours)) {
        over = true
        run.finish(daily ? get('score') : home, {
          title: daily && !lost && !get('misses') ? 'A perfect night' : '',
          note:
            'Hour ' +
            get('nightHour') +
            ' · ' +
            home +
            ' trains home' +
            (lost ? ' · three wrong turns.' : '.'),
          wait: lost ? 900 : 1300,
        })
        return
      }
      over = true
      if (get('nightHour') >= 5) passport.report('rail', 'feat', { id: 'latehour' })
      const go = () => {
        over = false
        begin()
        refresh()
        e.start()
      }
      if (daily) setTimeout(go, 1500)
      else setTimeout(() => offer(go), 1100)
    },
  }
  function begin() {
    e.nextHour()
    api.ticks = 0
    const [title, text] = twists[get('nightTwist')]
    sign.innerHTML = '<small></small><b></b><span></span>'
    sign.children[0].textContent = 'Hour ' + get('nightHour') + (daily ? ' / ' + dailyHours : '')
    sign.children[1].textContent = title
    sign.children[2].textContent = text
    sign.classList.remove('gone')
    clearTimeout(signTimer)
    signTimer = setTimeout(() => sign.classList.add('gone'), 3600)
  }
  function offer(go) {
    e.nightBreak()
    shop.innerHTML =
      '<small></small><h2 id="breakTitle">Pick one for the next hour</h2><div class="offers"></div>'
    shop.firstChild.textContent =
      'Hour ' + get('nightHour') + ' done · ' + get('nightHome') + ' trains home'
    const row = shop.lastChild
    for (let i = 0; i < 3; i++) {
      const k = a.nightChoice[i]
      const b = document.createElement('button')
      b.className = 'offer'
      b.innerHTML =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
        art[k] +
        '"/></svg><b></b><span></span>'
      b.children[1].textContent = perks[k][0]
      b.children[2].textContent = perks[k][1]
      b.onclick = () => {
        if (!e.nightTake(i)) return
        tones.play('coin')
        shop.close()
        go()
      }
      row.append(b)
    }
    tones.play('win')
    shop.showModal()
    row.firstChild.focus({ preventScroll: true })
  }
  return api
}
