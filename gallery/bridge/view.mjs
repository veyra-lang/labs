import { enterCampaign } from '../campaign-map.mjs'
import { runMode } from '../run.mjs'
import { fieldBook } from './contracts.mjs'
import { bindPhysics } from '../../packages/engine/physics/index.mjs'
import { theatre } from './theatre.mjs'
import { station, strip } from './station.mjs'
import { blueprint, apply } from './files.mjs'

const letter = i => String.fromCharCode(i + 65)
const choices = [1, 2, 0.25]
const label = (node, value) => {
  if (node.textContent !== value) node.textContent = value
}
const pressed = (node, value) => node.setAttribute('aria-pressed', String(value))

export default function make(app) {
  document.body.classList.add('paperBridge')
  if (runMode() || enterCampaign(app)) return fieldBook(app)
  const { $, e, get, a } = app
  const physics = bindPhysics(app.vm)
  const state = {
    selected: -1,
    target: -1,
    hoverBeam: -1,
    pointer: null,
    invalid: false,
    kind: 1,
    rolling: false,
    guide: null,
    guided: false,
    wins: new Set(),
    wonAt: -5,
  }
  const stationUI = station(app, state, loaded)
  const tape = strip(app)
  const stage = theatre(app)
  const pins = [],
    undo = []
  let drag = null,
    keyboard = -1,
    rate = 0,
    carry = 0,
    notice = '',
    noteUntil = 0,
    signature = ''
  let lastPaint = -1,
    dirty = true
  const material = ['Remove', 'Fold', 'Ribbon']
  const warnings = [
    '',
    'Return to Build.',
    'Choose a different point.',
    'Choose a material.',
    'Already connected.',
    'These rails are connected. Pick a point above or below them.',
    'Both points are fixed. Connect one to a movable point.',
    'The strip is too short. Choose a closer point.',
    'Out of paper. Remove an extra strip.',
    'No more strips fit.',
  ]

  function blankSelection() {
    state.selected = state.target = state.hoverBeam = -1
    state.pointer = null
    state.invalid = false
    drag = null
    notice = ''
    keyboard = -1
    app.c.style.cursor = 'default'
  }
  function show(message) {
    notice = message
    noteUntil = app.time + 2.7
    signature = ''
    sync()
  }
  function enter(site) {
    e.init(site)
    undo.length = 0
    state.kind = get('valley') === 1 ? 2 : 1
    state.guided = get('valley') === 0
    updateLayout()
  }
  function loaded() {
    undo.length = 0
    state.guided = false
    if (get('status') === 3) state.wins.add(get('level'))
    updateLayout()
  }
  function updateLayout() {
    blankSelection()
    state.rolling = false
    state.wonAt = -5
    carry = 0
    tape.reset()
    stage.resize()
    stationUI.refresh()
    signature = ''
    sync()
  }
  function revise() {
    e.edit()
    updateLayout()
  }
  function save() {
    if (undo.length === 48) undo.shift()
    undo.push(blueprint(app.vm))
  }
  function undoChange() {
    if (!undo.length || get('status') !== 0) return
    apply(app.vm, undo.pop())
    updateLayout()
  }
  function remove(i) {
    if (i < 0 || i >= get('beams')) return
    save()
    const cost = e.cost(a['beam.kind'][i])
    e.erase(i)
    blankSelection()
    show('Paper returned. +' + cost)
  }
  function join(x, y) {
    const reason = e.check(x, y, state.kind)
    if (reason === 4) {
      remove(e.find(x, y))
      return
    }
    if (reason) {
      show(warnings[reason])
      return
    }
    save()
    e.add(x, y, state.kind)
    blankSelection()
    sync()
  }
  function pick(id) {
    if (get('status') !== 0 || id < 0 || id >= get('nodes')) return
    notice = ''
    if (state.selected === id) {
      blankSelection()
      sync()
      return
    }
    if (state.selected < 0) {
      state.selected = id
      state.target = -1
      state.pointer = null
      sync()
      return
    }
    join(state.selected, id)
  }
  function materialChoice(kind) {
    if (get('status') !== 0) return
    state.kind = kind
    state.invalid = false
    notice = ''
    sync()
  }

  function pointer(ev) {
    const box = app.c.getBoundingClientRect()
    return [ev.clientX - box.x, ev.clientY - box.y]
  }
  function selectTarget(x, y) {
    dirty = true
    state.pointer = [x, y]
    state.target = stage.nearest(x, y)
    state.invalid = state.target >= 0 && e.check(state.selected, state.target, state.kind) !== 0
  }
  function buildPin(i) {
    const pin = document.createElement('button')
    pin.id = 'peg-' + letter(i)
    pin.className = 'peg'
    pin.type = 'button'
    const label = document.createElement('span')
    label.textContent = letter(i)
    pin.append(label)
    pin.onpointerdown = ev => {
      if (drag || ev.button !== 0) return
      ev.preventDefault()
      pin.setPointerCapture(ev.pointerId)
      keyboard = -1
      drag = { id: ev.pointerId, start: pointer(ev), moved: false }
    }
    pin.onpointermove = ev => {
      const [x, y] = pointer(ev)
      if (
        drag &&
        drag.id === ev.pointerId &&
        Math.hypot(x - drag.start[0], y - drag.start[1]) > 5 &&
        !drag.moved
      ) {
        drag.moved = true
        state.selected = i
        sync()
      }
      if (state.selected >= 0) selectTarget(x, y)
    }
    pin.onpointerup = ev => {
      if (drag?.id !== ev.pointerId) return
      const moved = drag.moved
      drag = null
      if (moved) {
        const id = stage.nearest(...pointer(ev))
        if (id >= 0 && id !== i) join(i, id)
        else {
          blankSelection()
          sync()
        }
      } else pick(i)
    }
    pin.onpointercancel = () => {
      blankSelection()
      sync()
    }
    pin.onclick = ev => {
      if (ev.detail === 0) pick(i)
    }
    $('pegs').append(pin)
    return pin
  }

  function updatePins() {
    const n = get('nodes')
    while (pins.length < n) pins.push(buildPin(pins.length))
    const size = Math.max(20, Math.min(38, stage.layout.unit * 0.64))
    const hit = Math.max(size, Math.min(48, stage.layout.unit * 0.92))
    for (const [i, pin] of pins.entries()) {
      pin.hidden = i >= n
      if (i >= n) continue
      const [x, y] = stage.peg(i)
      pin.style.left = x + 'px'
      pin.style.top = y + 'px'
      pin.style.setProperty('--diameter', size + 'px')
      pin.style.setProperty('--reach', hit + 'px')
      const why = state.selected >= 0 ? e.check(state.selected, i, state.kind) : 0
      pin.classList.toggle('available', state.selected >= 0 && why === 0)
      pin.classList.toggle('remove', why === 4)
      pin.classList.toggle('blocked', state.selected !== i && why !== 0 && why !== 4)
      pin.classList.toggle('pinned', !!a['peg.fixed'][i])
      pin.classList.toggle('focus', keyboard === i)
      pin.classList.toggle(
        'prompt',
        !!state.guide && (state.guide.from === i || state.guide.to === i),
      )
      pressed(pin, state.selected === i)
      const type = a['peg.fixed'][i] ? 'fixed point' : i <= get('spans') ? 'rail' : 'joint'
      pin.title =
        why === 4
          ? 'Remove strip'
          : why && state.selected !== i
            ? warnings[why]
            : letter(i) + ' · ' + type
      pin.setAttribute('aria-label', letter(i) + ', ' + type)
    }
  }

  // A hint identifies a pair of existing peg labels. It never writes a beam.
  function suggest() {
    const hint = e.hint()
    if (hint < 0) return null
    const from = a['sketch.a'][hint],
      to = a['sketch.b'][hint],
      kind = a['sketch.kind'][hint]
    const existing = e.find(from, to)
    const remove = i => ({ from: a['beam.a'][i], to: a['beam.b'][i], kind: 0, remove: true })
    if (existing >= 0) return remove(existing)
    if (e.cost(kind) > get('paper') - get('spent')) {
      for (let i = 0; i < get('beams'); i++) {
        let wanted = false
        for (let j = 0; j < get('suggestions'); j++)
          if (
            e.find(a['sketch.a'][j], a['sketch.b'][j]) === i &&
            a['sketch.kind'][j] === a['beam.kind'][i]
          )
            wanted = true
        if (!wanted) return remove(i)
      }
    }
    return { from, to, kind, remove: false }
  }
  function briefing() {
    const status = get('status'),
      site = get('level'),
      tick = physics.tick
    const guide = state.guide
    if (!status) {
      const defaultTitle = get('paired') ? 'Twin tracks' : 'Reach the station'
      if (notice) return [defaultTitle, notice]
      if (state.selected >= 0) {
        const current = letter(state.selected)
        return [
          material[state.kind] + ' · ' + current,
          'Choose the other end. Tap the first point again to cancel.',
        ]
      }
      if (guide) {
        const name = material[guide.kind] + '  ' + letter(guide.from) + ' + ' + letter(guide.to)
        return [
          name,
          guide.remove
            ? 'Connect the same points again to remove the strip.'
            : state.kind !== guide.kind
              ? 'Change material first, then connect these points.'
              : site === 0
                ? stationUI.roles[site]
                : 'Connect the highlighted points to continue.',
        ]
      }
      if (e.hint() < 0) {
        const at = get('signalAt')
        const detail = get('paired')
          ? at < 0
            ? 'Start red, then signal blue within ' + (get('window') / 120).toFixed(2) + ' s.'
            : 'Blue will leave after ' + (at / 120).toFixed(2) + ' s.'
          : 'Send the train and watch every wheel cross.'
        return ['Ready for a trial', detail]
      }
      return [defaultTitle, stationUI.roles[site]]
    }
    if (status === 3) {
      if (get('paired'))
        return [
          state.wins.size === 10 ? 'All ten crossings!' : 'Both trains across!',
          'Peak ' +
            Math.round(get('peakStrain') * 100) +
            '% · sag ' +
            get('peakSag').toFixed(3) +
            ' · together ' +
            e.overlapTime().toFixed(2) +
            ' s',
        ]
      const all = [0, 1, 2, 3, 4].every(n => state.wins.has(n))
      return [
        all ? 'All mail delivered!' : 'Across the river!',
        all
          ? 'All five bridges held. Save a plan with its replay.'
          : 'Bridges crossed ' +
            [0, 1, 2, 3, 4].filter(n => state.wins.has(n)).length +
            ' / 5 · Paper left ' +
            (get('paper') - get('spent')),
      ]
    }
    if (status === 2) {
      if (get('paired')) {
        const late = get('reason') === 4
        const title = late
          ? 'Signal missed'
          : get('reason') === 5
            ? 'Blue derailed'
            : get('reason') === 2
              ? 'Red derailed'
              : get('reason') === 3
                ? 'Time ran out'
                : 'The rail tore'
        const detail = late
          ? 'Re-time the run. Signal before ' + (get('window') / 120).toFixed(2) + ' s.'
          : 'Peak ' +
            Math.round(get('peakStrain') * 100) +
            '% · inspect Peak or try another signal.'
        return [title, detail]
      }
      const title =
        get('reason') === 1
          ? 'The rail tore'
          : get('reason') === 2
            ? 'The train derailed'
            : 'The train stalled'
      return [
        title,
        get('firstBreak')
          ? 'Select Tear to inspect the first break, then Build to repair.'
          : 'Rewind the test and reinforce the span.',
      ]
    }
    if (tick > 0 && tick === get('firstBreak')) {
      const id = get('breakJoint')
      return [
        'First tear · ' + letter(a['p2Link.a'][id]) + '–' + letter(a['p2Link.b'][id]),
        'Tick ' + tick + '. Add support near the tear.',
      ]
    }
    if (tick > 0 && tick === get('firstBend')) {
      return [
        'First bend at ' + letter(get('bendNode')),
        'Tick ' + tick + '. Reinforce this point on the rail.',
      ]
    }
    if (get('paired')) {
      const at = get('signalAt')
      if (!get('sent') && !get('failure'))
        return [
          at < 0
            ? 'Signal blue · ' + (e.lastCall() / 120).toFixed(1) + ' s left'
            : 'Blue in ' + Math.max(0, (at - tick) / 120).toFixed(1) + ' s',
          state.rolling
            ? 'Tap Signal to start the other train.'
            : 'Set the signal here, then press Play.',
        ]
      const title =
        tick === get('worstTick') && !state.rolling
          ? 'Peak stress · tick ' + tick
          : get('failure')
            ? 'Deck failure'
            : e.bothLoaded()
              ? 'Both trains on deck'
              : get('redClear')
                ? 'Red across'
                : get('blueClear')
                  ? 'Blue across'
                  : 'Trains in motion'
      return [
        title,
        'Stress ' +
          Math.round(get('strain') * 100) +
          '% · sag ' +
          get('sag').toFixed(3) +
          ' · together ' +
          e.overlapTime().toFixed(2) +
          ' s',
      ]
    }
    return [
      state.rolling ? 'Train in motion' : 'Inspect the crossing',
      'Blue tracks sag. Gold shows how close a strip is to breaking.',
    ]
  }
  function sync() {
    const status = get('status'),
      tick = physics.tick
    const last = status === 3
    if (status) tape.draw()
    const signatureNow = [
      status,
      state.kind,
      state.selected,
      state.guided,
      get('beams'),
      get('spent'),
      get('level'),
      get('paired') && status ? Math.floor(tick / 4) : 0,
      get('signalAt'),
      get('sent'),
      get('failure'),
      get('redClear'),
      get('blueClear'),
      e.bothLoaded(),
      state.rolling,
      get('firstBend'),
      get('firstBreak'),
      tick > 0 && tick === get('firstBreak'),
      tick > 0 && tick === get('firstBend'),
      notice,
      keyboard,
      undo.length,
      rate,
    ].join()
    if (signature === signatureNow) return
    signature = signatureNow
    dirty = true
    $('draft').hidden = $('pegs').hidden = status !== 0
    $('trial').hidden = status === 0
    $('undoBeam').disabled = !undo.length
    pressed($('fold'), state.kind === 1)
    pressed($('ribbon'), state.kind === 2)
    pressed($('guide'), state.guided)
    state.guide = !status && state.guided ? suggest() : null
    if (!status) updatePins()
    const twin = !!get('paired')
    document.body.classList.toggle('twin', twin)
    $('twoTracks').hidden = !!status
    pressed($('twoTracks'), twin)
    label($('twoTracks'), twin ? 'Solo' : 'Twin')
    $('signal').hidden = $('peak').hidden = !twin
    $('peak').disabled = !get('worstTick')
    $('bend').hidden = twin && !get('firstBend')
    $('tear').hidden = twin && !get('firstBreak')
    $('signal').disabled =
      status === 1 && (tick > get('window') || !!get('failure') || (!!get('sent') && state.rolling))
    label(
      $('signal'),
      status > 1 ? 'Re-time' : get('sent') ? (state.rolling ? 'Sent' : 'Set here') : 'Signal',
    )
    label(
      $('stock'),
      twin && status
        ? 'Blue ' + e.relativeMass().toFixed(2) + '×'
        : (twin ? '' : 'Paper ') + (get('paper') - get('spent')) + ' / ' + get('paper'),
    )
    label($('runBridge'), twin ? 'Run red' : 'Run train')
    label($('motion'), state.rolling ? 'Pause' : status > 1 ? 'Replay' : 'Play')
    label($('rate'), choices[rate] + '×')
    $('nextSite').hidden = !last
    label($('nextSite'), get('level') === 9 ? 'First' : get('level') === 4 ? 'Twin' : 'Next')
    $('bend').disabled = !get('firstBend')
    $('tear').disabled = !get('firstBreak')
    $('brief').classList.toggle('success', last)
    $('brief').classList.toggle('failure', status === 2)
    const [title, detail] = briefing()
    label($('headline'), title)
    label($('advice'), detail)
  }
  function launch(run = true) {
    if (!e.launch()) return
    blankSelection()
    state.rolling = run
    carry = 0
    tape.reset()
    signature = ''
    sync()
  }
  function signal() {
    if (!get('paired') || !get('status')) return
    if (get('status') > 1) {
      e.edit()
      e.schedule(-1)
      launch(false)
      return
    }
    if ($('signal').disabled) return
    if (e.retime(physics.tick)) {
      tape.reset()
      signature = ''
      dirty = true
      sync()
    }
  }
  function toggle() {
    if (get('status') === 0) {
      launch()
      return
    }
    if (get('status') > 1) e.seek(0)
    state.rolling = !state.rolling
    carry = 0
    sync()
  }
  function inspect(tick) {
    if (!get('status')) return
    state.rolling = false
    carry = 0
    dirty = true
    e.seek(Math.max(0, Math.min(get('recorded'), tick)))
    signature = ''
    sync()
  }
  function advance() {
    if (get('status') === 3) enter((get('level') + 1) % stationUI.names.length)
  }
  function frame(dt) {
    if (state.rolling) {
      carry += dt * physics.rate * choices[rate]
      while (carry >= 1 && get('status') === 1) {
        e.step()
        carry -= 1
      }
      if (get('status') > 1) {
        state.rolling = false
        if (get('status') === 3) {
          state.wonAt = app.time
          state.wins.add(get('level'))
          stationUI.refresh()
        }
      }
    }
    if (notice && app.time >= noteUntil) notice = ''
    sync()
  }
  function move(p) {
    if (get('status') !== 0) return
    dirty = true
    const x = p.x * app.scale,
      y = p.y * app.scale
    state.hoverBeam = stage.member(x, y)
    if (state.selected >= 0) selectTarget(x, y)
    app.c.style.cursor =
      state.hoverBeam >= 0 ? 'pointer' : state.selected >= 0 ? 'crosshair' : 'default'
  }
  function press(p) {
    if (get('status') !== 0) return
    move(p)
    if (state.hoverBeam >= 0) remove(state.hoverBeam)
    else {
      blankSelection()
      sync()
    }
  }
  function key(k, ev) {
    if (stationUI.openBook) return
    if (ev.target.matches('button')) {
      if (k === 'Enter') return
      if (k === 'Space') {
        ev.target.click()
        return
      }
    }
    if (k === 'Space') {
      toggle()
      return
    }
    if (k === 'KeyP') {
      stationUI.open()
      return
    }
    if (get('status') !== 0) {
      if (k === 'KeyS') signal()
      else if (k === 'KeyK' && get('paired') && get('worstTick')) inspect(get('worstTick'))
      else if (k === 'KeyR') revise()
      else if (k === 'KeyN') advance()
      else if (k === 'BracketLeft' || k === 'ArrowLeft') inspect(physics.tick - 1)
      else if (k === 'BracketRight' || k === 'ArrowRight') inspect(physics.tick + 1)
      else if (k === 'KeyB' && get('firstBend')) inspect(get('firstBend'))
      else if (k === 'KeyT' && get('firstBreak')) inspect(get('firstBreak'))
      return
    }
    if (k === 'Digit1' || k === 'Digit2') materialChoice(Number(k.at(-1)))
    else if (k === 'KeyZ' || k === 'Backspace') {
      ev.preventDefault()
      undoChange()
    } else if (k === 'Slash') $('guide').click()
    else if (k === 'Enter' && keyboard >= 0) pick(keyboard)
    else if (k.startsWith('Arrow')) {
      const step = k === 'ArrowRight' || k === 'ArrowDown' ? 1 : -1
      keyboard = keyboard < 0 ? 0 : (keyboard + step + get('nodes')) % get('nodes')
      sync()
    } else if (/^Key[A-M]$/.test(k)) pick(k.charCodeAt(3) - 65)
  }
  const action = (id, fn) => {
    $(id).onclick = () => {
      $(id).blur()
      fn()
    }
  }
  action('fold', () => materialChoice(1))
  action('ribbon', () => materialChoice(2))
  action('undoBeam', undoChange)
  action('guide', () => {
    blankSelection()
    state.guided = !state.guided
    sync()
  })
  action('twoTracks', () => {
    if (get('status')) return
    save()
    if (e.twin()) updateLayout()
  })
  action('signal', signal)
  action('peak', () => inspect(get('worstTick')))
  action('runBridge', launch)
  action('motion', toggle)
  action('rate', () => {
    rate = (rate + 1) % choices.length
    sync()
  })
  action('bend', () => inspect(get('firstBend')))
  action('tear', () => inspect(get('firstBreak')))
  action('revise', revise)
  action('nextSite', advance)
  $('tick').oninput = () => inspect(+$('tick').value)
  $('site').onchange = () => {
    $('site').blur()
    enter(+$('site').value)
  }
  enter(0)
  return {
    key,
    move,
    press,
    update: frame,
    result: () => (get('status') === 3 ? ['won'] : get('status') === 2 ? ['lost'] : null),
    draw(time) {
      // A paused inspection does not need a full-rate scenic redraw.
      if (!dirty && !state.rolling && (stage.quiet || time - lastPaint < 1 / 31)) return
      stage.draw(time, state)
      lastPaint = time
      dirty = false
    },
    reset() {
      enter(get('level'))
    },
    resize() {
      stage.resize()
      tape.reset()
      signature = ''
      sync()
    },
    pause(on) {
      app.extra.inert = app.bar.inert = on
      if (on) drag = null
    },
  }
}
