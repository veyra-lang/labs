import { enterCampaign } from '../campaign-map.mjs'
import { cantor } from './cantor.mjs'
import { fresco } from './fresco.mjs'
import { nightOffice } from './vespers.mjs'
import { Air, nave, shine } from './light.mjs'
import { runMode } from '../run.mjs'
import { Sparks } from '../juice.mjs'
import { tones } from '../tones.mjs'
import { passport } from '../passport.mjs'
import {
  circle,
  gradient,
  glow,
  line,
  mono,
  rect,
  rng,
  shape,
  surface,
  tau,
  title,
  txt,
  within,
  saveCanvas,
} from '../paint.mjs'
const gold = '#ecc981',
  white = '#ffefd2',
  slate = '#19233e'
const colors = [
  '#44526b',
  '#ff5e55',
  '#60f69a',
  '#ffde3d',
  '#549aff',
  '#fc77f4',
  '#4cf8ee',
  '#fff5dc',
]
const labels = ['', 'R', 'G', 'Y', 'B', 'M', 'C', 'W']
function rose(g, x, y, r, n, col, angle = 0) {
  g.save()
  g.translate(x, y)
  g.rotate(angle)
  circle(g, 0, 0, r, null, col, 1)
  for (let i = 0; i < n; i++) {
    g.rotate(tau / n)
    g.beginPath()
    g.moveTo(0, 0)
    g.bezierCurveTo(-0.39 * r, -0.32 * r, -0.14 * r, -r, 0, -r)
    g.bezierCurveTo(0.14 * r, -r, 0.39 * r, -0.32 * r, 0, 0)
    g.strokeStyle = col
    g.lineWidth = 0.85
    g.stroke()
  }
  g.restore()
}
const polygon = (x, y, r, n, angle = 0) =>
  Array.from({ length: n }, (_, i) => [
    x + r * Math.cos((i * tau) / n + angle),
    y + r * Math.sin((i * tau) / n + angle),
  ])
// The walls and windows stand behind a floor that is drawn on its own layer,
// so the shafts of light pass over the stone and under the brass.
function backdrop(app, x, y, s, palette) {
  const px = app.c.width / app.w
  const p = surface(app.c.width, app.c.height)
  p.scale(px, px)
  const rand = rng(501)
  const b = 7 * s
  p.shadowColor = '#02040dcc'
  p.shadowBlur = 34 * px
  rect(p, x - 19, y - 19, b + 38, b + 38, '#100f20')
  p.shadowBlur = 0
  for (const j of [16, 9, 3])
    rect(p, x - j, y - j, b + 2 * j, b + 2 * j, j === 3 ? '#1e2c47' : '#100f20', j, null)
  for (const j of [19, 16, 6])
    rect(
      p,
      x - j,
      y - j,
      b + 2 * j,
      b + 2 * j,
      null,
      j,
      j === 16 ? gold : '#a4875c',
      j === 16 ? 2 : 1,
    )
  const warm = palette?.[1] ?? '#354f86',
    deep = palette?.[2] ?? '#1a2347'
  for (let i = 0; i < 49; i++) {
    const u = x + (i % 7) * s,
      v = y + Math.floor(i / 7) * s
    const even = (i + Math.floor(i / 7)) % 2
    rect(p, u + 1, v + 1, s - 2, s - 2, gradient(p, u, v, u + s, v + s, warm, deep), 5)
    rect(p, u + 1, v + 1, s - 2, s - 2, even ? '#ffffff0f' : '#00000024', 5)
    for (let j = 0; j < 9; j++)
      circle(p, u + rand() * s, v + rand() * s, rand() * s * 0.05, '#ffffff0a')
    const cx = u + s / 2,
      cy = v + s / 2
    shape(p, polygon(cx, cy, s * 0.47, 4), even ? '#ffffff0d' : null, '#ffe6b429', 1.2)
    shape(p, polygon(cx, cy, s * 0.3, 8, tau / 16), null, '#ffe6b41c', 1)
    circle(p, cx, cy, s * 0.055, '#ffe6b440')
    rect(p, u + 2, v + 2, s - 4, 1.4, '#ffffff2e')
    rect(p, u + 2, v + 2, 1.4, s - 4, '#ffffff1c')
    rect(p, u + 2, v + s - 3.4, s - 4, 1.6, '#00000052')
  }
  for (let i = 0; i < 2; i++)
    for (let j = 0; j < 2; j++) {
      const u = x + i * b + (i ? 9 : -9),
        v = y + j * b + (j ? 9 : -9)
      shape(p, polygon(u, v, 16, 4), slate, gold, 2)
      circle(p, u, v, 3.8, gold)
    }
  return { floor: p.canvas, art: nave(app, { x, y, s, palette }) }
}
// Everything behind the pieces. A window that fills with colour lights the room.
function chapel(app, bg, air, t) {
  air.back(app, bg.art, t)
  app.g.drawImage(bg.floor, 0, 0, app.w, app.h)
}
// A quiet plate keeps the words readable in front of coloured glass.
function plate(g, cx, cy, w, h) {
  const grad = g.createRadialGradient(cx, cy, 0, cx, cy, 1)
  grad.addColorStop(0, '#0a0f24e8')
  grad.addColorStop(0.62, '#0a0f24bd')
  grad.addColorStop(1, '#0a0f2400')
  g.save()
  g.translate(cx, cy)
  g.scale(w, h)
  g.translate(-cx, -cy)
  g.fillStyle = grad
  g.fillRect(cx - 1, cy - 1, 2, 2)
  g.restore()
}
export default function make(app) {
  document.body.classList.add('glass')
  const kit = { backdrop, boardArt, chapel, plate, colors, labels, rose, gold }
  if (runMode()) return nightOffice(app, kit)
  if (enterCampaign(app)) return cantor(app, kit)
  const { g, e, a, get, $, extra } = app
  const names = [
    'Matins',
    'Crossing',
    'Magenta',
    'The fork',
    'White light',
    'Twins',
    'Three panes',
    'Choir',
    'Fresco',
    'Echo',
    'Arcade',
    'Triplet',
    'Duet',
    'Cascade',
    'Night choir',
  ]
  const roman = [
    'I',
    'II',
    'III',
    'IV',
    'V',
    'VI',
    'VII',
    'VIII',
    'IX',
    'X',
    'XI',
    'XII',
    'XIII',
    'XIV',
    'XV',
  ]
  extra.innerHTML = `
    <div id="mirrorGrid" role="group" aria-label="Mirror controls"></div>
    <p id="paneLesson" hidden></p>
    <button id="echoGate" type="button" hidden>Echo rooms · X–XV</button>
    <div id="timeGuide" hidden><b id="arrivalTitle"></b><span id="arrivalTimes" aria-label="Arrival times"></span><p id="timeHelp" role="status"></p></div>
    <dialog id="fresco" aria-labelledby="frescoTitle">
      <h2 id="frescoTitle"></h2>
      <div id="rosette"></div>
      <div class="frameActions"><button id="saveGlass">Save PNG</button><button id="closeGlass">Close</button><button id="newGlass" class="action"></button></div>
    </dialog>
  `

  const lesson = $('paneLesson'),
    gate = $('echoGate')
  gate.onclick = () => start(9)
  const cells = $('mirrorGrid'),
    panel = $('timeGuide'),
    picture = $('fresco')
  const board = []
  const colorNames = ['', 'Red', 'Green', '', 'Blue']
  let x,
    y,
    s,
    bg,
    selected = -1,
    highlight = 0,
    announced = false,
    turnTime = 0,
    turnIndex = -1,
    focus = false,
    litBefore = 0
  const air = new Air(),
    sparks = new Sparks(),
    bloom = new Float32Array(49)
  const level = app.select(
    'room',
    names.map((_, i) => [i, () => roman[i] + ' · ' + names[i]]),
    v => start(+v),
  )
  const undo = app.button('undo', 'Undo', () => {
    if (get('branched') && get('firing')) e.stopLight()
    else e.undoTile()
    focus = true
    sync()
  })
  const hint = app.button('clue', 'Hint', () => {
    e.clue()
    focus = true
    highlight = 2.4
    sync()
  })
  const fire = app.button('pulse', 'Send light', () => {
    if (e.sendLight()) sync()
  })
  const single = app.button('single', 'Step +1', () => {
    if (e.nextBeat()) sync()
  })
  single.title = 'Advance the light by one beat (B)'
  const next = app.button(
    'advance',
    '',
    () => {
      if (get('stage') === 8 || get('stage') === names.length - 1) showPicture()
      else start(get('stage') + 1)
    },
    'action',
  )
  level.setAttribute('aria-label', 'Chamber')

  function showPicture() {
    const count = get('cleared').toString(2).split('1').length - 1
    const canvas = fresco(get('stage'), get('cleared'), get('mastered'))
    const stage = get('stage')
    $('frescoTitle').textContent =
      count === names.length
        ? 'All fifteen chambers complete'
        : stage === 8 && (get('cleared') & 511) === 511
          ? 'All nine chambers complete · six echoes await'
          : get('branched')
            ? names[stage] + ' · together on beat ' + get('latest')
            : 'The pulses met'
    $('newGlass').textContent =
      stage === names.length - 1
        ? 'First chamber'
        : stage === 8
          ? 'Split the light'
          : 'Next · ' + names[stage + 1]
    $('rosette').replaceChildren(canvas)
    $('saveGlass').onclick = () => saveCanvas(canvas, 'prism-abbey-' + count)
    picture.showModal()
  }
  $('closeGlass').onclick = () => picture.close()
  $('newGlass').onclick = () => {
    picture.close()
    start((get('stage') + 1) % names.length)
  }
  window.addEventListener(
    'keydown',
    ev => {
      if (picture.open) ev.stopImmediatePropagation()
    },
    true,
  )
  for (let i = 0; i < 49; i++) {
    const cell = document.createElement('button')
    cell.type = 'button'
    cell.id = 'tile-' + String.fromCharCode(65 + (i % 7)) + (Math.floor(i / 7) + 1)
    cell.style.gridColumn = String((i % 7) + 1)
    cell.style.gridRow = String(Math.floor(i / 7) + 1)
    cell.onclick = () => {
      focus = false
      turn(i)
    }
    cell.onpointerenter = () => {
      selected = i
    }
    cell.onpointerleave = () => {
      selected = -1
    }
    cell.onfocus = () => {
      selected = i
    }
    cell.onblur = () => {
      selected = -1
    }
    cells.append(cell)
    board.push(cell)
  }
  const controls = app.hint('')
  function start(n) {
    e.enterRoom(n)
    controls.textContent = get('branched')
      ? 'Arrows to select · Space to turn · B to step'
      : 'Click a mirror to turn it. Arrow keys and Space also work.'
    bg = null
    $('message').hidden = true
    selected = -1
    focus = false
    highlight = 0
    turnIndex = -1
    level.value = String(n)
    announced = false
    litBefore = get('locked')
    bloom.fill(0)
    sparks.clear()
    sync()
  }
  const letters = ' ABCDE'
  function voices(won, active) {
    const ready = get('ready'),
      aligned = get('aligned'),
      first = get('earliest')
    const last = get('latest')
    const notes = []
    let early = ''
    for (let i = 0; i < get('voices'); i++) {
      const col = a['voice.hue'][i],
        time = a['voice.time'][i]
      const pane = letters[a['tone.letter'][a['voice.pane'][i]]]
      if (!early && time === first) early = pane + '·' + labels[col]
      const when = time < 0 ? '–' : time
      const mark = ready && !aligned && time === first ? ' early' : ''
      const name = pane + '·' + labels[col]
      notes.push(`<span class="voice${mark}" style="--hue:${colors[col]};--reach:${time > 0 ? time / last : 0}">
        <b>${name}</b><i aria-hidden="true"></i><strong>${when}</strong></span>`)
    }
    $('arrivalTimes').innerHTML = notes.join('')
    $('arrivalTitle').textContent = active
      ? 'Beat ' + Math.floor(get('beat')) + ' / ' + last
      : 'Arrival beats'
    $('timeHelp').textContent = won
      ? 'All branches arrived together.'
      : active
        ? get('examining')
          ? 'Step +1 to inspect. Run to finish.'
          : 'Watch the dials hold the light.'
        : !ready
          ? 'Guide every branch to a matching pane.'
          : aligned
            ? 'All beats match. Send the light.'
            : get('mismatch')
              ? early +
                ' came ' +
                (last - first) +
                (last - first === 1 ? ' beat' : ' beats') +
                ' early. Try a + dial.'
              : get('stage') === 13
                ? 'One + dial can delay two branches.'
                : 'Tap + to delay a branch. Match all beats.'
  }
  function sync() {
    const won = !!get('complete'),
      timed = !!get('timed'),
      active = !!get('firing')
    const stage = get('stage')
    const split = !!get('branched')
    panel.classList.toggle('choir', split)
    single.hidden = !split || won
    single.disabled = !get('ready')
    next.hidden = split && !won
    fire.textContent = split && get('examining') ? 'Run' : 'Send light'
    undo.textContent = split && active ? 'Stop' : 'Undo'
    hint.disabled = won || active || (timed && !!get('aligned'))
    undo.disabled = active ? !split : !get('retained')
    undo.title =
      split && active
        ? 'Stop the light and return to editing'
        : get('moves') > get('retained')
          ? 'The most recent 256 turns can be undone'
          : 'Undo the last turn'
    next.disabled = !won
    next.textContent = stage === 8 || stage === names.length - 1 ? 'Fresco' : 'Next pane'
    fire.hidden = !timed || won
    fire.disabled = !get('ready') || (active && !get('examining'))
    fire.classList.toggle('action', !!get('aligned'))
    lesson.textContent = won
      ? 'All panes lit. Open the next chamber.'
      : stage === 0
        ? 'Tap a mirror. Aim the beam at the red pane.'
        : stage === 1
          ? 'Match each beam to a pane of its colour.'
          : stage === 2 || stage === 4
            ? 'Mix the beams inside one pane.'
            : 'A split mirror reflects a copy of the beam.'
    panel.hidden = !timed
    if (split) voices(won, active)
    else if (timed) {
      $('arrivalTitle').textContent = 'Arrival beats'
      const channels = stage === 7 ? [1, 4] : [1, 2, 4]
      $('arrivalTimes').innerHTML = channels
        .map(
          i =>
            '<b style="color:' +
            colors[i] +
            '">' +
            labels[i] +
            ' ' +
            (a.arrival[i] < 0 ? '–' : a.arrival[i]) +
            '</b>',
        )
        .join('')
      $('timeHelp').textContent = won
        ? 'The pulses met.'
        : active
          ? 'The light is travelling…'
          : !get('ready')
            ? 'Aim the beams at one pane.'
            : get('aligned')
              ? 'Times match. Send the light.'
              : get('mismatch')
                ? 'They missed. Delay the earliest source.'
                : 'Tap a round source to delay it one beat.'
    }
    for (const [i, cell] of board.entries()) {
      const type = a['tile.kind'][i]
      const source = timed && !split && type === 3
      cell.hidden = !(type === 1 || type === 2 || source || type === 5)
      cell.disabled = active
      if (cell.hidden) continue
      const position = cell.id.slice(5)
      const name =
        type === 1
          ? 'Mirror'
          : type === 2
            ? 'Splitter'
            : type === 5
              ? 'Delay dial'
              : colorNames[a['tile.target'][i]]
      const action =
        source || type === 5
          ? 'Delay ' + a['tile.delay'][i] + ' of 5 · advance one beat, then wrap to 0'
          : 'Turn'
      const label = name + ' ' + position + ' · ' + action
      cell.setAttribute('aria-label', label)
      cell.title = label
    }
    const lit = get('locked')
    if (lit > litBefore && !timed) lightPane(app, a, { x, y, s }, sparks, lit)
    litBefore = lit
    if (!announced && won) {
      air.flash = 1
      tones.play('win')
      passport.report('glass', 'won', {
        mode: 'classic',
        stars: get('moves') <= get('perfect') && !get('help') ? 3 : get('help') ? 1 : 2,
      })
      if (timed) showPicture()
      else
        app.say(
          stage === 6
            ? 'Colours matched. Next, synchronise the pulses.'
            : 'All panes lit. Open the next chamber.',
        )
    }
    announced = won
  }
  function update(dt) {
    if (get('firing')) {
      const previous = Math.floor(get('beat'))
      e.advanceLight(dt)
      if (!get('firing')) sync()
      else if (get('branched') && Math.floor(get('beat')) !== previous)
        $('arrivalTitle').textContent = 'Beat ' + Math.floor(get('beat')) + ' / ' + get('latest')
    }
  }
  function turn(i) {
    if (e.turnTile(i)) {
      turnIndex = i
      turnTime = app.time
      tones.play('turn')
      if (get('moves') === 257) app.say('Keep playing. Undo retains the last 256 turns.', 2750)
      highlight = 0
      sync()
    }
  }
  function coords(p) {
    return within(p, x, y, s * 7, s * 7)
      ? Math.floor((p.x - x) / s) + Math.floor((p.y - y) / s) * 7
      : -1
  }
  function draw(t, dt) {
    const { w, h, phone } = app
    const split = !!get('branched')
    if (!bg) {
      s = phone
        ? Math.min((w - 52) / 7, (h - (split ? 204 : 174)) / 7)
        : Math.min((h - 62) / 7, (w - 520) / 7)
      x = w / 2 - 3.5 * s
      y = h / 2 - 3.5 * s - (phone && split ? 22 : 0)
      bg = backdrop(app, x, y, s)
      const px = app.scale
      cells.style.left = x * px + 'px'
      cells.style.top = y * px + 'px'
      cells.style.width = cells.style.height = 7 * s * px + 'px'
      lesson.style.top = (y + 7 * s + Math.min(101, y * 0.79)) * px + 'px'
      panel.classList.toggle('stacked', phone)
      panel.style.left = (phone ? w / 2 : w - x / 2) * px + 'px'
      panel.style.top = (phone ? y + 7 * s + (h - y - 7 * s) * 0.56 : h / 2) * px + 'px'
      panel.style.width = (phone ? w * 0.95 : x * 0.84) * px + 'px'
      const gateY = phone ? Math.max(22, (y - 206) * px) : (h / 2 + 217) * px
      gate.style.left = (phone ? w / 2 : w - x / 2) * px + 'px'
      gate.style.top = gateY + 'px'
      gate.style.maxWidth = (phone ? w : x - 24) * px + 'px'
    }
    air.step(dt, get('locked') / Math.max(1, get('required')))
    sparks.step(dt)
    chapel(app, bg, air, t)
    if (!phone) {
      plate(g, x / 2, h / 2 - 4, x * 0.52, h * 0.44)
      plate(g, w - x / 2, h / 2 + (get('timed') ? 0 : -8), x * 0.52, h * (get('timed') ? 0.3 : 0.4))
    }
    highlight -= dt
    const stage = get('stage'),
      cx = x / 2,
      moves = get('moves'),
      par = get('perfect')
    const timed = !!get('timed')
    const status = get('locked') + ' / ' + get('required') + (split ? ' colours' : ' panes')
    const line1 = 'Turns ' + moves + '   ·   par ' + par
    lesson.hidden = !phone || timed
    gate.hidden =
      stage !== 0 || moves !== 0 || (phone ? (y - 69) * app.scale < 43 : x * app.scale < 156)
    if (split) {
      const shown = get('firing') || get('mismatch') || get('complete')
      panel.style.setProperty('--play', shown ? get('beat') / get('latest') : 0)
    }
    if (phone) {
      plate(g, w / 2, y - 54, w * 0.46, 46)
      if (h - 7 * s > 280 && !timed && (gate.hidden || y * app.scale > 176))
        rose(g, w / 2, y - 119, 26, 8, gold, t * 0.04)
      const roomName = roman[stage] + '   ' + names[stage]
      const subtitle = get('firing')
        ? 'Beat ' + Math.floor(get('beat')) + ' / ' + get('latest')
        : line1
      title(g, roomName, w / 2, y - (split ? 65 : 61), 23, white, 'center')
      if (split) mono(g, subtitle, w / 2, y - 42, 15, gold, 'center')
      if (!timed)
        mono(
          g,
          line1 + '     ' + status,
          w / 2,
          y + 7 * s + Math.min(53, y * 0.51),
          14,
          gold,
          'center',
        )
    } else {
      rose(g, cx, h / 2 - 139, 55, 8, gold, t * 0.042)
      title(g, roman[stage], cx, h / 2 - 24, 28, gold, 'center')
      title(
        g,
        names[stage],
        cx,
        h / 2 + 23,
        Math.min(34, ((x - 52) / names[stage].length) * 1.52),
        white,
        'center',
      )
      const point = Math.min((x - 26) / (line1.length * 0.63), Math.max(14, 11 / app.scale))
      mono(g, line1, cx, h / 2 + 87, point, gold, 'center')
      mono(g, status, cx, h / 2 + 123, point, white, 'center')
      for (let j = 0; j < 9; j++)
        shape(
          g,
          polygon(cx + (j - 4) * 22, h / 2 + 177, 6, 4),
          (get('mastered') >> j) & 1 ? gold : (get('cleared') >> j) & 1 ? '#8f826b' : null,
          j === stage ? white : gold,
          1.3,
        )
      for (let j = 9; j < names.length; j++)
        shape(
          g,
          polygon(cx + (j - 11.5) * 22, h / 2 + 199, 6, 4),
          (get('mastered') >> j) & 1 ? gold : (get('cleared') >> j) & 1 ? '#8f826b' : null,
          j === stage ? white : gold,
          1.3,
        )
      if (!timed) {
        const intro =
          stage < 2
            ? ['Turn the mirrors.', 'Send each beam', 'to its own colour.']
            : stage === 2 || stage === 4
              ? ['Mix the beams', 'inside one pane.', 'Match its colour.']
              : ['A split mirror', 'passes a beam on', 'and reflects a copy.']
        const rx = w - cx
        for (let j = 0; j < 3; j++)
          title(g, intro[j], rx, h / 2 - 130 + 29 * j, Math.min(21, x / 15), white, 'center')
        for (const [j, color] of [1, 2, 4, 5, 7].entries()) {
          const u = rx - 69,
            v = h / 2 - 10 + j * 35
          circle(g, u, v, 7, colors[color])
          const mixing = ['R', 'G', 'B', 'R + B', 'R + G + B'][j]
          mono(g, mixing, u + 19, v, 14, gold)
        }
      }
    }
    boardArt(app, { x, y, s, t, selected, focus, highlight, turnIndex, turnTime, bloom, dt })
    sparks.draw(g)
    air.front(app, t)
  }
  start(0)
  return {
    draw,
    update,
    pause(on) {
      app.bar.inert = on
      cells.inert = on
      gate.inert = on
    },
    reset: () => start(get('stage')),
    resize() {
      bg = null
    },
    press(p) {
      focus = false
      turn(coords(p))
    },
    move(p) {
      selected = coords(p)
      app.c.style.cursor = selected >= 0 && !board[selected]?.hidden ? 'pointer' : ''
    },
    key(k, ev) {
      if (k === 'KeyB' && !single.hidden) single.click()
      if (ev?.target?.closest('#tools button')) {
        if (k === 'Space') ev.target.click()
        if (k === 'Space' || k === 'Enter') return
      }
      if (ev?.target?.closest('#mirrorGrid button')) {
        if (k === 'Space') ev.target.click()
        if (k === 'Space' || k === 'Enter') return
      }
      if (k === 'Space') turn(get('cursor'))
      if (k === 'Enter' && !next.disabled) next.click()
      if (k.startsWith('Arrow')) {
        e.cycleTile(/Right|Down/.test(k) ? 1 : -1)
        focus = true
      }
    },
  }
}

// Shards fly from a pane in its own colour, with a note that climbs per pane.
export function lightPane(app, a, { x, y, s }, sparks, lit, root = 60) {
  for (let i = 0; i < 49; i++) {
    if (a['tile.kind'][i] !== 4 || a['tile.received'][i] !== a['tile.target'][i]) continue
    const u = x + ((i % 7) + 0.5) * s,
      v = y + (0.5 + Math.floor(i / 7)) * s,
      hue = colors[a['tile.target'][i]]
    sparks.burst(u, v, {
      n: 20,
      speed: s * 3.1,
      size: s * 0.055,
      life: 0.9,
      colors: [hue, '#ffffff'],
      kind: 'glow',
      drag: 2.4,
    })
    sparks.burst(u, v, {
      n: 9,
      speed: s * 2.2,
      size: s * 0.09,
      life: 1.1,
      colors: [hue, gold],
      gravity: s * 3.4,
      kind: 'paper',
    })
  }
  tones.chain(2 * lit, { root })
  tones.chain(2 * lit + 2, { root, after: 0.06 })
}
const floorHue = new Uint8Array(49)
// The traditional gallery and the travelling choir draw the same optics.
// The diagram, the moving pulse and the recorded strike read the same edge.
// bloom holds how much light rests on each square. It fades in and out, so a
// turned mirror leaves an afterglow on the floor it no longer reaches.
function boardArt(
  app,
  { x, y, s, t, selected, focus, highlight, turnIndex, turnTime, bloom, dt = 0 },
) {
  const { g, a, get } = app
  const split = !!get('branched'),
    timed = !!get('timed'),
    letters = ' ABCDE'
  const cx0 = i => x + ((i % 7) + 0.5) * s,
    cy0 = i => y + (0.5 + Math.floor(i / 7)) * s
  const dirs = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ]
  if (bloom) {
    g.save()
    g.globalCompositeOperation = 'lighter'
    for (let i = 0; i < 49; i++) {
      const hue = a['tile.received'][i] || (a['tile.kind'][i] === 3 ? a['tile.target'][i] : 0)
      if (hue) floorHue[i] = hue
      bloom[i] += ((hue ? 1 : 0) - bloom[i]) * Math.min(1, dt * (hue ? 9 : 3.4))
      if (bloom[i] < 0.02) continue
      const breathe = 0.86 + 0.14 * Math.sin(t * 2.3 + i)
      shine(g, cx0(i), cy0(i), s * 1.02, colors[floorHue[i]], 0.38 * bloom[i] * breathe)
    }
    g.restore()
  }
  for (let k = 0; k < 196; k++) {
    const col = a.light[k]
    if (!col) continue
    const i = k >> 2,
      u = cx0(i),
      v = cy0(i),
      [dx, dy] = dirs[k & 3]
    let len = s
    if ((i % 7) + dx < 0 || (i % 7) + dx > 6 || v + dy * s < y || v + dy * s >= y + s * 7)
      len *= 0.46
    const pts = [
      [u, v],
      [u + dx * len, v + dy * len],
    ]
    const p = timed ? get('beat') - a.departure[k] : (t * 1.52 + k * 0.713) % 1
    if (split && get('firing')) g.globalAlpha = p < 0 ? 0.26 : p > 1 ? 0.58 : 1
    g.globalCompositeOperation = 'lighter'
    const pulse = 1 + 0.1 * Math.sin(t * 5.1 - (dx * u + dy * v) * 0.03)
    for (const [width, alpha] of [
      [0.42, '14'],
      [0.24, '2e'],
      [0.13, '5c'],
    ])
      line(g, pts, colors[col] + alpha, s * width * pulse)
    g.globalCompositeOperation = 'source-over'
    line(g, pts, colors[col], s * 0.058)
    line(g, pts, '#fffffff0', Math.max(1.4, s * 0.022))
    g.globalAlpha = 1
    if (!timed || (get('firing') && p >= 0 && p <= 1)) {
      if (timed) glow(g, u + dx * p * len, v + dy * p * len, s * 0.37, '#ffffaae8')
      circle(g, u + dx * p * len, v + dy * p * len, timed ? s * 0.115 : 2.4, '#ffffff')
      if (!timed) shine(g, u + dx * p * len, v + dy * p * len, s * 0.16, colors[col], 0.9)
    }
  }
  for (let i = 0; i < 49; i++) {
    const kind = a['tile.kind'][i]
    if (!kind) continue
    const u = cx0(i),
      v = cy0(i),
      way = a['tile.way'][i],
      col = a['tile.target'][i]
    const active = col && a['tile.received'][i] === col && (!timed || kind === 3 || get('complete'))
    g.save()
    g.translate(u, v)
    g.scale(s / 82, s / 82)
    if (kind < 3) {
      if (selected === i || (focus && i === get('cursor'))) {
        circle(g, 0, 0, 37, '#d5a8562b', highlight > 0 && i === get('cursor') ? '#fff' : gold, 2.7)
        if (highlight > 0) glow(g, 0, 0, 61, '#ffeeabcd')
      }
      circle(g, 0, 0, 30, '#1b2439ac', '#c3a773', 1.3)
      if (get('folio') > 0 && a.crest[i]) {
        const pair = a.crest[i],
          tint = pair === 1 ? '#7debd4' : '#ff9bca'
        circle(g, 0, 0, 34, null, tint, 3.8)
        circle(g, 27, -26, 13, tint, slate, 1.67)
        mono(g, pair === 1 ? 'I' : 'II', 27, -26, 16, slate, 'center')
      }
      for (let j = 0; j < 8; j++) {
        g.rotate(tau / 8)
        circle(g, 0, -30, 2, gold)
      }
      let angle = ((way ? -1 : 1) * tau) / 8
      if (turnIndex === i)
        angle -= ((Math.sign(angle) * tau) / 4) * (1 - Math.min(1, (t - turnTime) / 0.146))
      g.rotate(angle)
      rect(
        g,
        -36,
        -6,
        72,
        12,
        gradient(g, 0, -6, 0, 6, '#76b2c7', '#f7fcfc', '#477d97'),
        4,
        gold,
        1,
      )
      if (kind === 2)
        line(
          g,
          [
            [-30, 0],
            [30, 0],
          ],
          slate,
          3.2,
        )
      for (let j of [-35, 35]) circle(g, j, 0, 5, gold, slate, 1.6)
    } else if (kind === 5) {
      const delay = a['tile.delay'][i]
      const held = a['tone.held'][i]
      const elapsed = get('beat') - held
      const holding = get('firing') && held >= 0 && elapsed >= 0 && elapsed < delay
      const lit = selected === i || (focus && i === get('cursor'))
      const ink = holding ? white : colors[a['tile.received'][i]] || gold
      if (holding || (lit && highlight > 0)) glow(g, 0, 0, 58, '#fff0bcee')
      circle(g, 0, 0, 33, '#0f182d', lit ? white : gold, lit ? 4 : 1.6)
      circle(g, 0, 0, 24, holding ? white : '#293554', ink, 2)
      for (let j = 0; j < 6; j++) {
        const angle = (j * tau) / 6 - tau / 4
        const a0 = Math.cos(angle),
          b0 = Math.sin(angle)
        const count = holding ? Math.ceil(delay - elapsed) : delay
        circle(g, a0 * 28, b0 * 28, j < count ? 4 : 1.8, j < count ? '#ffe4a0' : '#82786b')
      }
      mono(
        g,
        holding ? Math.ceil(delay - elapsed) : '+' + delay,
        0,
        0,
        23,
        holding ? slate : white,
        'center',
      )
    } else {
      const flashed = split && kind === 4 && a['tone.flashed'][i]
      if (flashed) glow(g, 0, 0, 58, colors[flashed] + 'db')
      if (kind === 3 || active) glow(g, 0, 0, 58, colors[col] + '9d')
      if (kind === 3) {
        g.rotate((tau * way) / 4)
        shape(
          g,
          [
            [39, 0],
            [20, -12],
            [20, 12],
          ],
          colors[col],
        )
        circle(g, 0, 0, 26, colors[col], gold, 2)
        g.rotate((-tau * way) / 4)
        mono(g, labels[col], 0, timed && !split ? -6 : 0, 18, slate, 'center')
        if (timed && !split) {
          mono(g, '+' + a['tile.delay'][i], 0, 11, 15, slate, 'center')
          if (selected === i || (focus && i === get('cursor'))) circle(g, 0, 0, 34, null, white, 3)
        }
      } else {
        shape(g, polygon(0, 0, 36, 8, tau / 16), slate, gold, 2)
        for (let j = 0; j < 8; j++) {
          g.rotate(tau / 8)
          shape(
            g,
            [
              [0, -12],
              [6, -23],
              [0, -30],
              [-6, -23],
            ],
            colors[col] + (active ? 'ff' : '87'),
          )
        }
        const lit = flashed || (active && col)
        circle(g, 0, 0, split ? 18 : 15, lit ? colors[lit] : slate, colors[col], 1.6)
        mono(
          g,
          split ? letters[a['tone.letter'][i]] : labels[col],
          0,
          0,
          split ? 22 : 15,
          lit ? slate : split ? white : colors[col],
          'center',
        )
      }
    }
    g.restore()
  }
  // A pulse can be exactly on a dial or a mirror in beat-by-beat mode.
  // Mark its position above the brasswork without hiding the delay number.
  if (split && get('firing')) {
    for (let k = 0; k < 196; k++) {
      const d = a.departure[k]
      if (d < 0) continue
      const elapsed = get('beat') - d
      if (elapsed < 0 || elapsed > 1) continue
      const [dx, dy] = dirs[k & 3]
      const i = k >> 2
      const cell = elapsed < 0.5 ? i : i + dx + dy * 7
      if (!a['tile.kind'][cell]) continue
      const u = cx0(cell),
        v = cy0(cell)
      const pulse = 1 - 2 * Math.min(elapsed, 1 - elapsed)
      g.globalAlpha = pulse
      circle(g, u, v, s * 0.45, null, colors[a.light[k]], s * 0.074)
      circle(g, u, v, s * 0.45, null, white, s * 0.036)
      g.globalAlpha = 1
    }
  }
}
