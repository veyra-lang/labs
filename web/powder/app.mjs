import { mountStationArt, stampRow } from './postal-art.mjs'
import { almanac, tasks, snowLog, planDescent, ranges } from './almanac.mjs'
import { mountSignals, actionIcons, dispatchNotes, journeySave } from './journey.mjs'
import { journeyTotal, missedSign, mountWardrobe, ownsSuit } from './journey.mjs'
import { riderSuits, snowIcon } from './journey.mjs'
import { snowAudio } from './snow-audio.mjs'
import { postcard } from './postcard.mjs'
import { runtime } from './runtime.mjs'
import { renderer } from './view.mjs'
import { archive, restore, recordLimit } from './record.mjs'
import { mountNight } from './night.mjs'
import { labels } from './labels.mjs'
const bundle = __GAME__
const binary = Uint8Array.from(atob(bundle.program), c => c.charCodeAt(0))
const $ = id => document.getElementById(id)
const text = (id, value) => {
  const el = $(id)
  if (el.textContent !== String(value)) el.textContent = value
}
const hide = (id, value) => {
  $(id).hidden = !!value
}
const on = (id, fn) => $(id).addEventListener('click', fn)
const hill = $('hill')
const routes = ['swift', 'star', 'ridge', 'fox']
const [LOOK, RIDING, PAUSED, FINISHED, WATCH, COUNTDOWN] = [0, 1, 2, 3, 4, 5]
const [RACE, GUIDE, TRAIN] = [0, 1, 2]
const t = id => labels[id]
const number = (n, d = 0) => n.toFixed(d)
const metres = n => number(n) + ' ' + t('unit-m')
const time = n => number(n / 60, 1) + ' ' + t('unit-s')
let view, game, e, s, data
let survey = false,
  above = false,
  dirty = true,
  lost = false,
  loaded = false
let lastTime = 0,
  lastPaint = 0,
  lastPhase = -1,
  artwork = '',
  lastTape = null,
  noticeTimer
let sourceID = 0
const notebook = snowLog()
let choosing = false
let classics = false
let flyover = false
let steady = false
let guideTurns = true
let lastClassic = 0
let soundStarted = false
let award = -1
let wardrobe, soundVm
const journey = journeySave(notebook)
const audio = snowAudio()
const best = journey.records
const swatches = matchMedia(
  '(max-aspect-ratio: 4/5), (max-width: 520px) and (orientation: portrait)',
)

function paintSound() {
  const button = $('sound-setting')
  button.textContent = journey.sound ? 'Sound on' : 'Sound off'
  button.setAttribute('aria-pressed', String(journey.sound))
  $('navigation-setting').setAttribute('aria-pressed', String(guideTurns))
  $('motion-setting').setAttribute('aria-pressed', String(steady || reduced.matches))
  $('motion-setting').disabled = reduced.matches
  $('motion-setting').textContent = steady || reduced.matches ? 'Still camera' : 'Moving camera'
  $('navigation-setting').textContent = guideTurns ? 'Turn guide on' : 'Turn guide off'
  document.body.dataset.guide = String(guideTurns)
  document.body.dataset.motion = String(!steady && !reduced.matches)
  const b = $('sound')
  b.innerHTML = snowIcon(journey.sound ? 'sound' : 'mute')
  b.setAttribute('aria-pressed', String(journey.sound))
  b.title = journey.sound ? 'Mute sound' : 'Enable sound'
}
function playSound() {
  audio.enable(journey.sound)
  soundStarted = true
}
function toggleSound() {
  journey.switchSound()
  // Changing a preference at the lodge must not spin up the wind loops.
  if (active()) playSound()
  else {
    soundStarted = false
    audio.enable(false)
  }
  paintSound()
  if (!journey.saved) message('Sound setting kept for this session.')
  if (active()) focus()
}
function tryOn(index) {
  e.dress(index)
  dirty = true
}
function changeClothes() {
  if (s.phase !== LOOK || survey || choosing || flyover) return
  choosing = true
  hide('closet', false)
  wardrobe.open()
}
function leaveCloset(index, wear) {
  choosing = false
  tryOn(index)
  hide('closet', true)
  hide('home-top', false)
  $('locker').focus({ preventScroll: true })
  if (wear && !journey.saved) message('Outfit kept for this session.')
}
function setHome(classic) {
  classics = classic
  document.body.dataset.classic = String(classic)
  hide('trail-pass', classic)
  hide('classic-panel', !classic)
}
function homeCard() {
  setHome(classics)
  const id = notebook.newest(),
    route = almanac[id - 1],
    stats = journeyTotal(notebook)
  text('trail-name', route.name)
  text('trail-counter', String(id).padStart(2, '0') + ' / 50')
  $('trail-name').dataset.long = String(route.name.length > 15)
  $('campaign').title = 'Signal Trail map · ' + stats.done + ' of 50 delivered'
  $('continue-trail').setAttribute('aria-label', 'Ride ' + route.name)
  $('continue-trail').title =
    'Ride ' + route.name + ' · ' + ranges[route.range] + ' · ' + route.stops.length + ' gates'
  hide('closet', !choosing)
  $('locker').title = 'Sola · ' + riderSuits[journey.suit][0]
}
function checkedDelivery() {
  const before = journeyTotal(notebook)
  if (notebook.visit(game)) {
    const after = journeyTotal(notebook)
    award = riderSuits.findIndex((s, i) => !ownsSuit(i, before) && ownsSuit(i, after))
  }
}
function awardLabel() {
  const name = riderSuits[award][0]
  const equipped = journey.suit === award
  $('claim-suit').disabled = equipped
  text('claim-suit', equipped ? name + ' equipped' : 'Wear ' + name)
}
function offer(outcome, rank, won, kind) {
  const eligible = won && !loaded && rank > 0
  hide('claim-suit', !eligible || award < 0)
  if (eligible && award >= 0) awardLabel()
  const praise =
    award >= 0
      ? 'New outfit'
      : rank === 1
        ? 'Try a clean run for a second star.'
        : rank === 2
          ? 'Centre 75% of the gates for a third star.'
          : s.expedition === 50
            ? 'Sola’s final letter arrived.'
            : 'All three stars.'
  text(
    'outcome-text',
    outcome === 5
      ? missedSign[kind]
      : outcome === 2
        ? 'Tuck in the sun, then release before a turn.'
        : eligible
          ? praise
          : '',
  )
  hide('outcome-note', !$('outcome-text').textContent)
}
function changeIcon(node, id) {
  if (node.dataset.activeIcon === id) return
  node.dataset.activeIcon = id
  node.innerHTML = snowIcon(id)
}
function direct(sign, urgent) {
  const track = $('sign-window')
  const target = sign > 0 && s.next < s.arches
  if (track.hidden === target) track.hidden = !target
  if (target) {
    const gap = data['gate.z'][s.next] - s.z
    const fraction = Math.max(0, Math.min(1, 1 - gap / 28))
    track.firstElementChild.style.transform = 'scaleX(' + fraction.toFixed(3) + ')'
  }
  $('stats').dataset.operation = String(sign)
  $('stats').dataset.straight = String(!s.advice && !s.approach && !s.danger)
  const direction =
    s.next >= s.arches ? 'flag' : s.advice < 0 ? 'left' : s.advice > 0 ? 'right' : 'north'
  changeIcon($('bearing'), direction)
  const icon = s.expedition
    ? actionIcons[sign]
    : s.danger === 1
      ? 'jump'
      : s.traction === 2
        ? 'ice'
        : ''
  if (icon) changeIcon($('manoeuvre'), icon)
  $('manoeuvre').hidden = !icon
  const cue =
    urgent && ![1, 8, 9].includes(sign)
      ? sign === 4 || sign === 10
        ? 'jump'
        : sign === 5 || sign === 11
          ? 'brake'
          : sign === 2
            ? 'tuck'
            : sign === 6
              ? 'left'
              : sign === 7
                ? 'right'
                : 'release'
      : ''
  if ($('stage').dataset.signal !== cue) $('stage').dataset.signal = cue
}
function openSettings() {
  mountStationArt()
  on('flight', () => {
    e.inspectHill(0)
    flyover = true
    dirty = true
  })
  on('exit-flight', () => {
    flyover = false
    dirty = true
  })
  on('ride-flight', () => {
    flyover = false
    if (classics) start(RACE)
    else descend(notebook.newest())
  })
  on('save-photo', () => dialog(false, true))
  on('sound-setting', toggleSound)
  on('navigation-setting', () => {
    guideTurns = !guideTurns
    paintSound()
  })
  on('motion-setting', () => {
    steady = !steady
    paintSound()
    dirty = true
  })
  on('help-source', () => {
    $('dialog').close()
    $('source').click()
  })
  document
    .querySelectorAll('[data-icon]')
    .forEach(icon => (icon.innerHTML = snowIcon(icon.dataset.icon)))
  wardrobe = mountWardrobe(notebook, journey, tryOn, leaveCloset)
  paintSound()
  on('sound', toggleSound)
  on('locker', changeClothes)
  on('claim-suit', () => {
    if (award >= 0 && journey.wear(award)) {
      awardLabel()
      tryOn(award)
      if (!journey.saved) message('Outfit kept for this session.')
    }
  })
  on('continue-trail', () => descend(notebook.newest()))
  on('classic', () => {
    landing(lastClassic, true)
    $('routes').children[s.course].focus({ preventScroll: true })
  })
  on('campaign-home', () => {
    landing(0, false)
    $('continue-trail').focus({ preventScroll: true })
  })
  const wake = () => {
    if (active() && !soundStarted) playSound()
  }
  document.addEventListener('keydown', wake, { capture: true })
  document.addEventListener('pointerdown', wake, { capture: true })
  window.addEventListener('pagehide', event => {
    if (event.persisted) audio.pause()
    else audio.destroy()
  })
}
let signals, night
const held = new Set(),
  pads = new Map()
let drag
const bindings = {
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  KeyS: 'slow',
  ArrowDown: 'slow',
  KeyW: 'fast',
  ArrowUp: 'fast',
  Space: 'jump',
}
const active = () => s.phase === RIDING || s.phase === COUNTDOWN || s.phase === WATCH
const driving = () => s.mode !== GUIDE && (s.phase === RIDING || s.phase === COUNTDOWN)
function save(name, bytes, mime = 'text/plain') {
  const a = document.createElement('a')
  a.download = name
  a.href = URL.createObjectURL(new Blob([bytes], { type: mime }))
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
function message(label) {
  clearTimeout(noticeTimer)
  text('toast', label)
  hide('toast', false)
  noticeTimer = setTimeout(() => hide('toast', true), 3400)
}
function focus() {
  hill.focus({ preventScroll: true })
}
function flush() {
  held.clear()
  pads.clear()
  drag = undefined
  for (const button of document.querySelectorAll('[data-key]')) button.classList.remove('held')
}
function resetUI() {
  hide('toast', true)
  dirty = true
  artwork = ''
  lastPhase = -1
  lastTime = 0
  flush()
}
function mount(next) {
  game = next
  e = game.api
  s = game.state
  data = game.data
  soundVm = { e, s, a: data }
  award = -1
  tryOn(journey.suit)
}
function linePath(svg, points, cls) {
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  p.setAttribute('d', 'M' + points.join('L'))
  if (cls) p.setAttribute('class', cls)
  svg.append(p)
}
function glyphs() {
  for (let i = 0; i < routes.length; i++) {
    e.explore(i)
    const svg = $('routes').querySelector('[data-route="' + i + '"] svg')
    const points = []
    for (let k = 0; k <= s.arches; k++) points.push(data['vertex.u'][k] + ' ' + data['vertex.v'][k])
    linePath(svg, points)
  }
}
function picture() {
  const tag = [s.course, s.next, s.design, s.forkCode].join('/')
  if (tag === artwork) return
  artwork = tag
  for (const id of ['image', 'final-picture']) {
    const svg = $(id)
    svg.replaceChildren()
    for (let i = 0; i < s.arches; i++) {
      const points = []
      for (let j = 0; j <= 12; j++) {
        const k = 13 * i + j
        points.push(data['ink.u'][k].toFixed(2) + ' ' + data['ink.v'][k].toFixed(2))
      }
      const shade = e.lane(Math.floor(i / 4)) === 2 ? 'drawn glacial' : 'drawn'
      linePath(svg, points, s.design & (1 << i) ? shade : i < s.next ? 'miss' : 'empty')
    }
  }
  const dots = []
  for (let i = 0; i < s.arches; i++) {
    const node = document.createElement('i')
    node.style.left = (100 * data['gate.z'][i]) / s.length + '%'
    node.className = s.design & (1 << i) ? 'drawn' : i < s.next ? 'miss' : 'empty'
    if (e.lane(Math.floor(i / 4)) === 2) node.classList.add('glacial')
    dots.push(node)
  }
  $('posts').replaceChildren(...dots)
}
function showLabels() {
  hide('toast', true)
  document.title = t('title') + ' · Veyra'
  document.querySelectorAll('[data-t]').forEach(node => {
    node.textContent = t(node.dataset.t)
  })
  $('hill').setAttribute('aria-label', t('title') + '. ' + t('steer-help'))
  for (const [id, title] of [
    ['inspect', 'scout'],
    ['routes', 'routes'],
    ['topic', 'read'],
  ])
    $(id).setAttribute('aria-label', t(title))
  dirty = true
}
function landing(index, classic = true) {
  setHome(classic)
  audio.pause()
  award = -1
  choosing = false
  sourceID++
  if (s.tip > 0) lastTape = archive(game, bundle.rules)
  flyover = false
  if (classic) {
    lastClassic = index
    e.explore(index)
  } else if (!planDescent(game, notebook.newest()) || !e.previewTrail())
    throw Error('Missing opening trail')
  tryOn(journey.suit)
  view.stage(game)
  survey = loaded = above = false
  $('inspect').value = '0'
  resetUI()
}
function descend(id) {
  if (id > notebook.newest()) return signals.list()
  sourceID++
  if (s.tip > 0) lastTape = archive(game, bundle.rules)
  if (!planDescent(game, id)) throw Error('Missing signal trail')
  award = -1
  tryOn(journey.suit)
  view.stage(game)
  loaded = survey = above = false
  e.depart(RACE, false)
  if (navigator.userActivation?.isActive) playSound()
  resetUI()
  focus()
}
function start(kind, compare = false) {
  if (s.expedition > notebook.newest()) return signals.list()
  sourceID++
  if (s.tip > 0) lastTape = archive(game, bundle.rules)
  e.depart(kind, compare)
  award = -1
  playSound()
  loaded = survey = false
  resetUI()
  focus()
}
const splitTime = ticks => number(ticks / 60, 2) + ' s'
const gapLabel = ticks => (ticks > 0 ? '+' : ticks < 0 ? '−' : '') + splitTime(Math.abs(ticks))
function splitReport() {
  const active = s.course === 3 && e.sectorTicks(0) > 0
  hide('fork-card', !active)
  if (!active) return
  text('fork-caption', t('fork-try'))
  for (const button of $('fork-times').children) {
    const k = Number(button.dataset.fork)
    const span = e.sectorTicks(k)
    const surface = e.lane(k) === 2 ? 'ice' : 'snow'
    const delta = data['sector.previous'][k] ? gapLabel(e.splitDelta(k)) : ''
    button.disabled = !span
    button.dataset.path = span ? surface : ''
    const previous = data['sector.previous'][k]
    const trail = data['sector.trail'][k]
    button.title =
      (span ? 'Revisit fork ' + (k + 1) : 'Ride this sector first') +
      (previous
        ? ' · Last line ' + t(trail === 2 ? 'ice' : 'snow') + ' ' + splitTime(previous)
        : '')
    button.querySelector('b').textContent = String(k + 1) + (span ? ' · ' + t(surface) : '')
    button.querySelector('span').textContent = span ? splitTime(span) : '—'
    button.querySelector('small').textContent = span
      ? delta || (e.cleanFork(k) ? 'Clean' : 'Retry')
      : ''
  }
}
function forkNames() {
  return s.iceSide > 0 ? '← Snow · Ice →' : '← Ice · Snow →'
}
function panel() {
  if (night.on()) return nightPanel()
  const paused = s.phase === PAUSED || s.phase === FINISHED
  const home = s.phase === LOOK
  const ride = driving()
  const watching = s.phase === WATCH
  hide('home-top', !home || choosing || flyover)
  hide('home', !home || survey || choosing || flyover)
  hide('flyover', !home || !flyover)
  document.body.dataset.special = choosing
    ? 'wardrobe'
    : survey
      ? 'survey'
      : flyover
        ? 'flight'
        : ''
  document.body.dataset.expedition = String(Boolean(s.expedition))
  hide('closet', !home || !choosing)
  hide('locker', survey)
  if (home || paused) audio.pause()
  hide('survey', !home || !survey)
  hide('hud', home)
  hide('stop', !paused)
  const delivered = s.expedition > 0 && s.phase === FINISHED && s.outcome === 1 && s.tip === s.tick
  document.body.dataset.delivered = String(delivered)
  hide('sent', !delivered)
  if (delivered) stampRow($('sent').querySelector('.rank-stamps'), e.trailRank())
  hide('pads', !ride)
  hide('undo', !active() || !s.tip)
  hide('pause', paused)
  hide('stats', paused)
  hide('speed', paused)
  hide('line-info', paused)
  hide('rival', !s.otherLast)
  hide('handover', !active() || s.phase === COUNTDOWN || (!watching && s.mode !== GUIDE))
  hide('count', s.phase !== COUNTDOWN)
  if (!bundle.project) hide('project', true)
  document.body.dataset.view = home ? 'look' : paused ? 'stopped' : 'play'
  document.body.dataset.course = routes[s.course]
  hide('fork-help', s.course !== 3)
  hide('lookouts', s.course !== 3)
  document.body.dataset.mode = s.mode === GUIDE ? 'pilot' : s.mode === TRAIN ? 'practice' : 'race'
  document.body.dataset.state = ['look', 'riding', 'paused', 'finished', 'replay', 'count'][s.phase]
  if (home) {
    homeCard()
    text(
      'route-help',
      s.expedition ? dispatchNotes[s.expedition - 1] : t(s.course === 3 ? 'fox-goal' : 'goal'),
    )
    text('survey-help', t(s.course === 3 ? 'fox-note' : 'survey-help'))
    for (const button of $('routes').children)
      button.setAttribute('aria-pressed', String(Number(button.dataset.route) === s.course))
    text(
      'detail',
      metres(s.length) +
        ' · ' +
        time(s.deadline).replace('.0 ', ' ') +
        ' · ' +
        (s.course === 3 ? t('fox-short') : s.arches + ' ' + t('gates')),
    )
    hide('recent', !lastTape)
    text(
      'best',
      lastTape ? '' : best[s.course] ? t('best') + ' ' + time(best[s.course]) : t('drag'),
    )
    text('survey-position', metres(s.subject) + ' / ' + metres(s.length))
    text('survey-next', s.approach ? forkNames() : t('gate') + ' · ' + metres(s.aimMetres))
    return
  }
  if (paused) {
    flush()
    const atEnd = s.tick === s.tip && s.outcome !== 0
    const inspect = s.tick < s.tip
    const won = s.outcome === 1
    const hot = s.mode === GUIDE
    const clean = !s.expedition && won && !s.assisted && !s.branched && !loaded
    if (clean && atEnd && s.mode === RACE) journey.saveTime(s.course, s.tick)
    if (atEnd && s.phase === FINISHED && s.mode === RACE && !loaded) tell(won)
    hide('outcome-note', true)
    const title = atEnd
      ? s.outcome === 2
        ? 'dark'
        : s.outcome === 3
          ? 'emptyTime'
          : s.outcome === 4
            ? 'training'
            : s.captured === s.arches
              ? 'excellent'
              : 'good'
      : inspect
        ? 'previewing'
        : 'pause'
    const role =
      s.mode === TRAIN
        ? 'train'
        : hot
          ? 'pilotName'
          : s.assisted
            ? 'assisted'
            : s.branched
              ? 'branched'
              : loaded
                ? 'loaded'
                : 'human'
    text('stop-label', t(role) + ' · ' + t(routes[s.course]))
    text('stop-title', t(e.twoTone() ? 'fork-earned' : title))
    splitReport()
    const detail =
      s.outcome === 2 || s.outcome === 3
        ? metres(Math.max(0, s.length - s.z)) + ' ' + t('failed')
        : number(s.bestSpeed * 3.6) + ' ' + t('kmh')
    const record = clean ? ' · ' + t('best') + ' ' + time(best[s.course]) : ''
    text('report', time(s.tick) + ' · ' + detail + record)
    hide('summary', !atEnd)
    text(
      'drawing',
      s.captured + ' / ' + s.arches + ' · ' + t(s.captured === s.arches ? 'ink-full' : 'ink-part'),
    )
    hide('timeline', !s.tip)
    const slider = $('cursor')
    if (slider.max !== String(s.tip)) slider.max = s.tip
    if (Number(slider.value) !== s.tick) slider.value = s.tick
    text('position', time(s.tick) + ' · ' + s.tick + ' / ' + s.tip)
    text('fork-note', t(inspect ? 'fork-tip' : 'replay-tip'))
    text('resume', t(atEnd ? 'raceOther' : inspect ? 'here' : hot ? 'follow' : 'continue'))
    text('watch', t('watch'))
    $('watch').hidden = !s.tip
    hide('save', !s.tip)
    hide('repair', !s.tip)
    text(
      'restart',
      t(
        atEnd && won && s.course < routes.length - 1
          ? 'next'
          : s.mode === TRAIN
            ? 'start'
            : 'again',
      ),
    )
    text('menu', s.expedition ? 'Trail book' : t('routes'))
    text('repair', t('fix'))
    if (s.expedition) {
      const trail = almanac[s.expedition - 1]
      const locked = s.expedition > notebook.newest()
      if (atEnd && won && !loaded) checkedDelivery()
      if (atEnd) offer(s.outcome, e.trailRank(), won, data['sign.kind'][s.next - 1] ?? 0)
      const score = notebook.pages[s.expedition - 1]
      const special = atEnd && s.outcome === 5
      text('stop-label', s.expedition + ' / 50 · ' + trail.name)
      text(
        'stop-title',
        special
          ? 'Signal missed'
          : atEnd && won
            ? s.expedition === 50
              ? 'Last letter delivered'
              : 'Trail drawn'
            : t(title),
      )
      const missed = tasks[data['sign.kind'][s.next - 1]]
      text(
        'report',
        special
          ? 'Gate ' + s.next + ' · ' + missed
          : time(s.tick) + ' · ' + s.captured + ' / ' + s.arches + ' gates',
      )
      if (atEnd && won)
        text(
          'drawing',
          loaded
            ? 'Recording'
            : '★'.repeat(e.trailRank()) +
                ' · ' +
                (notebook.saved ? 'Best ' + time(score.best) : 'Session only'),
        )
      text(
        'resume',
        locked
          ? 'Open trails'
          : atEnd && won
            ? s.expedition < 50
              ? 'Next trail'
              : 'All trails'
            : atEnd
              ? 'Retry gate'
              : t(inspect ? 'here' : 'continue'),
      )
      text('restart', t('again'))
      if (e.trailCheckpoint() > 0) text('repair', 'From gate ' + (s.next - (s.missed ? 1 : 0)))
    }
    if (s.phase !== lastPhase) $('stop').scrollTop = 0
  }
}
// Night mail has its own cards. The slope, the pads and the dial stay.
function nightPanel() {
  const riding = driving()
  for (const id of ['home-top', 'home', 'flyover', 'closet', 'survey', 'stop', 'undo', 'rival'])
    hide(id, true)
  hide('hud', false)
  hide('pads', !riding)
  hide('pause', !riding)
  hide('stats', !riding)
  hide('speed', !riding)
  hide('count', true)
  document.body.dataset.view = 'play'
  document.body.dataset.mode = 'race'
  document.body.dataset.special = ''
  document.body.dataset.expedition = 'true'
  document.body.dataset.delivered = 'false'
  document.body.dataset.state = riding ? 'riding' : 'paused'
  if (!riding) flush()
}
function hud() {
  if (s.phase === LOOK) return
  if (night.on()) {
    text('velocity', number(s.paceDelta))
    $('speed').dataset.band = Math.min(4, Math.max(1, Math.ceil(s.paceDelta / 22)))
    direct(e.currentSign(), e.signalWindow())
    text('marker', '')
    text('condition', tasks[e.currentSign()])
    $('condition').dataset.danger = String(e.signalWindow())
    return
  }
  picture()
  text('found', s.captured + ' / ' + s.arches)
  text('route-name', s.expedition ? 'Trail ' + s.expedition + ' / 50' : t(routes[s.course]))
  text('clock', time(s.mode === TRAIN ? s.tick : Math.max(0, s.deadline - s.tick)))
  text('time-name', t(s.mode === TRAIN ? 'practice' : 'dusk'))
  const switchView = t(above ? 'chase' : 'top')
  if ($('view').title !== switchView) {
    $('view').title = switchView
    $('view').setAttribute('aria-label', switchView)
    $('view').setAttribute('aria-pressed', String(above))
  }
  $('horizon').hidden = s.mode === TRAIN
  $('day').style.width = s.lightRemaining * 100 + '%'
  $('progress').style.width = Math.min(100, (s.z / s.length) * 100) + '%'
  if (s.otherLast) {
    text('compare', t(s.otherVisible ? 'hide' : 'show'))
    const value =
      Math.abs(s.difference) < 0.005
        ? t('even')
        : number(Math.abs(s.difference), 2) +
          ' ' +
          t('unit-s') +
          ' ' +
          t(s.difference > 0.0 ? 'slower' : 'faster')
    text(
      'delta',
      s.otherVisible ? (s.tick === 0 ? t('even') : s.aligned ? value : t('otherEnd')) : '',
    )
  }
  if (!active()) return
  if (s.phase === COUNTDOWN)
    text('count', s.countdown > 50 ? '2' : s.countdown > 10 ? '1' : t('ride'))
  text('velocity', number(s.paceDelta))
  $('speed').dataset.band = Math.min(4, Math.max(1, Math.ceil(s.paceDelta / 22)))
  $('daylight').dataset.late = String(s.mode !== TRAIN && s.deadline - s.tick < 600)
  text('remaining', metres(Math.max(0, s.length - s.z)))
  text('light', t(s.height > 0.0 ? 'off' : s.glare > 0.5 ? 'sun' : 'shade'))
  $('incline').style.left = (0.5 + 0.45 * s.lean) * 100 + '%'
  const role =
    s.phase === WATCH
      ? 'record'
      : s.mode === GUIDE
        ? 'pilot'
        : s.mode === TRAIN
          ? 'train'
          : s.assisted
            ? 'assisted'
            : s.branched
              ? 'branched'
              : 'human'
  text('role', t(role))
  const suggestion =
    s.next >= s.arches
      ? t('finish')
      : s.advice < 0
        ? t('left')
        : s.advice > 0
          ? t('right')
          : t('straight')
  text('marker', suggestion + ' · ' + metres(s.aimMetres))
  const event =
    s.impact > 0
      ? 'impact'
      : s.danger === 1
        ? 'rock'
        : s.danger === 2
          ? 'danger'
          : s.tick - s.lastGate < 56
            ? s.missed
              ? 'lost'
              : 'score'
            : s.glare > 0.5
              ? 'sunFast'
              : 'shadeSlow'
  text('condition', t(event))
  $('condition').dataset.danger = String(['impact', 'rock', 'danger', 'lost'].includes(event))
  if (s.course === 3 && s.impact === 0 && !s.danger) {
    const k = s.splitFlash
    if (s.approach) {
      if (s.pickLane) text('marker', forkNames())
      text('condition', s.pickLane ? t('pick-line') : forkNames())
    } else if (k >= 0) {
      const gap = data['sector.previous'][k]
        ? gapLabel(e.splitDelta(k))
        : splitTime(e.sectorTicks(k))
      text('condition', t('on-merge') + ' ' + (k + 1) + ' · ' + gap)
    } else if (s.traction && event !== 'lost') {
      text('condition', t(s.traction === 2 ? 'ice-glide' : 'snow-grip'))
    }
  }
  if (s.expedition) {
    const op = e.currentSign()
    const urgent = e.signalWindow()
    direct(op, urgent)
    text(
      'role',
      s.phase === WATCH
        ? t('record')
        : 'Signal ' + Math.min(s.next + 1, s.arches) + ' / ' + s.arches,
    )
    if (s.next < s.arches) {
      text('condition', tasks[op] + (urgent && ![1, 8, 9].includes(op) ? ' · NOW' : ''))
      $('condition').dataset.danger = String(urgent)
    }
  } else direct(0, false)
  hide('undo', !s.tip)
}
// One finished run reaches the passport once, however often the menu redraws.
let told = -1
function tell(won) {
  const key = s.course * 1e6 + s.tick + s.expedition * 1e8
  if (told === key) return
  told = key
  const arches = s.captured / Math.max(1, s.arches)
  globalThis.veyraPassport?.report(won ? 'won' : 'lost', {
    mode: s.expedition ? 'trail' : 'slope',
    ...(s.expedition ? { level: s.expedition, stars: Math.max(1, e.trailRank?.() ?? 1) } : {}),
  })
  if (won && arches === 1) globalThis.veyraPassport?.report('feat', { id: 'arches' })
}
function move(fn) {
  if (!fn()) return
  if (active()) playSound()
  resetUI()
  focus()
}
function pause() {
  if (!active()) return
  if (night.on() && s.nightPhase !== 0) return
  e.pause()
  audio.pause()
  resetUI()
}
function retryGate() {
  const at = e.trailCheckpoint()
  if (!at) return start(RACE)
  if (e.seek(at)) move(() => e.takeOver())
}
function resume() {
  if (s.expedition && s.tick === s.tip && s.outcome !== 0) {
    if (s.expedition > notebook.newest()) return signals.list()
    if (s.outcome === 1) return s.expedition >= 50 ? signals.list(50) : descend(s.expedition + 1)
    return retryGate()
  }
  if (s.tick === s.tip && s.outcome !== 0) return start(RACE, true)
  if (s.tick < s.tip) return move(() => e.takeOver())
  move(() => e.resume())
}
function inspectChange() {
  e.inspectHill(Number($('inspect').value) / 1000)
  dirty = true
}
function previous() {
  if (s.tip < 1) return
  move(() => e.backThree())
}
function watch() {
  move(() => e.watchFrom(s.tick < s.tip ? s.tick : 0))
}
function compare() {
  if (!s.otherLast) return
  e.showRival(!s.otherVisible)
  if (active()) focus()
  dirty = true
}
function camera() {
  above = !above
  if (active()) focus()
  dirty = true
}
function restoreTape(raw) {
  const restored = restore(game.compiled, raw, bundle.rules)
  if (s.tip > 0) lastTape = archive(game, bundle.rules)
  mount(restored)
  survey = above = false
  loaded = true
  view.stage(game)
  resetUI()
  message(t('verified'))
}
function tapeError(err) {
  message(
    t(
      err.message === 'score'
        ? 'mismatch'
        : err.message === 'rules'
          ? 'old-rules'
          : ['size', 'input'].includes(err.message)
            ? err.message
            : 'format',
    ),
  )
}
async function readFile(file) {
  const task = ++sourceID
  try {
    if (!file || file.size > recordLimit) throw Error('size')
    const raw = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
    if (task !== sourceID) return
    restoreTape(raw)
  } catch (error) {
    if (task === sourceID) tapeError(error)
  }
}
function openTape() {
  if ($('dialog').open) $('dialog').close()
  $('recording').click()
}
function reveal() {
  const fn = $('topic').value
  text('snippet', bundle.snippets[fn] ?? t('missing-function'))
  text('lesson', t(fn === 'pilot' ? 'pilot-help' : fn))
  text(
    'values',
    t('tape') +
      ' · ' +
      s.tick +
      ' / ' +
      s.tip +
      ' · ' +
      number(s.speed * 3.6) +
      ' ' +
      t('kmh') +
      ' · ' +
      t('sun') +
      ' ' +
      number(s.glare * 100) +
      '%',
  )
  if (fn === 'crossGate' && s.lastGate === s.tick && s.tick > 0) {
    const before = number(data['moment.speed'][s.tick - 1], 2)
    const after = number(s.speed, 2)
    text('values', 'Step ' + s.tick + ' · before ' + before + ' m/s · after ' + after + ' m/s')
  }
}
function dialog(code, print = false) {
  pause()
  hide('art-panel', !print)
  hide('help-panel', code || print)
  hide('code-panel', !code)
  text('dialog-title', t(print ? 'postcard' : code ? 'code' : 'help'))
  if (code) reveal()
  if (print) {
    postcard($('postcard'), view, above, game, {
      name: s.expedition ? almanac[s.expedition - 1].name : t(routes[s.course]),
      title: t('title'),
      score: time(s.tick) + '    /    ' + s.captured + ' ' + t('gates') + '    /    ' + metres(s.z),
      role: $('stop-label').textContent.split(' · ')[0] + ' · ' + $('stop-title').textContent,
    })
  }
  $('dialog').showModal()
  $('dialog').scrollTop = 0
}
function controls() {
  document.addEventListener('pointerdown', () => hide('toast', true), { capture: true })
  document.addEventListener('keydown', () => hide('toast', true), { capture: true })
  for (const button of $('routes').children)
    button.onclick = () => landing(Number(button.dataset.route))
  on('start', () => start(RACE))
  on('train', () => start(TRAIN))
  on('demo', () => start(GUIDE))
  on('scout', () => {
    survey = true
    if (s.course === 3) scout(0)
    else inspectChange()
  })
  function scout(index) {
    if (!e.scoutFork(index)) return
    $('inspect').value = Math.round((s.subject / s.length) * 1000)
    dirty = true
  }
  for (const button of $('lookouts').children)
    button.onclick = () => scout(Number(button.dataset.look))
  on('leave-survey', () => {
    survey = false
    $('inspect').value = 0
    inspectChange()
  })
  $('inspect').oninput = inspectChange
  on('survey-train', () => start(TRAIN))
  on('survey-start', () => start(RACE))
  on('pause', pause)
  on('undo', previous)
  on('handover', () => move(() => e.takeOver()))
  on('view', camera)
  on('compare', compare)
  $('cursor').oninput = () => {
    e.seek(Number($('cursor').value))
    dirty = true
  }
  on('resume', resume)
  for (const button of $('fork-times').children) {
    button.onclick = () => {
      if (!e.revisit(Number(button.dataset.fork))) return
      dirty = true
      $('resume').focus()
    }
  }
  on('watch', watch)
  on('repair', () => {
    if (s.expedition && e.trailCheckpoint() > 0) return retryGate()
    if (e.seek(e.rewindPoint())) dirty = true
  })
  on('restart', () => {
    if (s.expedition) return start(RACE)
    if (s.tick === s.tip && s.outcome === 1 && s.course < routes.length - 1)
      return landing(s.course + 1)
    start(RACE)
  })
  on('menu', () => (s.expedition ? signals.list(s.expedition) : landing(s.course)))
  for (const id of ['source', 'stop-source'])
    on(id, () => {
      if (s.course === 3 && $('topic').value === 'moveBoard') $('topic').value = 'foxGrip'
      if (s.course !== 3 && $('topic').value === 'foxGrip') $('topic').value = 'moveBoard'
      dialog(true)
    })
  for (const id of ['help', 'stop-help']) on(id, () => dialog(false))
  on('close', () => $('dialog').close())
  $('topic').onchange = reveal
  on('rules', () => save('last-light.vey', bundle.source))
  on('project', () =>
    save(
      'last-light.zip',
      Uint8Array.from(atob(bundle.project), c => c.charCodeAt(0)),
      'application/zip',
    ),
  )
  on('summary', () => dialog(false, true))
  on('print', () => {
    $('postcard').toBlob(blob => {
      if (blob)
        save(
          'last-light-' +
            (s.expedition ? 'trail-' + String(s.expedition).padStart(2, '0') : routes[s.course]) +
            '.png',
          blob,
          'image/png',
        )
    })
  })
  on('open', openTape)
  on('help-load', openTape)
  on('recent', () => {
    try {
      restoreTape(lastTape)
    } catch (err) {
      tapeError(err)
    }
  })
  $('recording').onchange = () => {
    const chosen = $('recording').files[0]
    $('recording').value = ''
    if (chosen) readFile(chosen)
  }
  on('save', () => {
    if (!s.tip) return
    save(
      'last-light-' +
        (s.expedition ? 'trail-' + String(s.expedition).padStart(2, '0') : routes[s.course]) +
        '.json',
      archive(game, bundle.rules),
      'application/json',
    )
    message(t('saved'))
  })
  if (location.protocol === 'file:') {
    $('brand').href = 'https://veyra-lang.github.io/veyra/'
    $('brand').title = 'Veyra online'
  }
}
function inputs() {
  for (const el of document.querySelectorAll('[data-key]')) {
    el.onpointerdown = event => {
      if (!driving() || event.button !== 0) return
      event.preventDefault()
      el.setPointerCapture(event.pointerId)
      pads.set(event.pointerId, el.dataset.key)
      if (el.dataset.key === 'jump') e.hop()
      if (el.dataset.key === 'mail') night.toss()
      focus()
    }
    el.onpointerup =
      el.onlostpointercapture =
      el.onpointercancel =
        event => pads.delete(event.pointerId)
    el.onclick = event => {
      if (event.detail === 0 && el.dataset.key === 'jump') e.hop()
    }
  }
  hill.onpointerdown = event => {
    if (!driving() || event.button !== 0 || drag) return
    hill.setPointerCapture(event.pointerId)
    focus()
    const box = hill.getBoundingClientRect()
    drag = { id: event.pointerId, axis: 0, rect: box }
    hill.onpointermove(event)
  }
  hill.onpointermove = event => {
    if (!drag || drag.id !== event.pointerId) return
    drag.axis = ((2 * (event.clientX - drag.rect.x)) / drag.rect.width - 1) * 1.38
  }
  hill.onpointerup =
    hill.onpointercancel =
    hill.onlostpointercapture =
      event => {
        if (drag?.id === event.pointerId) drag = undefined
      }
  window.addEventListener('keydown', event => {
    if (
      $('signal-book').open ||
      $('journal').open ||
      $('route-plan').open ||
      $('dialog').open ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.isComposing
    )
      return
    const code = event.code
    if (code === 'KeyV' && !event.repeat) {
      toggleSound()
      return
    }
    if (night.on() && night.key(code, event.repeat)) return event.preventDefault()
    if (choosing) return wardrobe.keys(event)
    if (flyover) {
      if (code === 'Escape') $('exit-flight').click()
      else if (code === 'Enter' && event.target === document.body) $('ride-flight').click()
      return
    }
    if (night.on() && s.nightPhase !== 0) return
    if (!survey && s.phase === LOOK && !event.repeat) {
      if (code === 'KeyO') return changeClothes()
      if (code === 'KeyJ') return $('logbook').click()
      if (code === 'KeyM') return signals.list()
    }
    if (code === 'Escape' || code === 'KeyP') {
      if (event.repeat) return
      if (active()) pause()
      else if (s.phase === PAUSED) move(() => e.resume())
      else if (survey) $('leave-survey').click()
      else if (s.phase === LOOK && classics) $('campaign-home').click()
      return
    }
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement)
      return
    if (s.phase === LOOK && event.target === document.body && code === 'Enter')
      return survey || classics ? start(RACE) : descend(notebook.newest())
    if (s.phase === LOOK) return
    if (code === 'KeyC' && !event.repeat) return camera()
    if (code === 'KeyG' && !event.repeat) return compare()
    if (code === 'KeyR' && active() && !event.repeat) return previous()
    if (event.target instanceof HTMLButtonElement && ['Space', 'Enter'].includes(code)) return
    const action = bindings[code]
    if (!action || !driving()) return
    event.preventDefault()
    held.add(code)
    if (action === 'jump' && !event.repeat) e.hop()
  })
  window.addEventListener('keyup', event => held.delete(event.code))
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause()
  })
  window.addEventListener('blur', pause)
}
function update(dt) {
  if (!driving()) {
    e.advance(dt, 0, false, false, false)
    return
  }
  const actions = new Set(pads.values())
  for (const key of held) actions.add(bindings[key])
  const axis = drag ? drag.axis : Number(actions.has('right')) - Number(actions.has('left'))
  for (const element of $('pads').children)
    element.classList.toggle('held', actions.has(element.dataset.key))
  if (night.on()) return e.nightRide(dt, axis, actions.has('slow'), actions.has('jump'))
  e.advance(dt, axis, !!drag || actions.has('fast'), actions.has('slow'), actions.has('jump'))
}
function frame(now) {
  if (lost || document.hidden) {
    lastTime = 0
    requestAnimationFrame(frame)
    return
  }
  const dt = lastTime ? (now - lastTime) / 1000 : 0
  lastTime = now
  const step = s.tick
  const count = s.countdown
  if (active()) {
    update(dt)
    if (!active()) audio.pause()
  }
  const pan =
    s.phase === LOOK &&
    !survey &&
    !steady &&
    !reduced.matches &&
    !$('signal-book').open &&
    !$('journal').open &&
    !$('dialog').open
  if (
    dirty ||
    s.phase === RIDING ||
    s.phase === WATCH ||
    lastPhase !== s.phase ||
    night.on() ||
    s.tick !== step ||
    count !== s.countdown ||
    (pan && now - lastPaint >= 32)
  ) {
    if (s.phase === LOOK && dirty)
      e.previewStyle(choosing ? 1 : flyover ? 2 : 0, swatches.matches ? 0.5 : 0.7)
    view.paint(above, pan || night.on() ? now / 1000 : 0, steady || reduced.matches)
    if (active()) audio.frame(soundVm, dt)
    if (dirty || lastPhase !== s.phase) panel()
    hud()
    night.hud(dt)
    lastPhase = s.phase
    lastPaint = now
    dirty = false
  }
  requestAnimationFrame(frame)
}
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
function boot() {
  mount(runtime(binary))
  view = renderer(hill)
  glyphs()
  showLabels()
  openSettings()
  controls()
  inputs()
  signals = mountSignals(notebook, descend, classic => landing(0, classic))
  night = mountNight({
    vm: () => game && { e, s, data },
    stage() {
      if (s.expedition && above) above = false
      tryOn(journey.suit)
      view.stage(game)
      loaded = survey = choosing = flyover = false
      if (navigator.userActivation?.isActive) playSound()
      resetUI()
      focus()
    },
    wake() {
      playSound()
      resetUI()
      focus()
    },
    quiet: () => audio.pause(),
    home: () => landing(0, false),
    sound: audio.cue,
    rumble: audio.rumble,
  })
  const params = new URLSearchParams(location.search)
  const wanted = name => (params.has(name) ? Number(params.get(name)) : undefined)
  if (params.get('campaign') === '1') descend(notebook.newest())
  else if (params.get('rush') === '1' || params.get('daily') === '1')
    night.begin(params.get('daily') === '1' ? 'daily' : 'rush', {
      day: wanted('day'),
      seed: wanted('seed'),
    })
  else {
    const slope = routes.indexOf(params.get('slope'))
    landing(Math.max(0, slope), slope >= 0)
  }
  function openLesson() {
    if (location.hash.slice(1).split('/').at(-1) !== 'code') return
    // A cold link starts on the first gate. A link opened while riding
    // pauses at the actual step and preserves the player's recording.
    if (s.phase === LOOK) {
      if (choosing) leaveCloset(journey.suit, false)
      for (const id of ['signal-book', 'journal', 'route-plan']) if ($(id).open) $(id).close()
      survey = flyover = false
      if (s.expedition) {
        e.explore(lastClassic)
        view.stage(game)
      }
      e.main(s.course)
      e.seek(data['gate.entry'][0])
      resetUI()
    }
    $('topic').value = 'crossGate'
    $('code-panel').querySelector('details').open = true
    dialog(true)
  }
  openLesson()
  reduced.addEventListener('change', () => {
    paintSound()
    dirty = true
  })
  window.addEventListener('hashchange', openLesson)
  const resize = () => {
    view.resize()
    dirty = true
  }
  new ResizeObserver(resize).observe(hill)
  // Moving the window to a denser screen can leave the CSS size unchanged.
  function watchDensity() {
    matchMedia('(resolution: ' + devicePixelRatio + 'dppx)').addEventListener(
      'change',
      () => {
        resize()
        watchDensity()
      },
      { once: true },
    )
  }
  watchDensity()
  hill.addEventListener('webglcontextlost', event => {
    event.preventDefault()
    lost = true
    pause()
    message(t('failure'))
  })
  hill.addEventListener('webglcontextrestored', () => {
    view = renderer(hill)
    view.stage(game)
    hide('toast', true)
    lost = false
    dirty = true
  })
  requestAnimationFrame(frame)
}
try {
  boot()
} catch (error) {
  text('failure', t('failure'))
  $('failure').hidden = false
  console.error(error)
}
