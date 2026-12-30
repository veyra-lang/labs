import { orchardScene } from './orchard-scene.mjs'
import { passport } from '../passport.mjs'
import { seedBook } from './atlas.mjs'
import {
  plantLabel,
  growTip,
  gateMarks,
  inFlight,
  stampPage,
  landing,
  symbols,
} from './atlas-book.mjs'
import { readOrchard, writeOrchard, pickedLeg, buildBed, orchardFormat } from './orchard-log.mjs'

const names = ['Peach Hollow', 'Glacier Yard', 'Amber Bluffs', 'Moonwell']
const prompt = [
  'Fill the gaps. Neighbours can differ by one block.',
  'Start high on the left. Trim tall plots to recover soil.',
  'Feed the high wheel on the right. Save soil for the far side.',
  'Join two high wheels for the crossing home.',
]
const seconds = t => (t / 120).toFixed(2) + ' s'
const slot = (key, best = false) => orchardFormat + '.' + key + (best ? '.best' : '.route')
const read = key => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
const save = (key, text) => {
  try {
    localStorage.setItem(key, text)
    return true
  } catch {
    return false
  }
}
const countBits = v => v.toString(2).split('1').length - 1
const button = (id, label, cls = '') =>
  '<button type="button" class="' + cls + '" data-garden="' + id + '">' + label + '</button>'
const bedButtons = Array.from(
  { length: 5 },
  (_, i) =>
    '<button type="button" class="plot" data-bed="' + i + '"><b></b><small></small></button>',
).join('')
const html = `
  <section class="orchardTop">
    <div><small id="gardenStage"></small><b id="gardenName"></b></div>
    <div class="orchardScore"><span id="gardenStock"></span><span id="gardenGold"></span>${button('pause', 'Menu')}</div>
  </section>
  <div id="gardenMessage" role="status"></div>
  <div class="orchardBoard">${bedButtons}</div>
  <section id="orchardBuild">
    <div class="orchardChart"><svg viewBox="0 0 310 64" role="img" aria-label="The altitude of your wind route" id="gardenGraph"></svg></div>
    <div class="orchardRow">${button('trim', 'Trim')}${button('undo', 'Undo')}${button('redo', 'Redo')}${button('hint', 'Hint')}${button('scout', 'Scout')}${button('fly', 'Fly', 'fruit')}</div>
  </section>
  <div id="orchardFlight" hidden>
    <div id="orchardGates" aria-hidden="true">${'<i></i>'.repeat(5)}</div>
    <div id="orchardDial"><div id="orchardDraft"></div><i id="orchardAim"></i><b id="orchardBud"></b><em id="orchardPin"></em>
      <input id="orchardSlide" type="range" min="-500" max="500" step="1" value="0" aria-label="Set bank position"></div>
    <div class="orchardRow"><button data-held="left" aria-label="Steer left">◀ <kbd>A</kbd></button>
      <button data-held="slow">Slow <kbd>Space</kbd></button><button data-held="fast">Boost <kbd>W</kbd><i id="orchardFuel"></i></button>
      <button data-held="right" aria-label="Steer right"><kbd>D</kbd> ▶</button></div>
  </div>
  <div class="orchardShade" hidden><section role="dialog" aria-modal="true" aria-labelledby="orchardTitle">
    <small id="orchardSub"></small><h2 id="orchardTitle"></h2>
    <p id="orchardNote"></p><div class="orchardOptions"></div>
  </section></div>`

export function cloudOrchard(app, view, key, onClose, campaign = false) {
  const { $, vm, e, a, get, keys } = app
  let legs = [],
    record = null,
    best = null,
    scouting = false,
    cursor = 2,
    trim = false,
    paused = false,
    watch = false
  let budget = 0,
    aim = null,
    pointer = null,
    dirty = true,
    signal = -1,
    sent = '',
    previous = -1,
    canSave = true
  const held = new Map()
  let ready = false
  const panel = document.createElement('div')
  panel.id = 'orchard'
  panel.innerHTML = html
  let chart = null,
    book = null
  if (campaign) {
    let storage
    try {
      storage = window.localStorage
    } catch {}
    book = seedBook(vm, storage)
    chart = book.load()
    panel.className = 'atlas'
    panel.querySelector('[data-garden=pause]').textContent = 'Atlas'
  }
  app.extra.appendChild(panel)
  const shade = panel.querySelector('.orchardShade'),
    beds = [...panel.querySelectorAll('[data-bed]')]
  const bar = $('orchardBuild'),
    pad = $('orchardFlight'),
    helm = $('orchardSlide')
  const message = $('gardenMessage')
  const set = (el, text) => {
    if (el.textContent !== text) el.textContent = text
  }
  const status = text => set(message, text)
  const current = () => get('groveId')
  function reset() {
    keys.clear()
    held.clear()
    pointer = aim = null
    helm.value = '0'
    budget = 0
    panel.querySelectorAll('.down').forEach(n => n.classList.remove('down'))
  }
  function modal(title, note, actions, subtitle = 'Cloud Orchard') {
    paused = true
    reset()
    $('orchardTitle').textContent = title
    $('orchardSub').textContent = subtitle
    $('orchardNote').textContent = note
    panel.querySelector('.orchardOptions').innerHTML = actions
    for (const el of panel.children) if (el !== shade) el.inert = true
    shade.hidden = false
    ;(shade.querySelector('.volumes [aria-pressed=true]') ?? shade.querySelector('button')).focus({
      preventScroll: true,
    })
  }
  function resume() {
    paused = false
    reset()
    for (const el of panel.children) el.inert = false
    shade.hidden = true
    app.c.focus({ preventScroll: true })
  }
  function checkpoint() {
    if (chart) {
      if (!watch && get('orchard') === 1) book.checkpoint()
      return
    }
    if (!watch) canSave = save(slot(key), writeOrchard(vm, key, legs))
  }
  function open() {
    const data = read(slot(key)),
      prior = read(slot(key, true))
    if (prior) {
      try {
        const take = readOrchard(vm, key, prior, true)
        best = {
          take,
          time: get('orchardTicks'),
          rings: get('orchardYield'),
          count: take.legs.length,
        }
      } catch {}
    }
    if (data) {
      try {
        record = readOrchard(vm, key, data)
        legs = record.legs.slice()
        return
      } catch {}
    }
    e.beginOrchard(key)
  }
  if (!campaign) open()
  const scene = orchardScene(app, view)
  const cameraPath = { draw: t => scene.draw(t, scouting) }
  function graph() {
    let line = '',
      dots = ''
    for (let j = 0; j <= 96; j++) {
      const x = 10 + (290 * j) / 96,
        y = 33 - (a['stream.y'][j] - a['stream.y'][0]) * 2.15
      line += (j ? 'L' : 'M') + x + ' ' + y
      if (j % 16 === 0 && j > 0 && j < 96) {
        const k = j / 16 - 1,
          hot = k === e.orchardRare(),
          c = hot ? '#ffcd58' : a['shoot.live'][k] ? '#83ffdc' : '#ffe6c1'
        dots +=
          '<g fill="' +
          c +
          '"><circle cx="' +
          x +
          '" cy="' +
          y +
          '" r="' +
          (hot ? 5 : 3.3) +
          '"/><text x="' +
          x +
          '" y="62">' +
          a['shoot.height'][k] +
          '</text></g>'
      }
    }
    $('gardenGraph').innerHTML =
      '<path d="' + line + '" stroke="#abf2e7" fill="none" stroke-width="2"/>' + dots
  }
  function board() {
    const g = current(),
      ready = !!e.orchardReady()
    const stock = get('groveSoil')
    const gold = get('rareReady')
    for (const [j, el] of beds.entries()) {
      const h = a['shoot.height'][j]
      el.hidden = scouting
      el.dataset.live = a['shoot.live'][j] + ''
      el.dataset.current = String(cursor === j)
      el.dataset.rare = String(e.orchardRare() === j)
      el.dataset.tip = String(signal === j)
      el.firstElementChild.textContent = trim ? '−' : '+'
      const rule = chart ? symbols[chart.row[j].rule] : ''
      el.lastElementChild.textContent = rule ? h + ' · ' + rule : h + '/3'
      el.setAttribute(
        'aria-label',
        (trim ? 'Trim' : 'Plant') +
          ' bed ' +
          (j + 1) +
          ', height ' +
          h +
          (chart ? plantLabel(chart, j) : ''),
      )
    }
    set($('gardenName'), chart ? chart.name : names[g])
    set(
      $('gardenStage'),
      chart
        ? 'Seed Atlas · ' + chart.id + ' / 50'
        : g === 3
          ? 'Secret crossing'
          : 'Garden ' + (g + 1) + ' / 3',
    )
    set($('gardenStock'), stock + ' soil')
    set(
      $('gardenGold'),
      chart
        ? gold
          ? 'Gold open'
          : 'Gold · bed ' + (chart.rare + 1)
        : countBits(get('rareMask')) + ' sunseeds',
    )
    panel.querySelector('[data-garden=undo]').disabled = !get('grovePlaced')
    panel.querySelector('[data-garden=redo]').disabled = get('grovePlaced') === get('groveHistory')
    panel.querySelector('[data-garden=trim]').setAttribute('aria-pressed', String(trim))
    panel.querySelector('[data-garden=fly]').disabled = !ready
    set(panel.querySelector('[data-garden=scout]'), scouting ? 'Garden' : 'Scout')
    panel.dataset.scout = String(scouting)
    if (chart) {
      panel.dataset.region = chart.region
      status(
        scouting
          ? 'Higher beds widen and slow the current. Gold opens at three.'
          : trim
            ? 'Trim a bed to get one block back. Tap Trim to plant again.'
            : growTip(vm, chart),
      )
    } else if (scouting)
      status('Each stack shapes a stretch of sky. Higher paths are wider and slower.')
    else if (ready)
      status(
        gold
          ? 'Gold flower open. Fly wide for a sunseed.'
          : 'Ready. Fly now or raise the gold bed to three.',
      )
    else status(trim ? 'Tap a bed to reclaim one block. Tap Trim to plant again.' : prompt[g])
    graph()
    dirty = true
  }
  function refresh(rebuild = true) {
    const state = get('orchard'),
      building = state === 1
    panel.dataset.state = String(state)
    panel.querySelector('.orchardBoard').hidden = !building
    bar.hidden = !building
    pad.hidden = state !== 2
    message.hidden = state > 2
    if (rebuild) scene.redraw()
    if (building) board()
    else if (state === 2) flightHud()
    else finish()
    previous = state
    sent = ''
  }
  function edit(j, down = trim) {
    if (scouting || paused || get('orchard') !== 1) return
    cursor = j
    signal = -1
    const ok = e.plantBlock(j, +!down)
    board()
    if (ok) {
      scene.redraw()
      checkpoint()
    } else
      status(
        down
          ? 'This bed is already empty.'
          : !get('groveSoil')
            ? 'No soil left. Trim a tall bed.'
            : 'This bed cannot grow taller. Use Trim or Undo.',
      )
  }
  function hint() {
    if (scouting) scouting = false
    const code = e.bloomHint(+!!e.orchardReady())
    if (code < 0) return status('The wind is ready. Fly through the flowers.')
    signal = cursor = code >> 1
    trim = !(code & 1)
    board()
    status((trim ? 'Trim' : 'Add one block to') + ' bed ' + (1 + cursor) + '.')
  }
  function launch() {
    if (!e.launchOrchard()) return
    reset()
    scouting = false
    ready = !watch
    previous = 2
    refresh(false)
    app.c.focus({ preventScroll: true })
  }
  function retry(again) {
    if (!e.returnOrchard()) return
    resume()
    scouting = trim = false
    signal = -1
    refresh()
    if (again) launch()
  }
  function next() {
    legs.push(pickedLeg(vm))
    if (!e.bringHome()) return
    resume()
    trim = scouting = false
    signal = -1
    cursor = 2
    if (get('orchard') === 5) {
      const time = get('orchardTicks'),
        rings = get('orchardYield'),
        count = legs.length
      if (
        !best ||
        count > best.count ||
        (count === best.count && (rings > best.rings || (rings === best.rings && time < best.time)))
      ) {
        const text = writeOrchard(vm, key, legs)
        best = { take: JSON.parse(text), time, rings, count }
        save(slot(key, true), text)
      }
    }
    checkpoint()
    refresh()
  }
  function flightHud() {
    const n = e.orchardMark(),
      g = current(),
      left = e.nextDistanceGarden()
    const aimAt = chart ? e.chartTarget(n) : a['blossom.offset'][n],
      special = !!get('rareReady') && e.orchardRare() === n && (!chart || e.chartTask(n) !== 4)
    const k = get('groveYield'),
      edge = get('slipTime') > 0.015
    set($('gardenName'), chart ? chart.name : names[(g + 1) % 4])
    set(
      $('gardenStage'),
      chart
        ? (watch ? 'Replay' : 'Atlas') + ' · ' + chart.id + ' / 50'
        : watch
          ? 'Replay'
          : 'Next island',
    )
    set($('gardenGold'), get('rareSeed') ? 'Sunseed!' : seconds(get('groveTicks')))
    set($('gardenStock'), k >= e.orchardQuota() ? k + ' flowers' : 'Need ' + (e.orchardQuota() - k))
    const word =
      chart && !edge
        ? inFlight(e, chart, n, ready, aimAt, left, special)
        : ready
          ? 'Drag the white line to a green ring to begin.'
          : edge
            ? 'Move to the centre!'
            : get('streamProgress') >= 80
              ? 'Landing…'
              : (special ? 'Gold outside · ' : '') +
                (aimAt < 0 ? 'Left' : 'Right') +
                ' · ' +
                Math.ceil(left) +
                ' m'
    if (sent !== word) {
      status(word)
      sent = word
    }
    panel.dataset.edge = String(edge)
    const pos = n => 50 + 10 * n + '%'
    $('orchardAim').style.left = pos(aimAt)
    $('orchardPin').style.left = pos(get('offsetNow'))
    $('orchardBud').hidden = !special
    if (special) $('orchardBud').style.left = pos(e.rareOffset())
    $('orchardDraft').style.width = e.airWidth() * 20 + '%'
    $('orchardFuel').style.width = get('springCharge') * 100 + '%'
    if (chart) {
      const job = e.chartTask(n)
      if (+panel.dataset.action !== job) panel.dataset.action = job
      gateMarks($('orchardGates'), e, chart, n, get('streamProgress'), a['blossom.hit'])
      return
    }
    for (let i = 0; i < 5; i++)
      $('orchardGates').children[i].className = a['blossom.hit'][i]
        ? 'caught'
        : get('streamProgress') >= (i + 1) * 16
          ? 'miss'
          : ''
  }
  function finish() {
    if (chart) {
      set($('gardenName'), chart.name)
      set($('gardenStage'), watch ? 'Replay' : 'Atlas · ' + chart.id + ' / 50')
      return landing(vm, book, chart, watch, button, modal)
    }
    const phase = get('orchard'),
      g = current()
    const choices = button('again', 'Try flight again', 'fruit') + button('back', 'Change garden')
    if (phase === 3)
      return modal(
        'Caught in the cloud',
        get('groveFailure') === 1
          ? 'Stay inside the pale edges. Use Slow to make a tighter turn.'
          : 'Collect ' +
              e.orchardQuota() +
              ' flowers. Drag the white helm to line up with the next green target.',
        choices,
      )
    if (phase === 4 || phase === 5) {
      set($('gardenStage'), phase === 5 ? 'Journey complete' : 'Landed')
      set(
        $('gardenStock'),
        phase === 5 ? get('orchardYield') + ' flowers' : get('groveYield') + ' / 5 flowers',
      )
      set($('gardenGold'), seconds(get(phase === 5 ? 'orchardTicks' : 'groveTicks')))
    }
    if (!watch) {
      passport.report('islands', 'won', { mode: 'garden' })
      if (get('rareSeed')) passport.report('islands', 'feat', { id: 'sunseed' })
    }
    if (phase === 4) {
      const more =
        g === 3
          ? 'Come home'
          : g === 2
            ? get('rareSeed') && get('rareMask') === 3
              ? 'Open Moonwell'
              : 'Finish'
            : 'Plant the next garden'
      modal(
        get('rareSeed') ? 'Sunseed found' : 'Across the clouds',
        get('groveYield') +
          ' / 5 flowers · ' +
          seconds(get('groveTicks')) +
          (get('rareSeed')
            ? ' · One seed from each of three gardens opens Moonwell.'
            : ' · Raise the gold bed to three, then catch the outer gold flower.'),
        button('next', more, 'fruit') +
          button('again', 'Try flight again') +
          button('back', 'Change garden'),
        names[g],
      )
    } else if (phase === 5) {
      const bestTime =
        best && !watch
          ? best.time === get('orchardTicks') && best.rings === get('orchardYield')
            ? ' · Personal best'
            : ' · Best ' + best.rings + ' in ' + seconds(best.time)
          : ''
      modal(
        e.orchardCrown()
          ? 'Crown in bloom'
          : e.orchardSecret()
            ? 'Moonwell restored'
            : 'The gardens bloom',
        get('orchardYield') +
          ' flowers · ' +
          countBits(get('rareMask')) +
          ' sunseeds · ' +
          seconds(get('orchardTicks')) +
          bestTime,
        button('fresh', 'Replant', 'fruit') +
          (best ? button('watch', 'Replay best') : '') +
          button('exit', 'Title'),
        watch ? 'Replay complete' : 'Cloud Orchard',
      )
    }
  }
  function more() {
    if (chart) return stampPage(book, chart, chart.region, button, modal, watch, get('orchard'))
    const items =
      button('resume', 'Continue', 'fruit') +
      (watch
        ? ''
        : get('orchard') === 1
          ? button('clear', 'Reset garden')
          : button('back', 'Change garden'))
    modal(
      'Cloud Orchard',
      'Plant five beds. Match the two wheels with steps of one block or less. High beds bend and widen the flight. Catch the outer gold flower on three crossings to unlock Moonwell.' +
        (canSave ? '' : ' Storage is unavailable. Progress lasts until you leave the orchard.'),
      items + button('exit', 'Title'),
      'Seed ' + key,
    )
  }
  function replayLeg() {
    const leg = best.take.legs[current()]
    buildBed(vm, leg.bed)
    launch()
  }
  function action(k) {
    if (k === 'exit') {
      if (!watch && get('orchard') !== 5) checkpoint()
      reset()
      scene.dispose()
      panel.remove()
      onClose()
      return
    }
    if (chart) {
      if (k === 'atlas' || /^tab[0-4]$/.test(k)) {
        return stampPage(
          book,
          chart,
          k === 'atlas' ? chart.region : Number(k.slice(3)),
          button,
          modal,
          watch,
          get('orchard'),
        )
      }
      if (k === 'replant' || k === 'repeat' || /^chart\d+$/.test(k)) {
        const id = k.startsWith('chart') ? Number(k.slice(5)) : chart.id
        if (id < 1 || id > book.open() || (k === 'repeat' && !book.wins[id - 1])) return
        chart = book.load(id, k === 'replant')
        watch = k === 'repeat'
        scouting = trim = false
        cursor = 2
        signal = -1
        resume()
        if (watch) buildBed(vm, book.wins[id - 1].leg.bed)
        refresh()
        if (watch) launch()
        return
      }
      if ((k === 'back' || k === 'again') && watch) {
        watch = false
        if (k === 'back') return action('chart' + chart.id)
      }
    }
    if (k === 'fresh' || k === 'watch') {
      resume()
      legs = []
      watch = k === 'watch'
      e.beginOrchard(key)
      trim = scouting = false
      cursor = 2
      signal = -1
      refresh()
      if (watch) replayLeg()
      else checkpoint()
      return
    }
    if (k === 'pause' && !paused) {
      more()
      return
    }
    if (k === 'resume') {
      resume()
      return
    }
    if (k === 'clear' && e.resetGarden()) {
      resume()
      trim = scouting = false
      signal = -1
      refresh()
      checkpoint()
      return
    }
    if (k === 'next' && get('orchard') === 4) {
      next()
      return
    }
    if (k === 'back' || k === 'again') {
      retry(k === 'again')
      return
    }
    if (paused) return
    if (k === 'fly') {
      launch()
      return
    }
    if (k === 'scout') {
      scouting = !scouting
      board()
      return
    }
    if (k === 'trim') {
      trim = !trim
      signal = -1
      scouting = false
      board()
      return
    }
    if (k === 'hint') {
      hint()
      return
    }
    if ((k === 'undo' || k === 'redo') && e.undoPlant(+(k === 'redo'))) {
      signal = -1
      scouting = false
      refresh()
      checkpoint()
    }
  }
  panel.onclick = ev => {
    const el = ev.target.closest('button')
    if (!el) return
    if (el.dataset.bed != null) edit(+el.dataset.bed, trim || ev.shiftKey)
    else if (el.dataset.garden) action(el.dataset.garden)
  }
  for (const b of panel.querySelectorAll('[data-held]')) {
    b.onpointerdown = ev => {
      if (paused || watch) return
      ev.preventDefault()
      b.setPointerCapture(ev.pointerId)
      held.set(ev.pointerId, b.dataset.held)
      b.classList.add('down')
      if (['left', 'right'].includes(b.dataset.held)) aim = null
    }
    b.onpointerup =
      b.onpointercancel =
      b.onlostpointercapture =
        ev => {
          held.delete(ev.pointerId)
          b.classList.remove('down')
        }
  }
  helm.step = '5'
  helm.oninput = () => {
    aim = +helm.value / 100
  }
  helm.onpointerup = () => helm.blur()
  function down(k1, k2, id) {
    return keys.has(k1) || keys.has(k2) || [...held.values()].includes(id)
  }
  function update(dt) {
    if (paused || view.renderer.lost || get('orchard') !== 2) return
    const direct =
      Number(down('KeyD', 'ArrowRight', 'right')) - Number(down('KeyA', 'ArrowLeft', 'left'))
    if (direct) aim = null
    const brake = down('Space', 'ArrowDown', 'slow'),
      boost = down('KeyW', 'ArrowUp', 'fast')
    if (ready && !direct && aim === null && !brake && !boost) return
    ready = false
    budget += Math.min(0.1, dt)
    while (budget >= 1 / 120 && get('orchard') === 2) {
      const input = watch
        ? (chart ? book.wins[chart.id - 1].leg : best.take.legs[current()]).words[get('groveTicks')]
        : e.orchardWord(aim === null ? direct : e.helm(aim), brake, boost)
      if (!e.flightWord(input)) throw Error('Expected a valid flight word')
      budget -= 1 / 120
    }
    if (get('orchard') !== previous) {
      if (!chart && watch && get('orchard') === 4) {
        e.bringHome()
        if (get('orchard') === 1) {
          scene.redraw()
          replayLeg()
          return
        }
      }
      refresh(false)
    } else flightHud()
  }
  function draw(t, dt) {
    if (view.renderer.lost) return
    view.display.begin(performance.now(), !paused && dt > 0 && !document.hidden)
    try {
      view.draw(t, 'voyage', 0, false, cameraPath)
    } finally {
      view.display.end()
    }
    if (dirty && get('orchard') === 1 && !scouting) {
      for (const [i, b] of beds.entries()) {
        const [x, y] = scene.project(i)
        b.style.left = x + 'px'
        b.style.top = y + 'px'
      }
      dirty = false
    }
  }
  function keyboard(k, ev) {
    if (k === 'Escape' || k === 'KeyP') {
      if (paused && get('orchard') < 3) resume()
      else if (!paused) more()
      return
    }
    if (paused || watch || get('orchard') !== 1) return
    if (/^Digit[1-5]$/.test(k)) edit(Number(k.slice(-1)) - 1)
    else if (k === 'ArrowLeft' || k === 'ArrowRight') {
      cursor = (cursor + (k === 'ArrowLeft' ? 4 : 1)) % 5
      board()
      beds[cursor].focus({ preventScroll: true })
    } else if (k === 'ArrowUp' || k === 'ArrowDown') edit(cursor, k === 'ArrowDown')
    else if (k === 'Space') edit(cursor)
    else if (k === 'KeyT') action('trim')
    else if (k === 'KeyZ') action('undo')
    else if (k === 'KeyX') action('redo')
    else if (k === 'KeyH') action('hint')
    else if (k === 'KeyV') action('scout')
    else if (k === 'KeyF') action('fly')
  }
  function steer(p) {
    aim = Math.max(-5, Math.min(5, (p.x / app.w - 0.5) * 12))
    helm.value = String(Math.round(100 * aim))
  }
  refresh()
  return {
    update,
    draw,
    key: keyboard,
    resize() {
      view.resize()
      dirty = true
    },
    press(p) {
      if (!watch && !paused && get('orchard') === 2) {
        pointer = p.id
        steer(p)
      }
    },
    move(p) {
      if (pointer === p.id) steer(p)
    },
    release(p) {
      if (pointer === p.id) pointer = null
    },
    pause(on) {
      if (on && !paused) more()
    },
  }
}
