import { restoreDesign } from './commission.mjs'
import { instantiate } from '../../src/index.mjs'
import { campaignBook } from '../campaign-map.mjs'
import { theatre } from './theatre.mjs'
import { strip } from './station.mjs'
import { mailRun } from './haul.mjs'

const districts = [
  'The mill stream',
  'Suspended valley',
  'Junction county',
  'The paper truss',
  'Night freight',
]
const titles = [
  'The first pier',
  'Stone steps',
  'A shared load',
  'Twin footings',
  'The long arm',
  'Three pilings',
  'Deep channel',
  'Archipelago',
  'A narrow bank',
  'The broad ford',
  'Two ribbons',
  'The hanging bell',
  'Thread and twine',
  'The kite maker',
  'Blue silk',
  'Pines above',
  'A single thread',
  'The four towers',
  'Toll bells',
  'Open sky',
  'Brass and silk',
  'Under the wires',
  'An uneven shore',
  'The bridle',
  'The short roll',
  'First meeting',
  'Passing bells',
  'The second line',
  'Blue express',
  'At the junction',
  'Three triangles',
  'Lower chord',
  'Suspended end',
  'The centre span',
  'The lattice',
  'The mast',
  'Late mail',
  'High and low',
  'A long trestle',
  'Over the lake',
  'Northbound',
  'Heavy parcels',
  'The evening shift',
  'Coal for the mill',
  'Silent whistle',
  'Late departure',
  'The half-light',
  'A narrow margin',
  'Night crossing',
  'The last diagram',
]
const letter = k => String.fromCharCode(65 + k)
const stock = ['Remove', 'Fold', 'Ribbon']
const errors = [
  '',
  'Return to the drawing.',
  'Choose two points.',
  'Choose a material.',
  'Already joined.',
  'The rail already joins these points.',
  'Two fixed points need no support.',
  'Too far for one strip.',
  'Not enough paper. Remove a strip.',
  'The drawing is full.',
]
const damage = [
  '',
  'A deck segment tore.',
  'The red train fell.',
  'Time ran out.',
  'The blue train missed its signal.',
  'The blue train fell.',
]
const seconds = k => (k / 120).toFixed(2) + ' s'
const pressed = (button, value) => button.setAttribute('aria-pressed', String(!!value))
export function fieldBook(app) {
  const { $, vm, e, a, bar, extra, get } = app
  document.body.classList.add('crossing')
  extra.innerHTML = `<div id="contractHead">
 <button id="contractMap" aria-label="Choose a bridge site"><span></span><b></b></button>
 <div id="paperRoll"></div><button id="siteRules">Field notes</button>
 </div><div id="pegs"></div>
 <div id="paperNote"><b></b><small role="status"></small></div>`
  bar.innerHTML = `<div id="commissionBuild">
 <div id="paperTools">
  <button id="stiff">Fold · 2</button><button id="cable">Ribbon · 1</button>
  <button id="backBeam">Undo</button><button id="planHint">Hint</button><button id="inspectDeck">Zoom</button><button class="sendTrain" id="startTest">Run</button>
 </div>
 <div id="startLine">
  <button id="manualStart">Manual</button>
  <label for="blueTime">Blue</label>
  <input id="blueTime" type="range" min="0" max="420" step="60">
  <output id="signalValue"></output>
 </div>
 </div>
 <div id="commissionReview" hidden>
  <div id="inspectTools">
   <button id="revise">Edit</button><button id="inspectFail">Stress</button><button id="trafficSpeed" aria-label="Playback speed">1×</button>
   <button id="releaseBlue">Signal</button><button class="sendTrain" id="trafficPlay">Pause</button>
  </div>
  <div id="reviewFilm"><span id="frame"></span><div id="film"><canvas id="scope"></canvas><input id="tick" type="range" min="0" max="1" value="0" step="1" aria-label="Review crossing"></div></div>
 </div>`
  const guide = document.createElement('dialog')
  guide.id = 'ruleBoard'
  guide.innerHTML = `<header><h2>Field notes</h2><button id="closeSite">Done</button></header>
 <p id="siteSpec"></p><p id="trainSpec"></p>
 <p>Get every carriage across with the deck and every strip intact. Choose Fold or Ribbon and tap two letters. Dragging also works. Repeat a connection to remove it.</p>
 <ul><li>Squares are anchored. Round pins move under load.</li>
 <li>A fold costs two sheets and braces in both directions. A ribbon costs one and only works in tension.</li>
 <li>Support the rail from below with folds. Hang ribbons from above. Link the feet of neighbouring triangles to stop them spreading.</li>
 <li>Both trains load the same deck. Choose a delay for blue or select Manual and signal it during the run.</li>
 <li>Review the recording. Gold shows stress and teal shows sag. Red and blue bars show when each train bears on the deck.</li></ul>
 <p>Use A–P to join points, 1 or 2 to change material, Shift+H for a hint and Space to run or pause. Use the site name to open the map.</p>`
  guide.addEventListener('keydown', ev => ev.stopPropagation())
  document.body.append(guide)
  const line = mailRun(app)
  const map =
    line?.book ??
    campaignBook(app, {
      chapters: districts,
      titles,
      noun: 'Site',
      stamps: 'bridges open',
      open,
    })
  const site = () => (line ? line.again() : !!e.commission(map.current))
  if (line) {
    document.body.classList.add('mailRun')
    line.open = () => open(0, null)
  }
  const stage = theatre(app),
    tape = strip(app)
  const state = {
    kind: 1,
    selected: -1,
    target: -1,
    pointer: null,
    invalid: false,
    hoverBeam: -1,
    guide: null,
    rolling: false,
    wonAt: -5,
  }
  const pins = [],
    history = [],
    rates = [1, 2, 4, 8, 0.25]
  let carry = 0,
    rate = 0,
    drag = null,
    feedback = '',
    sealed = false,
    close = false,
    before = null,
    previousDelay = 0,
    dirty = true,
    painted = -1,
    last = ''
  const twin = () => !!get('paired')
  const status = () => get('status')
  const editing = () => status() === 0
  const physical = () => get('p2Tick')
  const ok = () => !!e.certified()
  const sketch = () => ({
    signal: get('signalAt'),
    parts: Array.from({ length: get('beams') }, (_, k) => [
      a['beam.a'][k],
      a['beam.b'][k],
      a['beam.kind'][k],
    ]),
  })
  function clear() {
    state.selected = state.target = state.hoverBeam = -1
    state.pointer = null
    state.invalid = false
    state.guide = null
    drag = null
    feedback = ''
    dirty = true
  }
  function restartEdit() {
    state.rolling = false
    state.wonAt = -5
    carry = 0
    last = ''
    clear()
    tape.reset()
    sync()
    resize()
  }
  function open(n, saved) {
    if (line) line.deal()
    else if (!restoreDesign(vm, n, saved)) e.commission(n)
    history.length = 0
    previousDelay = Math.max(0, get('signalAt'))
    state.kind = get('valley') === 1 ? 2 : 1
    close = false
    sealed = false
    if (!line) {
      $('contractMap').firstElementChild.textContent = map.label + ' ▾'
      $('contractMap').lastElementChild.textContent = map.title
    }
    restartEdit()
  }
  function resize() {
    if (!app.px || !app.py) return
    stage.resize(close && editing())
    if (editing()) updatePins()
    else {
      tape.reset()
      tape.draw()
    }
    dirty = true
  }
  function changed(old) {
    if (old) {
      history.push(old)
      if (history.length > 96) history.shift()
    }
    clear()
    sync()
    map.save(sketch())
  }
  function undo() {
    if (!editing() || !history.length) return
    restoreDesign(vm, map.current, history.pop(), site)
    changed()
  }
  function material(kind) {
    if (!editing()) return
    clear()
    state.kind = kind
    sync()
  }
  function connect(from, to) {
    if (!editing()) return
    const old = sketch(),
      why = e.check(from, to, state.kind)
    if (why === 4) {
      e.erase(e.find(from, to))
      changed(old)
    } else if (why > 0) {
      feedback = errors[why]
      sync()
    } else if (e.add(from, to, state.kind)) changed(old)
  }
  function pick(i) {
    if (!editing() || i < 0 || i >= get('nodes')) return
    if (state.selected < 0) {
      state.selected = i
      feedback = ''
      sync()
    } else if (i === state.selected) {
      clear()
      sync()
    } else connect(state.selected, i)
  }
  function setSchedule(at) {
    if (!editing()) return
    if (e.schedule(at)) {
      if (at >= 0) previousDelay = at
      clear()
      sync()
      map.save(sketch())
    }
  }
  function edit() {
    if (editing() || line?.over || (line && ok())) return
    sealed = false
    const draft = before ?? sketch()
    if (!restoreDesign(vm, map.current, draft, site)) site()
    restartEdit()
  }
  function launch() {
    if (!editing()) return
    before = sketch()
    if (!(line ? line.test() : e.loadTest())) return
    clear()
    carry = 0
    state.rolling = true
    tape.reset()
    sync()
    resize()
  }
  function action() {
    if (editing()) {
      launch()
      return
    }
    if (ok()) {
      map.next()
      return
    }
    if (status() !== 1) {
      edit()
      return
    }
    state.rolling = !state.rolling
    sync()
  }
  function inspect(tick) {
    if (editing()) return
    state.rolling = false
    carry = 0
    const to = Math.max(0, Math.min(get('recorded'), tick))
    if (line) {
      line.hold()
      line.seek(to)
    } else e.seek(to)
    feedback = ''
    sync()
  }
  function release() {
    if (
      twin() &&
      status() === 1 &&
      physical() <= get('window') &&
      !get('sent') &&
      !get('failure') &&
      e.retime(physical())
    ) {
      before.signal = physical()
      map.save(before)
      feedback = 'Blue leaves at ' + seconds(physical())
      tape.reset()
      sync()
    }
  }
  function hover(ev) {
    const r = app.c.getBoundingClientRect()
    return [ev.clientX - r.left, ev.clientY - r.top]
  }
  function pin(i) {
    const b = document.createElement('button')
    b.className = 'peg'
    b.id = 'peg-' + letter(i)
    const label = document.createElement('span')
    label.textContent = letter(i)
    b.append(label)
    b.onpointerdown = ev => {
      if (drag || ev.button !== 0 || !editing()) return
      ev.preventDefault()
      b.setPointerCapture(ev.pointerId)
      drag = { from: hover(ev), id: ev.pointerId, moved: false }
    }
    b.onpointermove = ev => {
      if (drag?.id !== ev.pointerId) return
      const [x, y] = hover(ev)
      if (!drag.moved && Math.hypot(x - drag.from[0], y - drag.from[1]) > 5) {
        drag.moved = true
        state.selected = i
        state.guide = null
        sync()
      }
      if (!drag.moved) return
      state.pointer = [x, y]
      state.target = stage.nearest(x, y)
      state.invalid = state.target >= 0 && e.check(i, state.target, state.kind) !== 0
      dirty = true
    }
    b.onpointerup = ev => {
      if (drag?.id !== ev.pointerId) return
      const gesture = drag
      drag = null
      if (gesture.moved) {
        const to = stage.nearest(...hover(ev))
        state.pointer = null
        state.target = -1
        if (to >= 0 && to !== i) connect(i, to)
        else {
          clear()
          sync()
        }
      } else pick(i)
    }
    b.onpointercancel = () => {
      clear()
      sync()
    }
    b.onclick = ev => {
      if (ev.detail === 0) pick(i)
    }
    $('pegs').append(b)
    return b
  }
  function updatePins() {
    if (!stage.layout) return
    while (pins.length < get('nodes')) pins.push(pin(pins.length))
    const unit = stage.layout.unit
    for (const [i, p] of pins.entries()) {
      p.hidden = i >= get('nodes')
      if (p.hidden) continue
      const [x, y] = stage.peg(i)
      p.style.left = x + 'px'
      p.style.top = y + 'px'
      p.style.setProperty('--diameter', Math.min(38, Math.max(18, unit * 0.68)) + 'px')
      p.style.setProperty('--reach', Math.min(50, Math.max(20, unit * 0.957)) + 'px')
      const why = state.selected < 0 ? 0 : e.check(state.selected, i, state.kind)
      p.classList.toggle('available', state.selected >= 0 && !why)
      p.classList.toggle('remove', why === 4)
      p.classList.toggle('blocked', state.selected !== i && why !== 0 && why !== 4)
      p.classList.toggle('pinned', !!a['peg.fixed'][i])
      p.classList.toggle('prompt', !!state.guide && [state.guide.from, state.guide.to].includes(i))
      pressed(p, state.selected === i)
      p.setAttribute(
        'aria-label',
        letter(i) +
          ' · ' +
          (a['peg.fixed'][i] ? 'fixed anchor' : i <= get('spans') ? 'rail' : 'joint'),
      )
    }
  }
  function hint() {
    map.slip()
    if (!editing()) return
    clear()
    const at = e.hint()
    if (line && at >= 0) line.hint()
    const remove = j => {
      state.guide = { from: a['beam.a'][j], to: a['beam.b'][j], kind: 0, remove: true }
    }
    if (at >= 0) {
      const from = a['sketch.a'][at],
        to = a['sketch.b'][at],
        kind = a['sketch.kind'][at]
      const existing = e.find(from, to)
      if (existing >= 0) remove(existing)
      else if (e.cost(kind) > get('paper') - get('spent')) {
        for (let i = 0; i < get('beams'); i++) {
          let useful = false
          for (let j = 0; j < get('suggestions'); j++)
            if (
              e.find(a['sketch.a'][j], a['sketch.b'][j]) === i &&
              a['sketch.kind'][j] === a['beam.kind'][i]
            )
              useful = true
          if (!useful) {
            remove(i)
            break
          }
        }
      } else {
        state.kind = kind
        state.guide = { from, to, kind, remove: false }
      }
      const p = state.guide
      if (p)
        feedback =
          stock[p.kind] + ' · ' + letter(p.from) + ' to ' + letter(p.to) + '. Tap both pins.'
    } else if (!twin()) feedback = 'Your structure is complete. Run the train.'
    else {
      const probe = instantiate(vm.module),
        shape = sketch()
      feedback = 'Try changing the load path.'
      for (let t = 0; t <= get('window'); t += 60) {
        restoreDesign(probe, map.current, shape)
        if (probe.exports.dispatchTrial(t)) {
          feedback = 'This design carries blue at ' + seconds(t) + '.'
          break
        }
      }
    }
    sync()
  }
  function showRules() {
    $('siteSpec').textContent =
      map.chapter +
      ' · ' +
      get('spans') +
      ' spans. Each strip can reach ' +
      get('reach').toFixed(2) +
      ' tiles. Your roll has ' +
      get('paper') +
      ' sheets.'
    $('trainSpec').textContent = twin()
      ? 'Blue weighs ' +
        e.relativeMass().toFixed(2) +
        '× red. Signal by ' +
        seconds(get('window')) +
        '.'
      : get('cars') === 1
        ? 'Bring the engine across.'
        : 'Bring both cars across.'
    guide.showModal()
  }
  function describe() {
    if (feedback) return feedback
    if (line && editing() && !get('beams') && state.selected < 0) return line.opening
    if (editing()) {
      if (state.selected >= 0)
        return 'From ' + letter(state.selected) + '. Green to join, red to remove.'
      if (!get('beams') && map.current === 1) return 'Choose Fold. Join B to E, then C to E.'
      if (get('spent') === get('paper')) return 'Out of paper. Test the deck or undo a strip.'
      if (get('valley') === 1) return 'Hang the rail from above. Ribbons only pull.'
      if (get('valley') === 3 || get('nodes') > 11)
        return 'Fold triangles under the rail. Tie their feet with ribbons.'
      if (twin()) return 'Time the blue train to keep the shared deck intact.'
      return 'Fold below a rail, hang a ribbon from above.'
    }
    if (ok())
      return (
        (twin() ? 'Both trains crossed. ' : 'All wheels crossed. ') +
        (map.practice ? 'Practice only.' : 'Bridge open.')
      )
    if (status() === 2 || get('failure'))
      return damage[get('reason')] || 'Inspect the broken joint.'
    if (status() === 3) return 'A strip tore. Every brace must survive.'
    if (!state.rolling) return 'Slide through the crossing or resume.'
    if (twin() && !get('sent'))
      return get('signalAt') < 0
        ? 'Signal within ' + seconds(e.lastCall()) + '.'
        : 'Blue leaves at ' + seconds(get('signalAt')) + '.'
    return 'Sag ' + get('sag').toFixed(3) + ' · stress ' + Math.round(get('strain') * 100) + '%'
  }
  let broke = false
  function sync() {
    const draft = editing(),
      pair = twin(),
      good = ok(),
      done = status() > 1
    if (done && !good && !broke) map.slip()
    broke = done && !good
    if (line && done && !good && !sealed) {
      sealed = true
      feedback = damage[get('reason')] || (status() === 3 ? 'A strip tore.' : '')
      feedback += ' ' + line.settle(false)
    }
    if (good && !sealed) {
      map.finish()
      if (line) feedback = line.settle(true)
      sealed = true
      state.wonAt = app.time
    }
    if (line) {
      $('contractMap').firstElementChild.textContent = map.label
      $('contractMap').lastElementChild.textContent = map.title
    }
    $('pegs').hidden = $('commissionBuild').hidden = !draft
    $('commissionReview').hidden = draft
    $('paperRoll').textContent = draft
      ? line
        ? line.paper
        : 'Paper ' + (get('paper') - get('spent')) + ' / ' + get('paper')
      : 'Peak sag ' + get('peakSag').toFixed(3)
    $('paperNote').firstElementChild.textContent = draft
      ? pair
        ? 'Two trains · one deck'
        : 'Bring the train across'
      : good
        ? 'Inspection passed'
        : done
          ? 'Revise the bridge'
          : !state.rolling
            ? 'Review'
            : 'Load test'
    $('paperNote').lastElementChild.textContent = describe()
    $('paperNote').classList.toggle('failed', !!(done && !good))
    if (draft) {
      pressed($('stiff'), state.kind === 1)
      pressed($('cable'), state.kind === 2)
      $('backBeam').disabled = !history.length
      $('startLine').hidden = !pair
      $('blueTime').max = get('window')
      $('blueTime').value = Math.max(0, get('signalAt'))
      $('signalValue').textContent = get('signalAt') < 0 ? 'Live' : seconds(get('signalAt'))
      $('blueTime').disabled = get('signalAt') < 0
      pressed($('manualStart'), get('signalAt') < 0)
      $('inspectDeck').textContent = close ? 'Wide' : 'Zoom'
      updatePins()
    } else {
      $('trafficSpeed').textContent = rates[rate] + '×'
      $('trafficPlay').textContent = good
        ? map.current === 50
          ? 'Map'
          : 'Next'
        : done
          ? 'Rebuild'
          : state.rolling
            ? 'Pause'
            : 'Play'
      $('releaseBlue').hidden = !pair
      $('releaseBlue').disabled =
        done || !!get('sent') || !!get('failure') || physical() > get('window')
      $('inspectFail').disabled = !get('recorded')
      $('inspectFail').textContent = get('firstBreak')
        ? 'Tear'
        : get('firstBend')
          ? 'Bend'
          : 'Stress'
      tape.draw()
    }
    dirty = true
  }
  function focusEvent() {
    let at = get('firstBreak') || get('firstBend') || get('worstTick')
    if (!at) {
      let best = 0
      for (let j = 0; j <= get('recorded'); j++)
        if (a['trace.stress'][j] > best) {
          best = a['trace.stress'][j]
          at = j
        }
    }
    inspect(at)
  }
  $('contractMap').onclick = () => map.map()
  $('siteRules').onclick = showRules
  $('closeSite').onclick = () => guide.close()
  $('stiff').onclick = () => material(1)
  $('cable').onclick = () => material(2)
  $('backBeam').onclick = undo
  $('planHint').onclick = hint
  $('inspectDeck').onclick = () => {
    close = !close
    clear()
    sync()
    resize()
  }
  $('blueTime').oninput = () => setSchedule(+$('blueTime').value)
  $('manualStart').onclick = () => setSchedule(get('signalAt') < 0 ? previousDelay : -1)
  $('startTest').onclick = launch
  $('trafficPlay').onclick = action
  $('releaseBlue').onclick = release
  $('revise').onclick = edit
  $('inspectFail').onclick = focusEvent
  $('trafficSpeed').onclick = () => {
    rate = (rate + 1) % rates.length
    sync()
  }
  $('tick').oninput = () => inspect(+$('tick').value)
  function update(dt) {
    if (line && !guide.open && !line.busy) line.tick(dt)
    if (map.shown || guide.open || !state.rolling) return
    carry += dt * 120 * rates[rate]
    const ticks = Math.floor(carry)
    if (!ticks) return
    carry -= ticks
    e.serviceTicks(ticks)
    if (status() > 1) {
      state.rolling = false
      feedback = ''
    }
    if (feedback && get('sent')) feedback = ''
    if (Math.floor(physical() / 5) !== last || !state.rolling) {
      last = Math.floor(physical() / 5)
      sync()
    } else dirty = true
  }
  map.start()
  return {
    update,
    resize,
    draw(t) {
      const idle = !dirty && !state.rolling && t - state.wonAt > 2.5
      if (idle && (stage.quiet || t - painted < 1 / 31)) return
      stage.draw(t, state)
      painted = t
      dirty = false
    },
    reset() {
      if (line) {
        line.start()
        return
      }
      map.save(null)
      open(map.current, null)
    },
    pause(on) {
      extra.inert = bar.inert = on
      dirty = true
    },
    key(code, ev) {
      if (map.shown || guide.open || line?.busy) return
      if (code === 'Space') {
        if (ev.target.closest('button')) ev.target.click()
        else action()
        return
      }
      if (editing()) {
        if (code === 'KeyH' && ev.shiftKey) hint()
        else if (/^Key[A-P]$/.test(code)) pick(code.charCodeAt(3) - 65)
        if (code === 'Digit1') material(1)
        if (code === 'Digit2') material(2)
        if (code === 'Backspace') undo()
      } else if (code === 'KeyS') release()
    },
  }
}
