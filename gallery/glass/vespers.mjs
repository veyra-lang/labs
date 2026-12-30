// The night office. The daily window is one board for everyone on that day,
// scored by turns. Vespers is a three-minute clock that solved windows refill.
import { circle, line, mono, title, tau, within } from '../paint.mjs'
import { Floats, Sparks, chase, ease } from '../juice.mjs'
import { runFrame, runMode } from '../run.mjs'
import { tones } from '../tones.mjs'
import { passport } from '../passport.mjs'
import { Air } from './light.mjs'

// Seconds a solved window gives back. A shortest solution earns a little more,
// and late windows give less, so every run ends.
export const reward = (rank, exact, solved = 0) =>
  Math.max(2, 5 + 2 * rank + (exact ? 4 : 0) - Math.max(0, solved - 14))
export const rankFor = solved => Math.min(7, 1 + Math.floor(solved / 2))
export const vespersMarks = [6, 11, 17]
export const clock = 150
const skipCost = 12

// Seeds for the windows of one run, from the run seed.
export const windowSeed = (seed, n) => (seed + Math.imul(n + 1, 40503)) & 0x7fffffff || 1

export function nightOffice(app, { backdrop, boardArt, chapel, plate, colors, gold, rose }) {
  const { g, e, a, get, $ } = app
  const daily = runMode() === 'daily'
  const palettes = [
    ['#1b1f47', '#354f86', '#1a2347', '#ffc771'],
    ['#10323b', '#2c6470', '#123038', '#7debd4'],
    ['#351a3e', '#6b3a72', '#321c46', '#ff9bca'],
    ['#3a1d22', '#7a4338', '#351c2b', '#ffb06b'],
  ]
  let x = 0,
    y = 0,
    s = 80,
    bg = null,
    selected = -1,
    focus = false,
    highlight = 0,
    turnIndex = -1,
    turnTime = 0,
    lit = 0,
    asked = false,
    over = false,
    left = clock,
    shown = clock,
    solved = 0,
    exact = 0,
    chain = 0,
    wait = 0,
    iris = 0,
    rank = 1,
    best = 0,
    run
  const air = new Air(120),
    sparks = new Sparks(520),
    floats = new Floats('700 1px Title'),
    bloom = new Float32Array(49)
  run = runFrame(app, {
    mode: daily ? 'daily' : 'rush',
    unit: 'windows',
    low: daily,
    words: n =>
      daily ? n + (n === 1 ? ' turn' : ' turns') : n + (n === 1 ? ' window' : ' windows') + ' lit',
    mark: n => (daily ? (n > 900 ? 'solved' : n + ' turns') : n + ' windows'),
    marks: vespersMarks,
    retry: () => start(),
  })
  const undo = app.button('undo', 'Undo', () => {
    if (over || wait > 0) return
    e.undoTile()
    after()
  })
  const help = app.button('clue', daily ? 'Hint' : 'Skip · ' + skipCost + ' s', () => {
    if (over || wait > 0) return
    if (!daily) {
      left -= skipCost
      chain = 0
      floats.add(app.w / 2, y + 3.5 * s, '−' + skipCost + ' s', '#ff9d8a', 34)
      tones.play('no')
      if (left > 0) open()
      return
    }
    if (e.clue() < 0) return
    asked = true
    focus = true
    highlight = 2.4
  })
  if (daily) help.title = 'Shows one mirror. Silver is the best medal after a hint.'
  app.hint(daily ? 'Fewest turns wins. Undo gives a turn back.' : 'Solved windows add time.')

  function open() {
    rank = daily ? run.weekday + 1 : rankFor(solved)
    best = e.openOffice(windowSeed(run.seed, daily ? 0 : solved * 3 + (left < clock ? 1 : 0)), rank)
    if (daily) run.marks = [999, best + 2, best]
    turnIndex = selected = -1
    focus = false
    highlight = 0
    lit = 0
    wait = 0
    iris = 0
    bg = null
  }
  function start() {
    over = asked = false
    left = shown = clock
    solved = exact = chain = 0
    bloom.fill(0)
    sparks.clear()
    floats.clear()
    run.cancel()
    open()
  }
  function after() {
    const now = get('locked')
    if (now > lit) {
      for (let i = 0; i < 49; i++) {
        if (a['tile.kind'][i] !== 4 || a['tile.received'][i] !== a['tile.target'][i]) continue
        const at = { x: x + ((i % 7) + 0.5) * s, y: y + (0.5 + Math.floor(i / 7)) * s }
        sparks.burst(at.x, at.y, {
          n: 18,
          speed: s * 3.2,
          size: s * 0.055,
          life: 0.9,
          colors: [colors[a['tile.target'][i]], '#ffffff'],
          kind: 'glow',
          drag: 2.4,
        })
      }
      tones.chain(2 * now + Math.min(5, chain))
      tones.chain(2 * now + 2 + Math.min(5, chain), { after: 0.06 })
    }
    lit = now
    if (get('complete')) solve()
  }
  function solve() {
    const perfect = get('moves') <= best
    air.flash = 1
    solved++
    if (perfect) exact++
    chain = perfect ? chain + 1 : 0
    const cx = x + 3.5 * s,
      cy = y + 3.5 * s
    for (const c of [1, 2, 4])
      sparks.burst(cx, cy, {
        n: 34,
        speed: s * 7,
        size: s * 0.09,
        life: 1.5,
        colors: [colors[c], gold, '#ffffff'],
        kind: 'paper',
        gravity: s * 4,
        drag: 1.5,
        around: s * 2,
      })
    if (daily) {
      over = true
      tones.play('win')
      // Silver is the best medal after a hint.
      run.finish(asked ? Math.max(get('moves'), best + 1) : get('moves'), {
        note: perfect && !asked ? 'The shortest solution there is.' : '',
        wait: 1150,
      })
      return
    }
    const gain = reward(rank, perfect, solved)
    left += gain
    wait = 0.62
    floats.add(cx, cy, '+' + gain + ' s', '#ffe9b8', 44, 1.2)
    if (perfect)
      floats.add(cx, cy + 46, chain > 1 ? 'Shortest × ' + chain : 'Shortest', '#8af0dc', 25, 1.2)
    tones.play('win')
    if (perfect) passport.report('glass', 'feat', { id: 'shortest' })
  }
  function turn(i) {
    if (over || wait > 0 || i < 0 || !e.turnTile(i)) return
    turnIndex = i
    turnTime = app.time
    highlight = 0
    tones.play('turn')
    after()
  }
  function update(dt) {
    iris = Math.min(1, iris + dt * 2.3)
    highlight -= dt
    if (wait > 0) {
      wait -= dt
      if (wait <= 0) open()
    } else if (!daily && !over) {
      const second = Math.ceil(left)
      left = Math.max(0, left - dt)
      if (left < 10 && Math.ceil(left) !== second)
        tones.note(left < 4 ? 880 : 660, { type: 'triangle', dur: 0.08, gain: 0.12 })
      if (left <= 0) {
        over = true
        run.finish(solved, {
          note: exact
            ? exact + (exact === 1 ? ' shortest solution' : ' shortest solutions') + '.'
            : '',
          wait: 500,
        })
      }
    }
    shown = chase(shown, left, 9, dt)
    undo.disabled = over || !get('retained')
    help.disabled = over
  }
  function dial(cx, cy, r) {
    const share = Math.min(1, shown / clock),
      low = left < 15 && !over
    circle(g, cx, cy, r, '#0b1024d8', gold, 1.6)
    g.lineWidth = r * 0.1
    g.lineCap = 'round'
    g.strokeStyle = '#ffffff1f'
    g.beginPath()
    g.arc(cx, cy, r * 0.84, 0, tau)
    g.stroke()
    g.strokeStyle = low ? '#ff8f74' : '#ffd98a'
    g.beginPath()
    g.arc(cx, cy, r * 0.84, -tau / 4, -tau / 4 + tau * Math.max(0.001, share))
    g.stroke()
    const beat = low ? 1 + 0.07 * Math.max(0, Math.sin(left * tau)) : 1
    const m = Math.floor(left / 60),
      sec = String(Math.floor(left % 60)).padStart(2, '0')
    title(g, m + ':' + sec, cx, cy, r * 0.5 * beat, low ? '#ffb3a0' : '#ffffff', 'center')
  }
  function steps(cx, cy, size) {
    // The next medal, as a row of small windows that fill with light.
    const marks = run.marks
    const next = marks.find(m => m > solved) ?? marks[2]
    const from = marks.filter(m => m < next && m <= solved).pop() ?? 0
    const all = next - from
    const w = Math.min(size, 190 / all)
    for (let i = 0; i < all; i++) {
      const u = cx + (i - (all - 1) / 2) * w
      const on = i < solved - from
      g.fillStyle = on ? '#ffd98a' : '#ffffff1c'
      g.beginPath()
      g.moveTo(u - w * 0.32, cy + w * 0.7)
      g.lineTo(u - w * 0.32, cy - w * 0.1)
      g.quadraticCurveTo(u - w * 0.3, cy - w * 0.5, u, cy - w * 0.75)
      g.quadraticCurveTo(u + w * 0.3, cy - w * 0.5, u + w * 0.32, cy - w * 0.1)
      g.lineTo(u + w * 0.32, cy + w * 0.7)
      g.fill()
    }
    return next
  }
  const medalName = n => ['Bronze', 'Silver', 'Gold'][run.marks.indexOf(n)] ?? 'Gold'
  function draw(t, dt) {
    const { w, h, phone } = app
    if (!bg) {
      s = phone ? Math.min((w - 40) / 7, (h - 176) / 7) : Math.min((h - 62) / 7, (w - 520) / 7)
      x = w / 2 - 3.5 * s
      y = phone ? Math.max(118, h / 2 - 3.5 * s + 14) : h / 2 - 3.5 * s
      const tint = palettes[(daily ? run.weekday : Math.floor(solved / 4)) % 4]
      bg = backdrop(app, x, y, s, tint)
    }
    const share = get('locked') / Math.max(1, get('required'))
    air.step(dt, over || wait > 0 ? 1 : share)
    sparks.step(dt)
    floats.step(dt)
    chapel(app, bg, air, t)
    const cx = phone ? w / 2 : x / 2,
      rx = w - x / 2
    if (!phone) {
      plate(g, cx, h / 2, x * 0.53, h * 0.44)
      plate(g, rx, h / 2, x * 0.53, h * 0.42)
    }
    boardArt(app, { x, y, s, t, selected, focus, highlight, turnIndex, turnTime, bloom, dt })
    // A new window opens like a shutter from its middle.
    if (iris < 1) {
      const r = 5.2 * s * ease.inOut(iris)
      g.save()
      g.beginPath()
      g.rect(x, y, 7 * s, 7 * s)
      g.arc(x + 3.5 * s, y + 3.5 * s, r, 0, tau, true)
      g.fillStyle = '#0b1024'
      g.fill()
      g.beginPath()
      g.rect(x, y, 7 * s, 7 * s)
      g.clip()
      circle(g, x + 3.5 * s, y + 3.5 * s, r, null, gold, 3)
      g.restore()
    }
    const turns = get('moves')
    if (phone) {
      plate(g, w / 2, y - 54, w * 0.72, 62)
      if (daily) {
        title(g, 'Turns ' + turns, w * 0.27, y - 58, 27, '#ffffff', 'center')
        title(g, 'Best ' + best, w * 0.73, y - 58, 27, gold, 'center')
      } else {
        dial(w / 2, y - 62, 43)
        title(g, String(solved), w * 0.18, y - 68, 34, '#ffffff', 'center')
        mono(g, 'windows', w * 0.18, y - 40, 13, gold, 'center')
        const next = steps(w * 0.82, y - 66, 17)
        mono(g, medalName(next) + ' ' + next, w * 0.82, y - 40, 13, gold, 'center')
      }
    } else if (daily) {
      rose(g, cx, h / 2 - 139, 55, 8, gold, t * 0.042)
      title(g, String(turns), cx, h / 2 + 4, 74, '#ffffff', 'center')
      mono(g, turns === 1 ? 'turn' : 'turns', cx, h / 2 + 56, 17, gold, 'center')
      title(g, 'Shortest ' + best, cx, h / 2 + 112, 24, '#ffffff', 'center')
      guide(rx, h)
    } else {
      dial(cx, h / 2 - 82, 78)
      title(g, String(solved), cx, h / 2 + 50, 58, '#ffffff', 'center')
      mono(g, solved === 1 ? 'window' : 'windows', cx, h / 2 + 92, 16, gold, 'center')
      const next = steps(cx, h / 2 + 138, 24)
      mono(g, medalName(next) + ' at ' + next, cx, h / 2 + 173, 14, '#e8dcc4', 'center')
      guide(rx, h)
    }
    sparks.draw(g)
    floats.draw(g)
    air.front(app, t)
  }
  function guide(rx, h) {
    const words = daily
      ? ['Light every pane.', 'Turn as few mirrors', 'as you can.']
      : ['Light every pane.', 'The shortest way', 'wins more time.']
    words.forEach((text, j) =>
      title(g, text, rx, h / 2 - 130 + 29 * j, Math.min(21, x / 14), '#ffffff', 'center'),
    )
    const mix = [
      [[1, 2], 3],
      [[1, 4], 5],
      [[2, 4], 6],
      [[1, 2, 4], 7],
    ]
    mix.forEach(([parts, out], j) => {
      const v = h / 2 - 8 + j * 38
      parts.forEach((c, i) => circle(g, rx - 62 + i * 24, v, 8, colors[c]))
      line(
        g,
        [
          [rx + 12, v],
          [rx + 30, v],
        ],
        gold,
        2,
      )
      circle(g, rx + 52, v, 11, colors[out], '#ffffff66', 1.4)
    })
  }
  const at = p =>
    within(p, x, y, s * 7, s * 7) ? Math.floor((p.x - x) / s) + Math.floor((p.y - y) / s) * 7 : -1
  start()
  return {
    draw,
    update,
    reset: start,
    pause(on) {
      app.bar.inert = on
    },
    resize() {
      bg = null
    },
    press(p) {
      focus = false
      turn(at(p))
    },
    move(p) {
      selected = at(p)
      const kind = selected >= 0 ? a['tile.kind'][selected] : 0
      app.c.style.cursor = kind === 1 || kind === 2 ? 'pointer' : ''
    },
    key(k) {
      if (k === 'Space') turn(get('cursor'))
      if (k === 'KeyU' || k === 'KeyZ') undo.click()
      if (k.startsWith('Arrow')) {
        e.cycleTile(/Right|Down/.test(k) ? 1 : -1)
        focus = true
      }
    },
  }
}
