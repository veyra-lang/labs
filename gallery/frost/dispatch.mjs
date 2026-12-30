import { instantiate } from '../../src/index.mjs'
import { campaignBook } from '../campaign-map.mjs'
const chapters = ['Fir Valley', 'Icewater', 'Copper Ridge', 'The blue hour', 'Northern lights']
const titles = [
  'The first post',
  'Double duty',
  'A veteran returns',
  'Snowball lesson',
  'The powder mill',
  'Hands at the gate',
  'Blue scarves',
  'Crossfire',
  'First ice',
  'Eight winter cards',
  'A moving front',
  'The broken fence',
  'The glass ford',
  'Two red scarves',
  'Storm at dusk',
  'Pawprints',
  'The quick way',
  'A lost parcel',
  'Birch wood',
  'The crossing guard',
  'The last baker',
  'Mountain pass',
  'A lantern changes hands',
  'Bread for the ridge',
  'The silent yard',
  'Buried road',
  'On the river',
  'Train of sledges',
  'Night bells',
  'The long climb',
  'Late patrol',
  'Signal fires',
  'Moss at the window',
  'The second line',
  'Friends at court',
  'Watch the ford',
  'The last match',
  'Distant runners',
  'Twin farms',
  'The fallen tree',
  'Snow lanterns',
  'Snowshoe express',
  'A call from the east',
  'Bears at the bend',
  'Three wishes',
  'The cold mile',
  'A ribbon of green',
  'The night rescue',
  'A letter for home',
  'The polar star',
]
const crew = ['', 'Archer', 'Ice', 'Mortar']
const enemy = ['Wolves', 'Runners', 'Guards', 'Bears', 'White foxes', 'Ambush']
const tag = k => String.fromCharCode(65 + k)
const sec = t => Math.ceil(t / 60) + 's'
const valid = p => Number.isInteger(p) && p >= 0 && p < 10

// Checkpoints contain commands. Loading a later watch replays the earlier
// watches and accounts for all eight letters before it accepts the draft.
export function restoreRoad(vm, id, completed, draft = []) {
  const e = vm.exports
  if (!e.dispatchOpen(id)) return false
  function deploy(row, partial) {
    if (!Array.isArray(row) || row.length !== e.postCount.value) return false
    const used = new Set()
    for (const [j, p] of row.entries()) {
      if (p === -1 && partial) continue
      if (!valid(p) || used.has(p) || !e.dispatchChoose(j) || !e.dispatchPlace(p)) return false
      used.add(p)
    }
    return true
  }
  if (!Array.isArray(completed) || completed.length >= e.nights.value) return false
  for (const entry of completed) {
    if (
      !Array.isArray(entry) ||
      entry.length !== 2 ||
      !deploy(entry[0], false) ||
      !e.dispatchStart()
    )
      return false
    e.dispatchAdvance(7200)
    const slide = entry[1]
    if (!Array.isArray(slide)) return false
    if (e.handover.value) {
      if (
        slide.length !== 2 ||
        !valid(slide[0]) ||
        !valid(slide[1]) ||
        !e.dispatchChoose(slide[0]) ||
        !e.dispatchPlace(slide[1])
      )
        return false
      e.dispatchAdvance(7200)
    } else if (slide.length !== 0) return false
    if (e.phase.value === 3) for (let k = 0; k < 8; k++) e.dispatchRecover(k)
    if (e.phase.value !== 2 || !e.dispatchNext()) return false
  }
  return Array.isArray(draft) && (draft.length === 0 || deploy(draft, true))
}

export function northernDispatch(app, art) {
  const { e, a, $, get, bar, extra } = app
  document.body.classList.add('north')
  extra.innerHTML = `<div id="dispatchHead">
   <button id="winterMap" aria-label="Choose a mail route"><small></small><b></b></button>
   <div id="mailLoad"></div>
   <button id="raidGuide" aria-label="Patrol forecast and rules">Forecast</button>
 </div>
 <div id="reportStrip" role="status"></div>
 <div id="dispatchEnd" hidden role="status"><span></span><b></b><small></small></div>`
  bar.innerHTML = `<div id="crewCards"></div>
 <div id="dispatchControls"><button id="scout">Hint</button><button id="dispatchSpeed" title="Change speed">1×</button><button id="sendPatrol"></button></div>`
  const guide = document.createElement('dialog')
  guide.id = 'weatherChart'
  guide.innerHTML = `<header><h2>Forecast</h2><button id="leaveForecast">Done</button></header>
 <p id="battlePlan"></p><ol id="raidWaves"></ol><p id="freezePlan"></p>
 <p>Keep all eight letters safe. Pick a crew, then a plot. Choose again to move it. During the raid, collect gold mail bags by tapping them or using Recover. You can wait for the road to clear.</p>
 <ul><li>Archer fires quickly. Cover a long bend.</li><li>Ice slows runners. Combine with another crew.</li><li>Mortar hits a cluster. Look for tight groups.</li><li>White foxes only appear near the cabin and cannot be hit until they steal a letter. Ambushes start at the second red arrow. A bear carries up to four letters.</li></ul>
 <p>Between watches your crew changes. A watch reloads at its deployment, with earlier watches restored. Use 1–3 to pick a crew, A–J for a plot and Space to start or pause.</p>`
  guide.addEventListener('keydown', ev => ev.stopPropagation())
  document.body.append(guide)
  const book = campaignBook(app, {
    chapters,
    titles,
    noun: 'Route',
    stamps: 'routes safe',
    open,
    medal: 'All eight letters safe',
  })
  const buttons = [],
    posts = [],
    bags = [],
    speeds = [1, 2, 4, 8, 0.5]
  let speed = 0,
    carry = 0,
    stopped = false,
    parcel = [],
    previous = [],
    ride = [],
    sealed = false,
    task = 0,
    advice = '',
    lit = -1,
    signature = ''
  const phase = () => get('phase')
  const shift = () => !!get('handover')
  const equipped = () => !!e.dispatchEquipped()
  const locations = () => Array.from(a['dispatchCrew.pad'].slice(0, get('postCount')))
  const night = () => get('watch') + ' / ' + get('nights')
  const crewTitle = j => crew[a['dispatchCrew.kind'][j]]
  function leaveHint() {
    task++
    advice = ''
    lit = -1
  }
  function open(id, save) {
    previous = []
    if (save && restoreRoad(app.vm, id, save.past, save.now)) previous = save.past
    else e.dispatchOpen(id)
    document.body.dataset.snow = String(1 + Math.floor((id - 1) / 10))
    $('winterMap').firstElementChild.textContent = book.label + ' ▾'
    $('winterMap').lastElementChild.textContent = book.title
    prepare()
  }
  function prepare() {
    carry = 0
    stopped = false
    sealed = false
    parcel = []
    ride = []
    signature = ''
    leaveHint()
    art.redraw()
    sync()
  }
  function store() {
    book.save({ past: previous, now: locations() })
  }
  function select(j) {
    if (e.dispatchChoose(j)) {
      leaveHint()
      sync()
    }
  }
  function place(p) {
    const transfer = shift(),
      card = get('crewChoice')
    if (!e.dispatchPlace(p)) {
      if (transfer || phase() === 0) {
        advice = 'A snowdrift blocks this plot. Pick a + instead.'
        sync()
      }
      return
    }
    leaveHint()
    if (transfer) {
      ride = [card, p]
      carry = 0
    } else store()
    sync()
  }
  function recover(k) {
    if (e.dispatchRecover(k)) sync()
  }
  function toNext() {
    if (get('watch') === get('nights')) {
      book.next()
      return
    }
    if (!e.dispatchNext()) return
    previous.push([parcel, ride])
    prepare()
    store()
  }
  function play() {
    if (phase() < 0) {
      retry()
      return
    }
    if (phase() === 2) {
      toNext()
      return
    }
    if (phase() === 3) {
      for (let i = 0; i < 8; i++) e.dispatchRecover(i)
      sync()
      return
    }
    if (phase() === 1 && !shift()) {
      stopped = !stopped
      sync()
      return
    }
    if (phase() === 0 && e.dispatchStart()) {
      parcel = locations()
      leaveHint()
      sync()
    }
  }
  function retry() {
    if (phase() === 0) {
      e.dispatchReset()
      prepare()
      store()
      return
    }
    const saved = parcel.slice()
    if (!restoreRoad(app.vm, book.current, previous, saved)) {
      previous = []
      e.dispatchOpen(book.current)
    }
    prepare()
    store()
  }
  for (let j = 0; j < 3; j++) {
    const button = document.createElement('button')
    button.id = 'crew-' + j
    button.innerHTML = '<i></i><b></b><small></small>'
    button.onclick = () => select(j)
    $('crewCards').append(button)
    buttons.push(button)
  }
  function zone(prefix, i, onclick) {
    const node = document.createElement('button')
    node.id = prefix + i
    node.className = 'mailZone'
    node.onclick = () => onclick(i)
    extra.append(node)
    return node
  }
  for (let k = 0; k < 10; k++) {
    const p = zone('post-', k, place)
    p.innerHTML = '<span>' + tag(k) + '</span>'
    posts.push(p)
  }
  for (let k = 0; k < 8; k++) bags.push(zone('bag-', k, recover))
  function position() {
    posts.forEach((p, k) => art.place(p, 'post', k, 1.3))
    bags.forEach((b, k) => {
      if (!b.hidden) art.place(b, 'bag', k, 1.45)
    })
  }
  function forecast() {
    $('battlePlan').textContent =
      book.chapter +
      ' · Watch ' +
      night() +
      ' · ' +
      get('convoy') +
      ' raiders. Keep all eight letters.'
    $('raidWaves').replaceChildren()
    for (let i = 0; i < get('convoy');) {
      const first = i,
        role = a['dispatchRun.role'][i]
      while (i < get('convoy') && a['dispatchRun.role'][i] === role) i++
      const node = document.createElement('li')
      node.textContent =
        (a['dispatchRun.at'][first] / 60).toFixed(1) + 's · ' + enemy[role] + ' × ' + (i - first)
      $('raidWaves').append(node)
    }
    $('freezePlan').textContent =
      (get('winter')
        ? 'Ice opens at ' + sec(get('squall')) + '. Carriers can take the blue shortcut. '
        : 'Thieves return by road. ') +
      (get('stormTime')
        ? 'The storm shifts at ' +
          sec(get('stormTime')) +
          '. Only one crew can move to a new plot. The clock stops while you choose.'
        : '')
    guide.showModal()
  }
  // Run a few legal deployments at a time in a separate instance. The
  // active watch never changes while the player considers the advice.
  function scout() {
    if (phase() !== 0 && !shift()) return
    leaveHint()
    const job = task,
      trial = instantiate(app.vm.module)
    if (!restoreRoad(trial, book.current, previous)) return
    const fixed = shift(),
      site = locations()
    const limit = trial.exports.dispatchTrials(+fixed)
    let rank = 0
    function slice() {
      if (job !== task) return
      const end = performance.now() + 4
      while (rank < limit && performance.now() < end) {
        const ok = trial.exports.dispatchTry(
          rank++,
          fixed ? site[0] : -1,
          site[1] ?? -1,
          site[2] ?? -1,
        )
        if (!ok) continue
        const j = fixed
          ? trial.exports.scoutCrew.value
          : site.findIndex((k, i) => trial.arrays.scoutPad[i] !== k)
        if (j < 0) advice = 'This line can hold. Start the watch.'
        else {
          e.dispatchChoose(j)
          lit = fixed ? trial.exports.scoutTo.value : trial.arrays.scoutPad[j]
          advice =
            (fixed ? 'Sled ' : 'Send ') +
            crewTitle(j) +
            ' ' +
            (j + 1) +
            ' to plot ' +
            tag(lit) +
            '.'
        }
        sync()
        return
      }
      if (rank >= limit) {
        advice = 'No landing can save this line. Reset to redeploy.'
        sync()
        return
      }
      advice = 'Scouting the road…'
      sync()
      requestAnimationFrame(slice)
    }
    slice()
  }
  function report() {
    if (advice) return advice
    if (shift()) return 'Storm! Pick one crew, then a + to move it by sled.'
    if (phase() === 0) {
      if (equipped()) return 'Crew ready. Guard every letter on the return trip.'
      if (book.current === 1) return 'Tap a + near two bends to post the archer.'
      return (
        'Place ' +
        crewTitle(get('crewChoice')) +
        ' ' +
        (get('crewChoice') + 1) +
        ' on a +. Save all eight letters.'
      )
    }
    if (phase() === 3) return 'Collect the yellow mail bags to finish the watch.'
    if (phase() === 2)
      return 'Eight letters safe. ' + (book.practice ? 'Practice route.' : 'Road clear.')
    if (phase() < 0) return 'A carrier escaped. Cover the return route.'
    if (stopped) return 'Clock paused. Study the route or resume.'
    const warning =
      get('stormTime') && !get('dusk')
        ? ' · Storm in ' + sec(get('stormTime') - get('elapsed'))
        : ''
    const ice = get('winter')
      ? e.weather() === 0
        ? ' · Ice gone'
        : e.weather() < 0
          ? ' · Ice ' + -e.weather() + 's'
          : ' · Ice in ' + e.weather() + 's'
      : ''
    return 'Stopped ' + get('caught') + ' / ' + get('convoy') + ice + warning
  }
  function sync() {
    const p = phase(),
      win = p === 2,
      last = get('watch') === get('nights'),
      armed = p === 0 || shift()
    if (win && last && !sealed) {
      sealed = true
      const safe = get('letters')
      book.finish(safe === 8 ? 3 : safe >= 6 ? 2 : 1)
    }
    $('mailLoad').innerHTML = `<b>${get('letters')} / 8 safe</b><small>Watch ${night()}</small>`
    $('raidGuide').textContent = get('stormTime')
      ? 'Storm ' + sec(get('stormTime'))
      : get('winter')
        ? 'Ice ' + sec(get('squall'))
        : 'Forecast'
    $('reportStrip').textContent = report()
    $('reportStrip').classList.toggle('storm', shift())
    $('dispatchSpeed').textContent = speeds[speed] + '×'
    $('scout').disabled = !armed
    $('sendPatrol').disabled = shift() || (p === 0 && !equipped())
    $('sendPatrol').textContent =
      p < 0
        ? 'Redeploy'
        : win
          ? last
            ? book.current === 50
              ? 'Map'
              : 'Next route'
            : 'Next watch'
          : p === 3
            ? 'Recover ' + get('loose')
            : shift()
              ? 'Land sled'
              : p === 1
                ? stopped
                  ? 'Resume'
                  : 'Pause'
                : 'Start watch'
    $('dispatchEnd').hidden = p !== 2 && p >= 0
    if (!$('dispatchEnd').hidden) {
      const [tagline, headline, sub] = $('dispatchEnd').children
      tagline.textContent = 'WATCH ' + night()
      headline.textContent = win ? (last ? 'Route safe' : 'Watch clear') : 'Mail lost'
      sub.textContent = win
        ? get('delivered') +
          get('letters') +
          ' letters delivered' +
          (book.practice ? ' · Practice' : '')
        : 'Try a different formation.'
    }
    for (const [i, b] of buttons.entries()) {
      b.hidden = i >= get('postCount')
      if (b.hidden) continue
      const kind = a['dispatchCrew.kind'][i],
        k = a['dispatchCrew.pad'][i]
      b.dataset.kind = String(kind)
      b.children[0].textContent = '★'.repeat(a['dispatchCrew.stars'][i])
      b.children[1].textContent = crew[kind] + ' ' + (i + 1)
      b.children[2].textContent =
        k < 0
          ? 'Place'
          : get('dusk') && !shift() && a['post.x'][k] < 8
            ? 'Snowed in'
            : 'Plot ' + tag(k)
      b.setAttribute('aria-pressed', String(i === get('crewChoice')))
      b.disabled = !armed
    }
    for (const [k, node] of posts.entries()) {
      const usable = !!e.dispatchAllowed(k)
      node.disabled = !armed || !usable
      node.setAttribute('aria-label', 'Plot ' + tag(k) + (usable ? '' : ' · under snow'))
      node.classList.toggle('hint', k === lit)
      node.children[0].hidden = !armed || !usable
    }
    for (const [k, node] of bags.entries()) {
      node.hidden = !a['bag.count'][k] || p < 0
      node.disabled = shift()
      node.setAttribute('aria-label', 'Recover bag ' + (k + 1))
    }
    position()
  }
  function update(dt) {
    if (guide.open || book.shown || stopped || phase() !== 1 || shift()) return
    carry += dt * 60 * speeds[speed]
    const ticks = Math.floor(carry)
    if (ticks > 0) {
      carry -= ticks
      e.dispatchAdvance(ticks)
      const changed = [
        phase(),
        shift(),
        get('caught'),
        get('loose'),
        get('stolen'),
        get('letters'),
        e.weather(),
        Math.floor(get('elapsed') / 60),
      ].join('/')
      if (signature !== changed) {
        signature = changed
        sync()
      }
    }
  }
  $('winterMap').onclick = () => book.map()
  $('scout').onclick = scout
  $('raidGuide').onclick = forecast
  $('leaveForecast').onclick = () => guide.close()
  $('dispatchSpeed').onclick = () => {
    speed = (speed + 1) % speeds.length
    sync()
  }
  $('sendPatrol').onclick = play
  book.start()
  return {
    update,
    position,
    draw(t) {
      art.draw(t)
    },
    resize() {
      art.redraw()
    },
    reset: retry,
    key(code, ev) {
      if (book.shown || guide.open) return
      if (code === 'Space' && ev.target.closest('button')) {
        ev.target.click()
        return
      }
      if (code === 'Space') play()
      if (code === 'Digit1' || code === 'Digit2' || code === 'Digit3') select(+code.at(-1) - 1)
      if (/^Key[A-J]$/.test(code)) place(code.charCodeAt(3) - 65)
      if (code === 'KeyM') book.map()
    },
    pause(on) {
      extra.inert = bar.inert = on
    },
  }
}
