import { campaignBook } from '../campaign-map.mjs'
import {
  circle,
  gradient,
  glow,
  mono,
  rect,
  shape,
  surface,
  tau,
  title,
  saveCanvas,
} from '../paint.mjs'
const chapters = [
  'The lamp walk',
  'Joining colours',
  'Silver forks',
  'Braided mirrors',
  'The last bell',
]
const titles = [
  'First light',
  'A bent stair',
  'The lantern',
  'Garden wall',
  'The acolyte',
  'Upper vault',
  'Chapel key',
  'Return path',
  'Long vigil',
  'The abbot’s desk',
  'Two voices',
  'The violet door',
  'Blown glass',
  'Ink and ember',
  'Evening blue',
  'Starwell',
  'Quiet waters',
  'The west choir',
  'Three candles',
  'Clear as day',
  'Twin bells',
  'North transept',
  'Salt and light',
  'The short road',
  'Silver echo',
  'Night flowers',
  'The third window',
  'Open wings',
  'Under the organ',
  'The last refrain',
  'A hidden room',
  'Double rose',
  'Clerestory',
  'The brass clasp',
  'Tied ribbons',
  'One heartbeat',
  'A late guest',
  'Sparrows',
  'Four parts',
  'The lantern book',
  'The clock tower',
  'Snow through glass',
  'The first peal',
  'Winter sun',
  'Moon altar',
  'Two seals',
  'Five shadows',
  'The last processional',
  'Rose of fire',
  'Abbey of light',
]
const panes = [
  ['#171331', '#433668', '#141a34', '#d2a866'],
  ['#102133', '#15546a', '#131b32', '#61d7cd'],
  ['#231139', '#553661', '#210f2a', '#fd9295'],
  ['#0f2030', '#2b4952', '#111932', '#93dfab'],
  ['#261632', '#52406e', '#161421', '#ffce58'],
]
const square = k => String.fromCharCode(65 + (k % 7)) + (1 + Math.floor(k / 7))
function seal(total, current) {
  const g = surface(880, 880)
  g.translate(440, 440)
  rect(g, -440, -440, 880, 880, gradient(g, 0, -440, 0, 440, '#211334', '#0e193c', '#151325'))
  for (const r of [402, 389, 357, 164, 151, 117]) circle(g, 0, 0, r, null, '#dabb80', r % 2 ? 7 : 2)
  for (let row = 0; row < 50; row++) {
    const color = panes[Math.floor(row / 10)][3],
      on = row < total
    g.save()
    g.rotate(((row + 0.5) * tau) / 50)
    shape(
      g,
      [
        [0, -162],
        [-13, -249],
        [-18, -315],
        [0, -356],
        [18, -315],
        [13, -249],
      ],
      on ? gradient(g, 0, -158, 0, -353, '#61457f', color, '#fffada') : '#272446',
      on ? '#fde2a4' : '#705674',
      2.4,
    )
    shape(
      g,
      [
        [0, -231],
        [-7, -298],
        [0, -327],
        [7, -298],
      ],
      on ? color : '#363553',
      '#141225',
      2,
    )
    if (current === row + 1) glow(g, 0, -373, 38, '#ffec99f5')
    circle(g, 0, -373, 8, on || current === row + 1 ? '#fffac7' : '#4a3957', '#c59b64', 1.6)
    g.restore()
  }
  for (let i = 0; i < 10; i++) {
    g.rotate(tau / 10)
    shape(
      g,
      [
        [0, -399],
        [-10, -364],
        [0, -326],
        [10, -364],
      ],
      '#e4b263',
      '#302133',
      3,
    )
    shape(
      g,
      [
        [0, -164],
        [-13, -133],
        [0, -102],
        [13, -133],
      ],
      '#b16e78',
      '#fbd790',
      3,
    )
  }
  title(g, String(total), 0, -20, 91, '#ffeaaf', 'center')
  mono(g, 'OF 50', 0, 48, 25, '#f5dbad', 'center')
  return g.canvas
}
export function cantor(app, { backdrop, boardArt, colors, labels }) {
  const { e, a, get, g, $, extra, bar } = app
  document.body.classList.add('cantor')
  extra.innerHTML = `<div id="mirrorGrid" role="group" aria-label="Mirrors and dials"></div>
 <div id="songbook">
  <button id="folioMap" aria-label="Chamber map"><span></span><b></b></button>
  <button id="roseGlass" aria-label="Open your rose window and instructions"></button>
  <span id="tileCounter"></span>
 </div>
 <div id="timeGuide" class="choir"><b id="arrivalTitle"></b><span id="arrivalTimes"></span><p id="timeHelp" role="status"></p></div>`
  bar.innerHTML = `<button id="undo">Undo</button><button id="clue">Hint</button><button id="single">Beat +1</button><button id="glassSpeed" title="Playback speed">1×</button><button id="pulse">Send light</button>`
  const info = document.createElement('dialog')
  info.id = 'cantorGuide'
  info.innerHTML = `<div><h2>Rose window</h2><button id="roseClose">Done</button></div><div id="roseLarge"></div><button id="saveSeal">Save rose PNG</button><p>Each chamber fills one jewel. Practice rooms leave your window untouched.</p><p>Turn a mirror to bend a ray. Reach the flower marked A with its exact colours. A striped mirror also sends a copy straight on. Every branch needs a destination.</p><p>Each square costs one beat and a reflection adds one. Tap a + dial to hold a passing beam for up to five beats. It cycles back to zero. Match arrivals. In the clock tower aim for the printed beat.</p><p>Two mirrors with the same engraved ring turn together. Use the arrow keys to select, Space to turn and B for one beat.</p>`
  info.addEventListener('keydown', ev => ev.stopPropagation())
  document.body.append(info)
  const book = campaignBook(app, {
    chapters,
    titles,
    noun: 'Chamber',
    stamps: 'panes restored',
    open,
  })
  const buttons = [],
    speeds = [1, 2, 4, 0.5]
  let speed = 0,
    steps = [],
    folioSeal = null,
    selected = -1,
    focus = false,
    turnTime = 0,
    turnIndex = -1,
    highlight = 0,
    bg = null,
    x = 0,
    y = 0,
    s = 1
  const stamp = () => book.save(steps.slice())
  function open(n, saved) {
    e.openFolio(n)
    steps = []
    bg = null
    selected = -1
    focus = false
    highlight = 0
    turnIndex = -1
    if (
      Array.isArray(saved) &&
      saved.length <= 1024 &&
      saved.every(k => Number.isInteger(k) && k >= 0 && k < 49)
    ) {
      for (const k of saved) if (e.turnTile(k)) steps.push(k)
    }
    $('folioMap').firstElementChild.textContent = book.label + ' ▾'
    $('folioMap').lastElementChild.textContent = book.title
    document.body.style.setProperty('--facet', panes[Math.floor((n - 1) / 10)][3])
    showSeal()
    sync()
  }
  function showSeal() {
    folioSeal = seal(book.done, book.current)
    $('roseGlass').replaceChildren(folioSeal)
    $('roseGlass').title = book.done + ' panes restored · see the rose and instructions'
  }
  $('roseGlass').onclick = () => {
    $('roseLarge').replaceChildren(seal(book.done, book.current))
    info.showModal()
  }
  $('saveSeal').onclick = () => saveCanvas(folioSeal, 'prism-abbey-rose-' + book.done)
  $('roseClose').onclick = () => info.close()
  $('folioMap').onclick = () => book.map()
  function turn(k) {
    if (get('complete') || !e.turnTile(k)) return
    turnTime = app.time
    turnIndex = k
    highlight = 0
    steps.push(k)
    if (steps.length > 1024) {
      // Full revolutions cancel. Keep an equivalent position for the draft.
      const counts = new Map()
      const last = steps.splice(-256)
      for (const j of steps)
        counts.set(j, ((counts.get(j) ?? 0) + 1) % (a['tile.kind'][j] === 5 ? 6 : 2))
      steps = Array.from(counts, ([j, count]) => Array(count).fill(j))
        .flat()
        .concat(last)
    }
    stamp()
    sync()
  }
  function commit() {
    if (get('complete')) {
      book.finish()
      showSeal()
    }
    sync()
  }
  function help() {
    if (get('complete'))
      return book.practice ? 'Practice complete. No stamp needed.' : 'A new pane glows in the rose.'
    if (get('firing'))
      return get('examining')
        ? 'Paused on the beat. Step or continue.'
        : 'Watch the pulses cross the glass.'
    if (highlight > 0)
      return (
        'Turn the glowing ' +
        (a['tile.kind'][get('cursor')] === 5 ? 'dial' : 'mirror') +
        ' at ' +
        square(get('cursor')) +
        '.'
      )
    if (get('aligned')) return 'The rays meet. Send the light.'
    const target = get('strike')
    if (get('ready')) {
      if (target) return 'Set every arrival to beat ' + target + '. Tap + to change a delay.'
      return 'Delay the earliest ray by ' + (get('latest') - get('earliest')) + '. Tap its + dial.'
    }
    if (book.current === 1) return 'Tap the brass mirror. Aim green at flower A.'
    if (book.current <= 10) return 'Reflect the beam into the matching flower.'
    if (book.current <= 20) return 'Mix the listed colours in flower A. Match their arrival beats.'
    if (get('folio') < 34) return 'A striped mirror splits the light. Keep every branch on course.'
    return (
      'Matching rings turn in pairs. Reach every flower' +
      (target ? ' on beat ' + target : ' together') +
      '.'
    )
  }
  function sync() {
    const won = !!get('complete'),
      live = !!get('firing'),
      ready = !!get('ready')
    $('undo').textContent = live ? 'Stop' : 'Undo'
    $('undo').disabled = won || (!live && !get('retained'))
    $('clue').disabled = live || won || !!get('aligned')
    $('single').disabled = !ready || won
    $('pulse').disabled = !ready || (live && !get('examining'))
    $('pulse').textContent = won
      ? book.current === 50
        ? 'Rose window'
        : 'Next room'
      : get('examining')
        ? 'Resume'
        : 'Send light'
    $('pulse').classList.toggle('action', !!get('aligned'))
    $('tileCounter').textContent = 'Turns ' + get('moves') + ' · par ' + get('perfect')
    const figures = []
    const end = Math.max(1, get('latest'), get('strike'))
    for (let j = 0; j < get('voices'); j++) {
      const hue = a['voice.hue'][j],
        p = a['voice.pane'][j],
        at = a['voice.time'][j],
        id = String.fromCharCode(64 + a['tone.letter'][p])
      figures.push(
        `<span class="voice" style="--hue:${colors[hue]};--reach:${Math.max(at, 0) / end}"><b>${id}·${labels[hue]}</b><i></i><strong>${at < 0 ? '–' : at}</strong></span>`,
      )
    }
    $('arrivalTimes').innerHTML = figures.join('')
    $('arrivalTitle').textContent = won
      ? 'In harmony'
      : live
        ? 'Beat ' + Math.floor(get('beat')) + ' / ' + get('latest')
        : get('strike')
          ? 'Strike · ' + get('strike')
          : 'Arrival beats'
    $('timeHelp').textContent = help()
    for (const [k, btn] of buttons.entries()) {
      const kind = a['tile.kind'][k]
      btn.hidden = ![1, 2, 5].includes(kind)
      btn.disabled = won || live
      if (btn.hidden) continue
      const twin = a.twin[k]
      btn.title =
        (kind === 5 ? 'Delay +' + a['tile.delay'][k] : kind === 1 ? 'Mirror' : 'Splitter') +
        ' · ' +
        square(k) +
        (twin >= 0 ? ' · coupled to ' + square(twin) : '')
      btn.setAttribute('aria-label', btn.title)
    }
  }
  for (let k = 0; k < 49; k++) {
    const cell = document.createElement('button')
    cell.id = 'tile-' + square(k)
    cell.style.gridColumn = String(1 + (k % 7))
    cell.style.gridRow = String(1 + Math.floor(k / 7))
    cell.onpointerenter = cell.onfocus = () => {
      selected = k
    }
    cell.onpointerleave = cell.onblur = () => {
      selected = -1
    }
    cell.onclick = () => {
      focus = false
      turn(k)
    }
    buttons.push(cell)
    $('mirrorGrid').append(cell)
  }
  $('undo').onclick = () => {
    if (get('firing')) e.stopLight()
    else if (get('retained')) {
      e.undoTile()
      steps.pop()
      stamp()
    }
    highlight = 0
    sync()
  }
  $('clue').onclick = () => {
    if (e.clue() < 0) return
    highlight = 3
    focus = true
    sync()
  }
  $('single').onclick = () => {
    if (e.nextBeat()) commit()
  }
  $('pulse').onclick = () => {
    if (get('complete')) {
      if (book.current === 50) $('roseGlass').click()
      else book.next()
    } else if (e.sendLight()) sync()
  }
  $('glassSpeed').onclick = () => {
    speed = (speed + 1) % speeds.length
    $('glassSpeed').textContent = speeds[speed] + '×'
  }
  function update(dt) {
    if (info.open || book.shown) return
    if (highlight > 0 && (highlight -= dt) <= 0) $('timeHelp').textContent = help()
    if (!get('firing') || get('examining')) return
    let beat = Math.floor(get('beat'))
    e.advanceLight(dt * speeds[speed])
    if (!get('firing')) commit()
    else if (Math.floor(get('beat')) !== beat)
      $('arrivalTitle').textContent = 'Beat ' + Math.floor(get('beat')) + ' / ' + get('latest')
  }
  function draw(t) {
    if (!bg) {
      const phone = app.px < 610 && app.py > app.px * 0.81
      const { px, py, scale } = app
      const size = phone ? Math.min(px - 29, py - 171) : Math.min(py - 37, px * 0.523)
      const left = (px - size) * 0.5,
        top = (py - size) * 0.5 - (phone ? 8 : 0)
      s = size / (scale * 7)
      x = left / scale
      y = top / scale
      bg = backdrop(app, x, y, s, panes[Math.floor((book.current - 1) / 10)].slice(0, 3))
      const grid = $('mirrorGrid')
      Object.assign(grid.style, {
        top: top + 'px',
        left: left + 'px',
        width: size + 'px',
        height: size + 'px',
      })
      document.body.classList.toggle('pocket', phone)
      const right = $('timeGuide'),
        leftSide = $('songbook')
      for (const side of [right, leftSide]) {
        side.classList.toggle('stacked', phone)
        side.style.width = (phone ? px - 12 : left - 26) + 'px'
        side.style.left = (phone ? px / 2 : side === right ? px - left / 2 : left / 2) + 'px'
        side.style.top =
          (phone ? (side === right ? py - (py - top - size) * 0.5 : top * 0.5) : py / 2) + 'px'
      }
    }
    g.drawImage(bg, 0, 0, app.w, app.h)
    boardArt(app, { s, x, y, t, turnIndex, turnTime, selected, focus, highlight })
    $('timeGuide').style.setProperty(
      '--play',
      get('beat') / Math.max(1, get('latest'), get('strike')),
    )
  }
  book.start()
  return {
    update,
    draw,
    resize() {
      bg = null
    },
    key(k, ev) {
      if (info.open || book.shown) return
      if (k === 'Space' && ev.target.closest('button')) {
        ev.target.click()
        return
      }
      if (k === 'KeyB') $('single').click()
      if (k === 'KeyM') book.map()
      if (k === 'KeyH') $('clue').click()
      if (k.startsWith('Arrow')) {
        e.cycleTile(/Right|Down/.test(k) ? 1 : -1)
        focus = true
      }
      if (k === 'Space') turn(get('cursor'))
    },
    reset() {
      book.save(null)
      open(book.current, null)
    },
    pause(on) {
      extra.inert = bar.inert = on
    },
  }
}
