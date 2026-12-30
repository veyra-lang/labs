import { campaign } from '../fable-campaign.mjs'
import { royalBook, writStatus, colours, fronts } from './writs.mjs'
import { council } from './council.mjs'
import atlas from './woodcut.png'
import { Campaign } from './record.mjs'
import { challenges } from './challenges.mjs'
import { longReign } from './reign.mjs'
import { hall } from './hall.mjs'
import {
  rect,
  circle,
  txt,
  mono,
  title,
  line,
  shape,
  gradient,
  surface,
  rng,
  within,
} from '../paint.mjs'
const cream = '#f7e5b7',
  rust = '#a03924',
  ink = '#1a1611',
  gold = '#d6ab5a',
  moss = '#304633'

export default async function cards(app) {
  document.body.classList.add('crown')
  const { g, e, a, get, extra } = app
  const image = new Image()
  image.src = atlas
  await image.decode()
  const back = surface(580, 450),
    rand = rng(6132)
  rect(back, 0, 0, 580, 450, '#191713')
  for (let i = 0; i < 32000; i++)
    rect(
      back,
      rand() * 580,
      rand() * 450,
      1 + rand() * 2,
      1,
      rand() < 0.5 ? '#815a2217' : '#0603022b',
    )
  const pattern = g.createPattern(back.canvas, 'repeat')
  const reign = longReign(app)
  const game = reign ?? new Campaign(app.vm)
  const room = hall(app)
  const history = game.history
  const cardNames = fronts
  const opponents = ['The Magistrate', 'The Stag Knight', 'The Old King']
  const laws = ['No edict', 'Fasting', 'Disarmament', 'Retribution']
  const detail = [
    'Play an edict to bind both sides.',
    'Neither side can heal.',
    'Neither side can use armour.',
    'All attacks gain 3 damage.',
  ]
  const art = (id, x, y, w, h) => {
    const col = id % 3,
      row = Math.floor(id / 3),
      cuts = [0, 397, 763, 1254]
    const rawWidth = 404,
      rawHeight = cuts[row + 1] - cuts[row] - 12
    const scale = Math.max(w / rawWidth, h / rawHeight)
    const sw = w / scale,
      sh = h / scale
    const sx = col * 418 + 7 + (rawWidth - sw) * 0.5
    const sy = cuts[row] + 6 + (rawHeight - sh) * (id === 8 ? 0.12 : 0.49)
    g.drawImage(image, sx, sy, sw, sh, x, y, w, h)
  }
  const reasons = [
    '',
    'Already played.',
    'Not enough actions.',
    'Fasting forbids healing.',
    'Armour is forbidden.',
    'Health is full.',
    'The opponent is already stunned.',
    'Audience over.',
    'The opening strike ignores your guard. Appeal or attack instead.',
  ]
  let cards = [],
    buttons = [],
    hover = -1,
    moment = -4
  let writ = 0
  const book = council(app, laws, detail, commit)
  const contest = challenges(app, game, cardNames, laws, refresh, commit)
  const status = () => (reign ? reign.status() : writ ? writStatus(app) : contest.update())
  const controls = new Map()
  const staging = new Set()
  function control(id, label, x, y, width, height, cb, available = true, index = -1) {
    staging.add(id)
    let target = controls.get(id)
    if (!target) {
      target = document.createElement('button')
      target.id = id
      target.type = 'button'
      target.className = 'tableHit'
      target.onpointerenter = () => {
        hover = index
      }
      target.onpointerleave = () => {
        hover = -1
      }
      controls.set(id, target)
      extra.append(target)
    }
    target.hidden = false
    const signature = [label, x, y, width, height, app.scale, available, index].join()
    if (target.config !== signature) {
      target.config = signature
      target.style.left = x * app.scale + 'px'
      target.style.top = y * app.scale + 'px'
      target.style.width = width * app.scale + 'px'
      target.style.height = height * app.scale + 'px'
      target.style.cursor = available ? 'pointer' : index >= 0 ? 'help' : 'default'
      target.disabled = !available && index < 0
      target.setAttribute('aria-label', label)
      target.setAttribute('aria-disabled', String(!available))
      target.title = label
      target.onclick = () => {
        target.blur()
        cb()
      }
    }
  }
  function refresh() {
    book.close()
    status()
    hover = -1
    moment = -4
    room.fresh()
  }
  function reset() {
    if (reign) reign.start()
    else if (writ) {
      game.start()
      e.summons(writ)
    } else game.start(get('trial'), !!get('rivalry'))
    refresh()
  }
  function commit(...choice) {
    const [kind, i] = choice
    room.mark()
    const id = kind === 'play' || kind === 'edict' ? a.hand[i] : -1,
      box = cards.find(c => c.i === i)
    game.act(...choice)
    if (kind === 'seal') room.fresh()
    else room.act(kind, id, box)
    status()
    hover = -1
    moment = app.time
  }
  function undo() {
    if (!game.undo()) return
    status()
    hover = -1
    moment = -4
  }
  function choose(i) {
    const reason = e.reason(i)
    if (reason) {
      app.say(reasons[reason], 1200)
      return
    }
    if (a.hand[i] === 5) book.show('edict', i)
    else commit('play', i, a.hand[i])
  }
  function finish() {
    if (!get('outcome')) commit('finish')
  }
  if (reign) {
    reign.refresh = refresh
    reign.retry = reset
    reign.start()
  }
  refresh()
  function bar(x, y, width, value, total) {
    rect(g, x, y, width, 8, '#080806', 0, '#846943')
    const pale = Math.min(total, Math.max(value, room.shown.foe))
    rect(g, x + 1, y + 1, ((width - 2) * pale) / total, 6, '#f4c99a')
    rect(g, x + 1, y + 1, ((width - 2) * value) / total, 6, rust)
    for (let i = 5; i < total; i += 5) rect(g, x + (width * i) / total, y, 1, 8, '#1d110a95')
  }
  // On a phone in landscape the shared camera may scale a desktop
  // drawing down to 40%. Keep type and touch targets in screen pixels.
  const shortBoard = () => !app.phone && app.scale < 0.84
  const legible = (size, min = 11) => (shortBoard() ? Math.max(size, min / app.scale) : size)
  function wrap(label, x, y, width, size, colour, centre = false) {
    g.font = '800 ' + size + 'px Manrope, sans-serif'
    const rows = ['']
    for (const word of label.split(' ')) {
      const line = rows.at(-1)
      if (line && g.measureText(line + ' ' + word).width > width) rows.push(word)
      else rows[rows.length - 1] = line ? line + ' ' + word : word
    }
    for (const [i, row] of rows.entries()) {
      txt(
        g,
        row,
        x,
        y + (i - (rows.length - 1) / 2) * size * 1.14,
        size,
        colour,
        centre ? 'center' : 'left',
      )
    }
  }
  function button(x, y, w, h, label, cb, active = true, id = '') {
    rect(g, x, y, w, h, active ? gold : '#2b241c', 1, '#886531')
    if (active) rect(g, x + 4, y + 4, w - 8, h - 8, null, 0, '#805d28')
    txt(
      g,
      label,
      x + w / 2,
      y + h / 2,
      legible(h < 40 ? 13 : 15, 11.5),
      active ? ink : gold,
      'center',
    )
    const key = id || (active ? 'endTurn' : 'undoCard')
    const enabled = key !== 'undoCard' || history.length > 0
    if (enabled) buttons.push({ x, y, w, h, cb })
    control(key, label, x, y, w, h, cb, enabled)
  }
  function card(i, x, y, w, h, mobile) {
    const id = a.hand[i],
      live = !!(a.dealt[0] & (1 << i)),
      ok = !!(a.legal[0] & (1 << i))
    const price = e.cost(id),
      value = e.preview(id)
    const damage = e.damage(id)
    const details = [
      damage + ' damage',
      value ? value + ' armour' : 'Armour forbidden',
      value ? 'Heal ' + value : e.applies(1) ? 'Fasting' : 'Health full',
      damage + ' piercing',
      damage + ' + skip foe',
      'Choose law',
    ]
    const due = live && (e.petition() & (1 << id)) !== 0
    if (!get('outcome')) {
      const label =
        (due ? 'Required · ' : '') +
        cardNames[id] +
        ' · ' +
        price +
        ' · ' +
        (ok ? details[id] : reasons[e.reason(i)])
      control('hand-' + i, label, x, y, w, h, () => choose(i), ok, i)
    }
    const raise = hover === i && ok && !mobile ? 10 : 0
    y -= raise
    cards.push({ x, y, w, h, i })
    g.save()
    const [slideX, slideY, seen] = room.deal(i, app.w)
    if (seen <= 0) {
      g.restore()
      return
    }
    y += slideY + (ok ? room.lift(i) : 0)
    x += slideX
    if (!live) g.globalAlpha = 0.21
    else if (!ok) g.globalAlpha = 0.71
    const paper = id === 5 ? '#e7bf73' : '#eddeb9'
    if (ok) {
      g.shadowColor = raise ? '#ffc86a' : '#000c'
      g.shadowBlur = raise ? 26 : 14
      g.shadowOffsetY = raise ? 4 : 7
    }
    rect(g, x, y, w, h, paper, 4, raise ? whiteInk : ink, 2)
    g.shadowColor = '#0000'
    rect(g, x + 5, y + 5, w - 10, h - 10, null, 1, '#766140', 1.25)
    const base = mobile ? 52 : legible(68, 45)
    const imageH = h - base - 12
    art(id, x + 10, y + 10, w - 20, imageH)
    const token = mobile ? 14 : legible(18, 10)
    const inset = shortBoard() ? token + 9 : 22
    circle(g, x + inset, y + inset, token, ink, gold, 2)
    txt(g, price, x + inset, y + inset, mobile ? 14 : legible(18, 12), cream, 'center')
    if (live) g.globalAlpha = 1
    title(
      g,
      cardNames[id],
      x + w / 2,
      y + h - base * 0.74,
      mobile ? 20 : legible(25, 14.5),
      ink,
      'center',
    )
    wrap(
      details[id],
      x + w / 2,
      y + h - base * 0.32,
      w - 12,
      mobile ? 14.5 : legible(13, 10.5),
      '#432612',
      true,
    )
    if (due) {
      const cx = x + w - inset,
        cy = y + inset
      circle(g, cx, cy, token, '#63261b', '#eed099', 2)
      txt(g, '★', cx, cy, mobile ? 17 : legible(21, 14), cream, 'center')
    }
    if (!ok && live)
      line(
        g,
        [
          [x + 14, y + 12],
          [x + w - 14, y + imageH + 9],
        ],
        '#ad3321',
        3,
      )
    g.restore()
  }
  const whiteInk = '#fffbe8'
  function draw(t) {
    const { w, h, phone } = app
    staging.clear()
    const compact = shortBoard()
    const m = phone ? 17 : compact ? Math.max((w - 1500) / 2, 17) : Math.max((w - 1180) / 2, 44),
      width = w - m * 2
    rect(g, 0, 0, w, h, pattern)
    if (writ) rect(g, 0, 0, w, h, colours[Math.floor((writ - 1) / 10)])
    room.room(g, t, w, h)
    g.save()
    g.translate(...room.offset())
    const n = get('act'),
      law = get('edict'),
      mood = get('intent'),
      out = reign && !reign.panel ? 0 : get('outcome')
    const sealed = laws.filter((_, i) => e.inherited(i)).join(' · ')
    const rule = n === 2 && !law ? 'Royal ward limits hits to 3 until a new edict.' : detail[law]
    const top = phone || compact ? 19 : 31
    const space = phone ? Math.min(177, h * 0.218) : Math.min(258, h * 0.345)
    const side = space
    room.ruler(g, m, top, side, (px, py, size) => art(6 + n, px, py, size, size))
    if (get('precedent') && !out) {
      // A broken seal signals that the appeal succeeded.
      const k = get('precedent')
      const paid = get('appealed')
      g.save()
      g.translate(m + side * 0.79, top + side * 0.79)
      g.rotate(-0.16)
      const radius = side * 0.144
      circle(g, 0, 0, radius, paid ? moss : '#7c2419', gold, 2)
      circle(g, 0, 0, radius * 0.81, null, '#f3d288ba', 1)
      if (paid)
        line(
          g,
          [
            [-radius * 0.43, 0],
            [-radius * 0.12, radius * 0.29],
            [radius * 0.44, -radius * 0.34],
          ],
          cream,
          2.4,
        )
      else title(g, ['', 'I', 'II', 'III'][k], 0, 0, radius, cream, 'center')
      g.restore()
    }
    const x = m + side + (phone ? 14 : compact ? 24 : 39)
    const lx = m + width * (compact ? 0.58 : 0.67)
    mono(
      g,
      reign
        ? reign.heading
        : writ
          ? 'AUDIENCE   ' +
            (n - get('firstDuel') + 1) +
            ' / ' +
            (get('finalDuel') - get('firstDuel') + 1)
          : 'AUDIENCE   ' + ['I', 'II', 'III'][n] + '   /   III',
      x,
      top + space * 0.12,
      phone ? 13 : legible(14, 10.5),
      gold,
    )
    title(g, opponents[n], x, top + space * 0.325, phone ? 24 : 48, cream)
    const length = phone ? w - m - x : compact ? lx - x - 48 : 300
    bar(x, top + space * 0.48, length, get('foe'), get('maxFoe'))
    mono(
      g,
      get('foe') + ' / ' + get('maxFoe') + '  ·  Guard ' + get('armour'),
      x,
      top + space * 0.48 + legible(23, 12),
      legible(14),
      '#dbc9a6',
    )
    const intent = ['Attack', 'Guard', 'Heal'][mood]
    const incoming = e.incoming()
    const preview = get('skipped')
      ? get('appealed')
        ? 'Appeal upheld'
        : 'Stunned'
      : incoming
        ? intent + ' ' + incoming
        : mood === 0
          ? 'Attack blocked'
          : mood === 1
            ? e.applies(2)
              ? 'No armour allowed'
              : 'Guard full'
            : e.applies(1)
              ? 'No healing allowed'
              : 'Health full'
    txt(g, 'Next · ' + preview, x, top + space * 0.855, phone ? 15 : legible(18, 12), '#ffb18b')
    room.spots.law = phone ? [w / 2, top + space + 22] : [lx + 90, top + space * 0.4]
    if (!phone) {
      line(
        g,
        [
          [lx - 24, top + 10],
          [lx - 24, top + space - 10],
        ],
        '#695336',
      )
      mono(g, 'LAW OF THE LAND', lx, top + space * (compact ? 0.12 : 0.18), legible(13, 10.5), gold)
      title(g, laws[law], lx, top + space * (compact ? 0.325 : 0.38), legible(34, 18), cream)
      wrap(rule, lx, top + space * 0.57, w - m - lx, legible(14), '#e1ca9f')
      if (sealed)
        wrap(
          'Sealed · ' + sealed,
          lx,
          top + space * (compact ? 0.86 : 0.73),
          w - m - lx,
          legible(13, 10.5),
          gold,
        )
      if (!out && !compact)
        control('lawsInfo', 'All laws', lx, top, width * 0.31, space, () => book.show('read'))
      mono(
        g,
        'TURN ' + get('roundNo'),
        compact ? w - m : lx,
        top + space * (compact ? 0.12 : 0.89),
        legible(13, 10.5),
        gold,
        compact ? 'right' : 'left',
      )
    } else {
      txt(g, rule, w / 2, top + space + 22, 15, gold, 'center')
      if (sealed) mono(g, 'Sealed · ' + sealed, w / 2, top + space + 43, 14, cream, 'center')
      if (!out)
        control('lawsInfo', 'All laws', m, top + space + 1, width, sealed ? 57 : 40, () =>
          book.show('read'),
        )
    }
    const mid = top + space + (phone ? (sealed ? 61 : 45) : 29)
    room.health(g, m, mid, width)
    room.spots.me = [m + 90, mid + 20]
    if (law)
      room.seal(
        g,
        phone ? w - m - 30 : lx + Math.min(230, width * 0.27),
        phone ? top + space + 20 : top + space * 0.38,
        phone ? 20 : 34,
        ['', 'I', 'II', 'III'][law],
      )
    const unit = phone ? 15 : legible(19, 12)
    txt(
      g,
      'Health ' + get('hp') + '/' + get('cap') + '    Guard ' + get('block'),
      m,
      mid + 28,
      unit,
      cream,
    )
    txt(g, 'Actions ' + get('points') + '/' + e.allowance(), w - m, mid + 28, unit, gold, 'right')
    cards = []
    buttons = []
    const cy = mid + 56
    const cw = phone
      ? (width - 13) / 2
      : compact
        ? (width - 65 - legible(193, 117)) / 4
        : Math.min(225, (width - 241) / 4)
    const ch = phone
      ? Math.max(115, Math.min(242, (h - cy - 85) / 2))
      : Math.min(h - cy - 30, cw * 1.27)
    for (let i = 0; i < 4; i++)
      card(
        i,
        m + (i % (phone ? 2 : 4)) * (cw + (phone ? 13 : 15)),
        cy + (phone ? Math.floor(i / 2) * (ch + 9) : 0),
        cw,
        ch,
        phone,
      )
    if (phone) {
      const y = h - 61
      button(m, y, width * 0.34, 44, 'Undo', undo, false)
      button(m + width * 0.37, y, width * 0.63, 44, 'End turn', finish)
    } else if (compact) {
      const x = m + 4 * (cw + 15) + 5,
        width = w - m - x
      const gap = 6 / app.scale,
        height = (ch - 2 * gap) / 3
      button(x, cy, width, height, 'Laws', () => book.show('read'), false, 'lawsInfo')
      button(x, cy + height + gap, width, height, 'Undo', undo, false)
      button(x, cy + 2 * (height + gap), width, height, 'End turn', finish)
    } else {
      const lx = m + 4 * (cw + 15) + 5,
        ww = w - m - lx
      button(lx, cy + ch - 60, ww, 54, 'End turn', finish)
      button(lx, cy + ch - 117, ww, 43, 'Undo', undo, false)
      mono(g, '1 — 4', lx, cy + 17, 15, gold)
      txt(g, 'Play a card', lx, cy + 42, 13, '#c7af84')
      mono(g, 'SPACE', lx, cy + 78, 14, gold)
      txt(g, 'End turn', lx, cy + 102, 13, '#c7af84')
    }
    room.above(g, w, h, art)
    g.restore()
    if (out) {
      staging.clear()
      g.fillStyle = '#100c09ed'
      g.fillRect(0, 0, w, h)
      buttons = []
      cards = []
      const panelWidth = Math.min(w - 32, legible(680, 372)),
        ph = compact ? h * 0.86 : Math.min(h * 0.89, Math.max(457, h * 0.57))
      const top = h * 0.46 - ph * 0.5
      rect(g, (w - panelWidth) / 2, top, panelWidth, ph, '#211b13', 1, '#be9354', 2)
      rect(g, (w - panelWidth) / 2 + 7, top + 7, panelWidth - 14, ph - 14, null, 0, '#805e34', 1)
      const crestX = w / 2,
        crestY = h * 0.33 - (phone ? 68 : 98)
      g.save()
      g.translate(crestX, crestY)
      circle(g, 0, 0, 35, '#312816', gold, 1.5)
      if (out === 2) {
        shape(
          g,
          [
            [-23, -13],
            [-11, -3],
            [0, -21],
            [11, -3],
            [23, -13],
            [17, 11],
            [-17, 11],
          ],
          gold,
          cream,
          1.6,
        )
        line(
          g,
          [
            [-17, 16],
            [17, 16],
          ],
          gold,
          3,
        )
        circle(g, 0, 1, 4, rust)
      } else if (out === 1) {
        shape(
          g,
          [
            [-19, -17],
            [19, -17],
            [19, 12],
            [13, 17],
            [-19, 17],
          ],
          cream,
          gold,
          2,
        )
        for (let i = 0; i < 3; i++)
          line(
            g,
            [
              [-11, -9 + 6 * i],
              [10, -9 + 6 * i],
            ],
            ink,
            1.5,
          )
        circle(g, 7, 10, 8, rust, gold, 1.5)
      } else
        line(
          g,
          [
            [-14, -14],
            [14, 14],
            [0, 0],
            [-14, 14],
            [14, -14],
          ],
          rust,
          4,
        )
      g.restore()
      const titleText =
        out === 1 ? 'Gifts of the court' : out === 2 ? 'The crown is yours' : 'Exile'
      title(g, titleText, w / 2, h * 0.33, phone ? 42 : 73, cream, 'center')
      mono(
        g,
        'TURNS ' + get('turns') + '   /   STRIKES ' + get('strikes'),
        w / 2,
        h * 0.43,
        legible(15),
        gold,
        'center',
      )
      const mainHeight = legible(54, 34)
      const mainWidth = legible(320, 170)
      if (out === 1) {
        button(
          (w - mainWidth) / 2,
          h * 0.51,
          mainWidth,
          mainHeight,
          'Choose law and gift',
          () => book.show('seal'),
          true,
          'inherit',
        )
        txt(
          g,
          'The law will bind you both for the rest of the game.',
          w / 2,
          h * 0.51 + mainHeight + legible(26, 13),
          phone ? 13 : legible(16),
          cream,
          'center',
        )
      } else
        button(
          (w - legible(280, 142)) / 2,
          h * 0.54,
          legible(280, 142),
          mainHeight,
          get('trial') ? 'Retry challenge' : 'New campaign',
          reset,
          true,
          'newCampaign',
        )
      if (out === 2) {
        txt(
          g,
          'Laws of the court',
          w / 2,
          h * 0.54 + mainHeight + legible(34, 14),
          phone ? 14 : legible(16),
          gold,
          'center',
        )
        title(
          g,
          sealed,
          w / 2,
          h * 0.54 + mainHeight + legible(63, 35),
          phone ? 20 : legible(26, 17),
          cream,
          'center',
        )
      }
      if (out !== 2)
        button(
          (w - legible(190, 122)) / 2,
          h * 0.51 + mainHeight + legible(58, 28),
          legible(190, 122),
          legible(42, 30),
          'Undo action',
          undo,
          false,
        )
    }
    for (const [id, b] of controls) if (!staging.has(id)) b.hidden = true
    if (moment + 0.31 > t)
      rect(g, 0, 0, w, h, 'rgba(249,183,73,' + Math.max(0, (moment + 0.31 - t) * 0.24) + ')')
    room.air.frame(1 / 60)
  }
  const player = {
    draw,
    reset,
    update: dt => reign?.tick(dt),
    result: () =>
      reign ? null : get('outcome') === 2 ? ['won'] : get('outcome') < 0 ? ['lost'] : null,

    move(p) {
      hover = cards.findIndex(b => within(p, b.x, b.y, b.w, b.h))
      app.c.style.cursor =
        hover >= 0 || buttons.some(b => within(p, b.x, b.y, b.w, b.h)) ? 'pointer' : 'default'
    },
    press(p) {
      const btn = buttons.find(b => within(p, b.x, b.y, b.w, b.h))
      if (btn) return btn.cb()
      const card = cards.find(b => within(p, b.x, b.y, b.w, b.h))
      if (card) choose(card.i)
    },
    pause(on) {
      extra.inert = app.bar.inert = on
    },
    key(k) {
      if (/^Digit[1-4]$/.test(k)) choose(+k.slice(-1) - 1)
      if (k === 'Space') finish()
      if (k === 'KeyA' && !reign && e.canAppeal()) commit('appeal')
      if (k === 'KeyZ' && get('outcome') !== 2) undo()
    },
  }

  if (reign) return player
  return campaign(
    app,
    player,
    royalBook(app, {
      start(n) {
        writ = n
        reset()
      },
      outcome: () => e.crownResult(),
      leave() {
        writ = 0
        game.start()
        refresh()
      },
    }),
  )
}
