import { enterCampaign } from '../campaign-map.mjs'
import { northernDispatch } from './dispatch.mjs'
import { longWinter } from './winter.mjs'
import { flurry, aurora } from './flurry.mjs'
import { crossing, glints, paintRiver, routeCard } from './sled.mjs'
import { surface, rng, tau } from '../paint.mjs'
const pine = [
  '       a',
  '      abb',
  '      aba',
  '     abbac',
  '    abbbcbb',
  '   abbbccbbb',
  '   cccdccddc',
  '     abba',
  '    abbbcbb',
  '   abbbbcbbb',
  '  abbbbcbbbbc',
  ' cccccddccdddc',
  '   dabbadddc',
  '   abbbbcbb',
  '  abbbccabbb',
  ' abbbcbbaabbb',
  'abbbccbbbccbbc',
  'cccddddccdddddc',
  '  dddddddeed',
  '      ff',
  '      ff',
]
const cottage = [
  '              ww',
  '        a     gg',
  '       aab    fg',
  '      aaabb   fg',
  '     aaaaaabbbgg',
  '    aaaaaaabbbggb',
  '   aaaaaaaaabbbbbb',
  '  aaabbbaaaaabbbbbb',
  ' aabgggggbaaaabbbbbb',
  'abggrrrrggbaaaabbbbbb',
  'gggrrwwrrggcccccccccgg',
  ' grrwwwwrrgdddddddddg',
  ' grrwwwwrrgrrrrrrrrrg',
  ' gfrrrrrrffrfffrfffrg',
  ' grrfffrrrgrfwfrfwfrg',
  ' gfryyyrrfgrywyrzyyfg',
  ' grrywyrrrgrfwfrfwfrg',
  ' grrfffrrrgrfffrfffrg',
  ' ggggggggggfffffffffg',
  ' abbbbbbbbbbbbbbbbbbb',
]
const fox = [
  '     rg  rg',
  '     rrrrrrr',
  '  r  wrrrwrw',
  ' rr rrrrrrrw',
  'rwwrrrrwgwgg',
  ' rrrrrrwgwgg',
  '  rrwrwwwww',
  '   rgggrgg',
]
const big = [
  '     g   g',
  '     gy yy',
  '  g gggggy g',
  '   bggggggg',
  '  bggggggggg',
  '   gfggggfg',
  '   gyggggyg',
  '   grrrrrrg',
  '  gggwrrwggg',
  ' ggbgggggbggg',
  ' ggggbbbggggg',
  '   gggggggg',
  '    gg  gg',
]
const wolf = [
  '   g   g',
  '   gg gg',
  '  ggggggg',
  ' ggbgrrggg',
  '  ggrrrgg',
  ' bgggggggg',
  '  ggrrrrg',
  '  gffffffg',
  '   gg  gg',
]
const satchel = [
  '    gg',
  '   gwwg',
  '    rr',
  '  ggwwgg',
  ' grywwyrg',
  'gryyyyyyrg',
  'gwwwwwwwwg',
  'grwggggwrg',
  'grrgwwgrrg',
  ' grrrrrrg',
  '  gggggg',
]
const tower = [
  '       r',
  '      rrr',
  '     rrrrr',
  '    rrraarr',
  '   rraaarrrr',
  '  rrrrrrrrrrr',
  ' ggggggggggggg',
  '   gabbbaabg',
  '   gbgyyygbg',
  '   gbgyyygbg',
  '   gfffffbbg',
  '  ggcccccbbgg',
  '  gbbgcgcbbbg',
  ' ggggggggggggg',
]
const ink = '#152648',
  sun = '#ffce62',
  paper = '#e5fbff',
  sky = '#a2d4ef'
const colors = [paper, '#ffb439', '#44cef7', '#f14f52']
const base = {
  a: paper,
  b: '#bcd9ee',
  c: '#6d9fcf',
  d: '#325993',
  e: '#203971',
  f: '#824143',
  g: '#2e2847',
  r: '#eb6240',
  w: '#fffdce',
  y: '#ffb53c',
  z: '#f98a2c',
}
export default function make(app) {
  document.body.classList.add('frost')
  const { e, a, get, extra, $ } = app
  let g,
    bg,
    stream = [],
    frozen = false,
    X,
    Y,
    unit,
    W,
    H,
    pixel = 1,
    phone = false,
    delta = 0,
    rate = 1,
    prev = '',
    z = 0
  const cache = new Map()
  const long = longWinter(app)
  const campaign = !long && enterCampaign(app)
  const fx = flurry(app, point, pt)
  let homes = [],
    seen = 0,
    ground = 0
  let patrol = null
  if (campaign) {
    patrol = northernDispatch(app, {
      redraw() {
        bg = null
      },
      place,
      draw(t) {
        z = get('elapsed')
        draw(t)
      },
    })
    return patrol
  }
  const names = ['Archer', 'Ice', 'Mortar']
  const hud = document.createElement('div')
  hud.className = 'mail'
  extra.append(hud)
  const coach = document.createElement('div')
  coach.className = 'coach'
  extra.append(coach)
  hud.id = 'depot'
  coach.id = 'mailHint'
  coach.setAttribute('role', 'status')
  const mailStatus = document.createElement('div')
  mailStatus.id = 'mailStatus'
  extra.append(mailStatus)
  const zone = (id, label, fn) => {
    const b = document.createElement('button')
    b.id = id
    b.className = 'mailZone'
    b.type = 'button'
    b.setAttribute('aria-label', label)
    b.title = label
    b.onclick = () => {
      b.blur()
      fn()
      sync()
    }
    extra.append(b)
    return b
  }
  const posts = Array.from({ length: 10 }, (_, i) =>
    zone('post-' + i, 'Plot ' + (i + 1), () => e.choose(i)),
  )
  const bags = Array.from({ length: 8 }, (_, i) =>
    zone('bag-' + i, 'Recover bag ' + (i + 1), () => collect(i)),
  )
  // Bags that fell on one spot come home with one tap.
  function collect(i) {
    const at = [a['bag.x'][i], a['bag.y'][i]]
    for (let j = 0; j < 8; j++)
      if (a['bag.count'][j] && Math.hypot(a['bag.x'][j] - at[0], a['bag.y'][j] - at[1]) < 1.2)
        (long ? e.winterRecover : e.recover)(j)
  }
  function place(node, kind, index, diameter) {
    if (!W) return
    const [x, y] = point(kind, index)
    const size = campaign
      ? Math.max(25, Math.min(66, (unit * 1.72 * app.px) / W))
      : Math.max(35, Math.min(64, (unit * diameter * app.px) / W))
    node.style.width = node.style.height = size + 'px'
    node.style.left = (x / W) * 100 + '%'
    node.style.top = (y / H) * 100 + '%'
  }
  function position() {
    if (!W) return
    if (campaign) {
      patrol?.position()
      return
    }
    for (const [i, n] of posts.entries()) place(n, 'post', i, 1.3)
    for (const [i, n] of bags.entries()) if (a['bag.count'][i]) place(n, 'bag', i, 1.45)
  }
  const range = value => value.toFixed(2).replace('.', '.')
  const next = app.button(
    'wave',
    '',
    () => {
      const phase = get('phase')
      if (get('sled') >= 0) e.relocate()
      else if (phase < 0 || phase === 2) reset()
      else if (get('loose')) collect(a['bag.count'].findIndex(v => v > 0))
      else if (long) long.start()
      else e.start()
      sync()
    },
    'action',
  )
  const forecast = app.button('riverRun', 'River run', () => {})
  const guide = routeCard(app, forecast, () => {
    bg = null
    sync()
  })
  const buttons = names.map((_, i) => {
    const b = app.button('build' + i, '', () => {
      if (!(long ? e.winterBuild : e.build)(i + 1)) app.say('Not enough gold')
      sync()
    })

    b.innerHTML =
      '<strong>' +
      names[i] +
      ' ' +
      e.price(i + 1) +
      '</strong><small>Range ' +
      range(e.reach(i + 1, 1)) +
      '</small>'

    b.onpointerenter = b.onfocus = () => {
      e.plan(i + 1)
      sync()
    }
    return b
  })
  const up = app.button('improve', '', () => {
    e.upgrade()
    sync()
  })
  const sell = app.button('sell', '', () => {
    e.sell()
    sync()
  })
  const haul = app.button('sled', 'Move', () => {
    if (get('sled') >= 0) e.cancel()
    else e.hail()
    sync()
  })
  const pace = app.select(
    'fast',
    [
      [1, '1×'],
      [2, '2×'],
      [4, '4×'],
    ],
    s => (rate = +s),
  )
  pace.setAttribute('aria-label', 'Speed')
  haul.setAttribute('aria-keyshortcuts', 'M')
  forecast.setAttribute('aria-keyshortcuts', 'R')

  const tally = document.createElement('span')
  tally.id = 'parcelTally'
  app.bar.append(tally)
  function sync() {
    const n = get('selected'),
      type = a['post.kind'][n],
      lvl = a['post.level'][n]
    const coin = get('coins'),
      p = get('phase'),
      q = get('wave')
    const loose = get('loose'),
      stolen = get('stolen'),
      lost = get('lost'),
      home = get('letters')
    const winter = !!get('winter'),
      origin = get('sled'),
      moving = origin >= 0
    const transport = get('travel') > 0
    const crossingNow = winter && e.onRiver()
    const weather = winter && e.weather()
    const state = [
      n,
      type,
      lvl,
      coin,
      p,
      q,
      home,
      get('active'),
      loose,
      stolen,
      lost,
      get('planned'),
      get('rescued'),
      winter,
      origin,
      transport,
      weather,
      crossingNow,
      get('reserve'),
      get('intercepted'),
      long?.busy,
      long && get('winterCount'),
    ].join()
    if (prev === state) return
    prev = state
    hud.innerHTML =
      '<b id="safeMail">MAIL ' +
      home +
      '/8</b><em>WAVE ' +
      q +
      (long ? long.goal : '/6') +
      '</em><strong>' +
      coin +
      ' G</strong>'
    const end = p < 0 || p === 2
    forecast.hidden = !!long || end || moving || (!winter && q !== 0)
    forecast.textContent = !winter
      ? 'River run'
      : weather > 0
        ? 'Ice in ' + weather + 's'
        : weather < 0
          ? 'Thaw in ' + -weather + 's'
          : 'Open water'
    forecast.title = winter ? 'View the river route and ice forecast' : 'Try the frozen river route'
    forecast.classList.toggle('ice', weather < 0)
    document.body.classList.toggle('riverRun', winter)
    app.bar.classList.toggle('mapChoice', !forecast.hidden)
    app.bar.classList.toggle('hauling', moving)
    app.bar.classList.toggle('riverMode', winter)
    mailStatus.hidden = end || (!loose && !stolen && !lost)
    mailStatus.textContent =
      'Carried ' +
      stolen +
      (crossingNow ? ' · On ice ' + crossingNow : '') +
      ' · Dropped ' +
      loose +
      ' · Lost ' +
      lost
    coach.classList.toggle('end', end && !long)
    coach.hidden = !!long && end
    if (end) {
      coach.innerHTML =
        '<b>' +
        (p === 2 ? 'Mail delivered' : 'Mail lost') +
        '</b><span>Safe ' +
        home +
        '/8 · Recovered ' +
        get('rescued') +
        (winter
          ? '</span><span>Saved on ice ' +
            get('intercepted') +
            '/' +
            get('crossings') +
            ' · Moves ' +
            get('rides')
          : '') +
        '</span>'
    } else if (moving) {
      coach.textContent = type
        ? 'Pick a + plot to move to. Battle paused.'
        : names[a['post.kind'][origin] - 1] +
          ' · plot ' +
          (origin + 1) +
          ' to ' +
          (n + 1) +
          ' · paused'
    } else if (loose) coach.textContent = 'Tap a bag in the snow to return its letters.'
    else if (crossingNow) coach.textContent = 'Stop the carrier before the gold arrow.'
    else if (stolen) coach.textContent = 'Stop the carrier before it gets back to the woods.'
    else if (transport) coach.textContent = 'The tower can fire after the sled arrives.'
    else if (long && p === 0 && (q > 0 || type)) coach.textContent = long.preview()
    else if (winter && !type)
      coach.textContent = 'Build beside the river. Carriers escape on the ice.'
    else if (type)
      coach.textContent =
        names[type - 1] +
        ' ' +
        ['', 'I', 'II', 'III'][lvl] +
        ' · range ' +
        range(e.radius(n)) +
        ' · ' +
        ['', 'rapid fire', 'slows raiders', 'hits a group'][type]
    else
      coach.textContent = 'Pick a + plot and build a tower. The outer ring is the archer’s range.'
    next.textContent = moving
      ? 'Place here'
      : end
        ? 'Retry'
        : loose
          ? 'Recover bag'
          : p === 1
            ? 'Wave active'
            : 'Wave ' + (q + 1)
    next.disabled = moving ? !!type : (p === 1 && !loose) || !!long?.busy
    buttons.forEach((b, i) => {
      b.hidden = moving || !!type || end || p === 3
      b.disabled = coin < e.price(i + 1)
      b.classList.toggle('planned', get('planned') === i + 1)
    })
    sell.hidden = up.hidden = moving || !type || end || p === 3
    sell.disabled = transport && get('destination') === n
    up.disabled = lvl === 3 || e.cost() > coin || sell.disabled
    haul.hidden = !winter || (!moving && !type) || end || p === 3
    haul.textContent = moving ? 'Cancel' : get('reserve') ? 'Move' : 'Moved'
    haul.disabled = !moving && !e.canHaul()
    haul.title = moving ? 'Return the tower to its plot' : 'One free sled move per wave (M)'
    up.textContent = lvl === 3 ? 'Maximum' : 'Upgrade ' + e.cost()
    sell.textContent = 'Sell ' + e.refund()
    for (const [i, b] of posts.entries()) {
      b.disabled = end || p === 3 || (moving && !!a['post.kind'][i])
      b.setAttribute('aria-pressed', String(i === n))
      const kind = a['post.kind'][i]
      const text =
        'Plot ' + (i + 1) + (kind ? ' · ' + names[kind - 1] + ' ' + a['post.level'][i] : '')
      b.setAttribute('aria-label', text)
      b.title = text
    }
    for (const [i, b] of bags.entries()) {
      const amount = a['bag.count'][i]
      b.hidden = !amount || end
      b.disabled = moving
      if (amount) {
        const label = 'Recover mail bag. Letters ' + amount
        b.title = label
        b.setAttribute('aria-label', label)
      }
    }
    pace.disabled = end || moving
    tally.hidden = !!long || (!end && p !== 3)
    if (!tally.hidden) tally.textContent = 'Stopped ' + get('caught') + ' · Letters lost ' + lost
    position()
  }
  function pt(x, y) {
    return phone ? [X + (9 - y) * unit, Y + x * unit] : [X + x * unit, Y + y * unit]
  }
  function point(name, i) {
    return pt(a[name + '.x'][i], a[name + '.y'][i])
  }
  function box(x, y, w, h, c) {
    g.fillStyle = c
    g.fillRect(Math.floor(x), Math.floor(y), Math.ceil(w), Math.ceil(h))
  }
  function disk(x, y, r, c) {
    for (let j = -r; j <= r; j++) {
      const h = Math.floor(Math.sqrt(r * r - j * j))
      box(x - h, y + j, 2 * h + 1, 1, c)
    }
  }
  function sprite(rows, x, y, tint = {}, scale = 1) {
    const id = rows[0] + rows.length + JSON.stringify(tint)
    if (!cache.has(id)) {
      const ctx = surface(Math.max(...rows.map(s => s.length)), rows.length)
      rows.forEach((line, j) => {
        for (const [i, l] of [...line].entries())
          if (l !== ' ') {
            ctx.fillStyle = tint[l] || base[l]
            ctx.fillRect(i, j, 1, 1)
          }
      })
      cache.set(id, ctx.canvas)
    }
    const pic = cache.get(id)
    g.drawImage(
      pic,
      Math.floor(x - pic.width * scale * 0.5),
      Math.floor(y - pic.height * scale),
      Math.round(pic.width * scale),
      Math.round(pic.height * scale),
    )
  }
  function layout() {
    const climate = campaign
      ? Math.floor((get('delivery') - 1) / 10)
      : long
        ? long.climate
        : Math.floor(Math.max(0, get('wave') - 1) / 2) * 2
    ground = climate
    const snow = [
      ['#83afd9', '#85b1db', '#8cbae0', '#97c1e6', '#a1c9e6', '#bedfed'],
      ['#60b7db', '#80c6d3', '#85cadb', '#67bace', '#9fd9e7', '#cafbff'],
      ['#e8aeac', '#e6bca7', '#e7b6ac', '#f3caa8', '#fbe2d5', '#ffefdf'],
      ['#7785bc', '#7c87bd', '#7886b5', '#8c9bc8', '#9ba0ce', '#a4b9cf'],
      ['#3b578a', '#425987', '#355381', '#436494', '#5477a6', '#6583ae'],
    ][climate]
    const rand = rng(8763 + (campaign ? get('delivery') * 719 : long ? get('winterRoad') * 719 : 0))
    homes = []
    phone = campaign ? app.py > app.px * 1.02 : app.phone
    document.body.classList.toggle('wideRoute', !phone)
    const scale = phone
      ? Math.min(app.px / 212, app.py / 385)
      : Math.min(app.px / 391, app.py / 253)
    pixel = campaign
      ? phone
        ? Math.min(app.px / 211, (app.py - 80) / 318)
        : Math.min(app.px / 397, (app.py - (app.py > 400 ? 88 : 4)) / 247)
      : Math.max(0.65, scale)
    W = Math.ceil(app.px / pixel)
    H = Math.ceil(app.py / pixel)
    unit = phone ? 18 : 22
    X = Math.floor(W / 2 - (phone ? 4.5 : 7) * unit)
    Y = Math.floor(H / 2 - (phone ? 7 : 4.7) * unit)
    const backdrop = surface(W, H)
    g = backdrop
    g.imageSmoothingEnabled = false
    box(0, 0, W, H, snow[0])
    for (let i = 0; i < 420; i++) {
      const x = rand() * W,
        y = rand() * H
      disk(x, y, Math.round(3 + rand() * 19), snow[1 + (i % 3)])
    }
    for (let i = 0; i < 4700; i++)
      box(rand() * W, rand() * H, 1 + rand() * 2, 1, snow[i % 3 ? 4 : 5])
    const road = []
    for (let i = 0; i < 8; i++) {
      const [x, y] = point('stop', i),
        [u, v] = point('stop', i + 1)
      const n = Math.hypot(u - x, v - y)
      for (let j = 0; j <= n; j += 2) road.push([x + ((u - x) * j) / n, y + ((v - y) * j) / n])
    }
    stream = get('winter') ? crossing(point) : []
    frozen = !!e.frozen()
    const forbidden = road.concat(
      stream,
      Array.from({ length: 10 }, (_, i) => point('post', i)),
    )
    const forest = []
    for (let i = 0; i < 900; i++) {
      const x = Math.floor(rand() * W),
        y = Math.floor(rand() * H + 18)
      if (
        forbidden.some(([a, b]) => Math.abs(x - a) < 15 && Math.abs(y - b) < 18) ||
        forest.some(([a, b]) => Math.abs(x - a) < 9 && Math.abs(y - b) < 9)
      )
        continue
      if (rand() < 0.4 && x > 30 && x < W - 30 && y > 35 && y < H - 32) continue
      forest.push([x, y])
    }
    for (const [x, y] of forest.sort((a, b) => a[1] - b[1])) {
      const k = rand()
      box(x - 8, y - 2, 15, 4, climate === 2 ? '#b47a85' : climate === 4 ? '#283860' : '#6491c5')
      if (k < 0.93)
        sprite(
          pine,
          x,
          y,
          k < 0.28
            ? { a: '#b6dafe', b: '#7aa5d2', c: '#4779af', d: '#274377' }
            : climate === 1
              ? { a: '#b6f0ed', b: '#85d0cf', c: '#518e99', d: '#337585' }
              : climate === 2
                ? { a: '#fff2d6', b: '#f1caad', c: '#d78367', d: '#8e556d' }
                : climate === 3
                  ? { a: '#e0dfff', b: '#adaadb', c: '#807bc3', d: '#473e8a' }
                  : climate === 4
                    ? { a: '#97b5e3', b: '#667ebb', c: '#364987', d: '#212960' }
                    : {},
          rand() < 0.81 ? 1 : 1.35,
        )
      else {
        sprite(cottage, x, y, {}, 0.87)
        homes.push([x, y])
      }
    }
    for (let layer = 0; layer < 4; layer++)
      for (const [x, y] of road)
        disk(
          x,
          y + (layer ? 0 : 1),
          [10, 9, 7, 5][layer],
          ['#6087bb', '#e1eef6', '#b79887', '#ccb098'][layer],
        )
    for (const [x, y] of road) {
      if (rand() < 0.38) box(x + rand() * 8 - 4, y + rand() * 8 - 4, 2, 1, '#a18274')
      if (rand() < 0.4) box(x + rand() * 9 - 4, y + rand() * 9 - 4, 1, 1, '#f1dab9')
    }
    if (stream.length)
      paintRiver(
        stream,
        frozen,
        point,
        unit,
        phone,
        { disk, box },
        campaign ? (get('bridgeX') < 0 ? null : pt(get('bridgeX'), get('bridgeY'))) : undefined,
      )
    for (const k of [1, 2, 3, 4, 5, 6, 7]) {
      const [x, y] = point('stop', k)
      const d = k % 2 === 0 ? 10 : -10
      box(x + d - 1, y - 7, 2, 8, ink)
      box(x + d - 2, y - 9, 4, 4, sun)
      box(x + d - 3, y - 10, 6, 1, ink)
    }
    if (campaign) {
      const side = Array.from(a['dispatchRun.role'].slice(0, get('convoy'))).includes(5)
      for (const index of side ? [0, get('earlyGate')] : [0]) {
        const [u, v] = point('stop', index)
        for (let l = 0; l < 7; l++) {
          if (phone) box(u - 6 + l, v - 3 + l, 13 - l * 2, 2, index === 0 ? '#802845' : '#be4836')
          else box(u - 3 + l, v - 6 + l, 2, 13 - l * 2, index === 0 ? '#802845' : '#be4836')
        }
      }
    }
    const [u, v] = point('stop', 8)
    disk(u, v, 13, '#ecf7ff')
    sprite(cottage, u, v + 3, {}, 1.35)
    box(u + 10, v - 26, 1, 20, ink)
    box(u + 11, v - 25, 10, 6, '#e74347')
    box(u + 13, v - 24, 5, 3, '#fffada')
    bg = g.canvas
    g = surface(W, H)
    g.imageSmoothingEnabled = false
    position()
  }
  function draw(t) {
    if (
      !bg ||
      frozen !== !!e.frozen() ||
      (!campaign &&
        ground !== (long ? long.climate : Math.floor(Math.max(0, get('wave') - 1) / 2) * 2))
    )
      layout()
    fx.frame(t - seen)
    seen = t
    g.setTransform(1, 0, 0, 1, Math.round(fx.shake.x), Math.round(fx.shake.y))
    g.drawImage(bg, 0, 0)
    // Shadows of slow clouds.
    g.fillStyle = '#17346b12'
    for (let i = 0; i < 3; i++) {
      const cx = ((t * 5 + i * W * 0.47) % (W * 1.6)) - W * 0.3,
        cy = H * (0.22 + 0.29 * i)
      for (const [dx, dy, r] of [
        [-26, 3, 24],
        [0, -5, 32],
        [29, 4, 26],
      ]) {
        g.beginPath()
        g.ellipse(cx + dx, cy + dy, r, r * 0.55, 0, 0, tau)
        g.fill()
      }
    }
    if (stream.length) {
      if (!frozen) {
        const extent = Math.ceil((e.iceLeft() * unit) / 2)
        for (let i = 0; i < extent; i++) {
          const [sx, sy] = stream[i]
          disk(sx, sy, 5, '#8de1ee')
        }
      }
      glints(stream, frozen, t, box)
    }
    const selected = get('selected'),
      moving = get('sled'),
      travel = get('travel')
    const [u, v] = point('post', selected),
      r = (campaign ? e.dispatchReach() : e.radius(selected)) * unit
    function perimeter(r, color, weight = 1) {
      for (let i = 0; i < 88; i++) {
        const angle = (i / 88) * tau + t * 0.14
        const cx = u + Math.cos(angle) * r,
          cy = v + Math.sin(angle) * r
        box(cx - 0.45, cy - 0.45, weight + 1, weight + 1, '#24436880')
        box(cx, cy, weight, weight, color)
      }
    }
    const empty = !a['post.kind'][selected]
    g.fillStyle = '#fffb8121'
    g.beginPath()
    g.arc(u, v, r, 0, tau)
    g.fill()
    if (campaign) {
      const range = e.dispatchReach() * unit
      perimeter(range, colors[a['dispatchCrew.kind'][get('crewChoice')]], 1.3)
    } else if (moving >= 0) {
      perimeter(r, '#fff781', 2)
      if (empty) {
        const [fx, fy] = point('post', moving)
        const steps = Math.ceil(Math.hypot(u - fx, v - fy) / 6)
        for (let i = 0; i < steps; i++) {
          const offset = (i + ((t * 3) % 1)) / steps
          box(fx + (u - fx) * offset, fy + (v - fy) * offset, 3, 3, ink)
          box(fx + (u - fx) * offset, fy + (v - fy) * offset, 2, 2, sun)
        }
      }
    } else if (empty) {
      perimeter(e.reach(1, 1) * unit, colors[1], get('planned') === 1 ? 2 : 1)
      perimeter(e.reach(2, 1) * unit, '#d7fafd', get('planned') === 1 ? 1 : 2)
    } else perimeter(r, '#ffee86', 1.5)
    const list = []
    for (let i = 0; i < 10; i++) {
      const [x, y] = point('post', i)
      const k = a['post.kind'][i],
        act = selected === i
      disk(x, y + 1, 8, '#31507b')
      disk(x, y, 8, act ? '#fff5b4' : '#cce8ff')
      if (campaign && get('stormTime') && a['post.x'][i] >= 8 !== !!get('dusk')) {
        disk(x, y, 7, '#5d819f')
        for (let d = -3; d <= 3; d++) {
          box(x + d, y + d, 2, 2, paper)
          box(x + d, y - d, 2, 2, paper)
        }
      } else if (k === 0) {
        disk(x, y, 6, act ? '#eea436' : moving >= 0 ? '#158c9f' : '#5078a3')
        if (moving >= 0) box(x - 1, y - 12, 3, 3, sun)
        box(x - 3, y - 1, 7, 3, paper)
        box(x - 1, y - 3, 3, 7, paper)
      } else {
        const riding = travel > 0 && get('destination') === i
        const [startX, startY] = riding ? point('post', get('origin')) : [x, y]
        const remaining = riding ? travel / 45 : 0
        const px = x + (startX - x) * remaining,
          py = y + (startY - y) * remaining
        list.push([
          py,
          () => {
            if (riding) {
              box(px - 11, py + 5, 23, 2, ink)
              box(px - 9, py + 3, 19, 2, sun)
              box(px + 11, py + 3, 2, 3, ink)
            }
            sprite(
              tower,
              px,
              py + 3,
              { r: colors[k], b: ['', '#ddb481', '#88d3ef', '#bf8587'][k] },
              1.16,
            )
            for (let l = 0; l < a['post.level'][i]; l++) box(px - 6 + l * 4, py - 15, 3, 2, sun)
          },
        ])
      }
    }
    for (let i = 0; i < 36; i++) {
      if (a['thief.life'][i] <= 0) continue
      const [x, y] = point('thief', i),
        k = a['thief.enemy'][i]
      const tint = a['thief.hidden'][i]
        ? { r: '#fff7dd', g: '#648bb1' }
        : a['thief.burn'][i] > 0
          ? { g: '#ff4b37', r: sun }
          : long && a['raider.bear'][i]
            ? { g: '#5d83b8', b: '#dff4ff', r: '#b8e9ff', f: '#8fb4d8' }
            : a['thief.ice'][i] > 0
              ? { g: '#286ece', r: '#6effff' }
              : {}
      const cargo = !!a['thief.parcels'][i]
      const size = k === 3 ? 1.44 : cargo ? 1.2 : k === 2 ? 1.1 : 1
      list.push([
        y,
        () => {
          box(x - 5, y + 2, 10, 2, '#705a64')
          if (a['thief.skater'][i]) {
            box(x - 6, y + 3, 12, 1, '#edffff')
            box(x - 5, y + 5, 9, 1, '#bbe8f7')
          }
          sprite(
            k === 1 ? fox : k > 1 ? big : wolf,
            x,
            y + 3 + Math.sin(z * 0.27 + i) * 1.5,
            tint,
            size,
          )
          if (cargo) sprite(satchel, x + 6, y - 5, {}, 0.96)
          const top = y - 13 * size - (k >= 2 ? 4 : 0)
          if (cargo && get('winter')) {
            for (let j = 0; j < 4; j++) {
              box(x - 4 + j, top - 7 + j, 9 - 2 * j, 2, ink)
              box(x - 3 + j, top - 7 + j, 7 - 2 * j, 1, sun)
            }
          }
          box(x - 6, top, 12, 2, ink)
          box(
            x - 6,
            top,
            (12 * a['thief.life'][i]) / a['thief.initial'][i],
            2,
            k === 3 ? '#ff6b52' : '#9afc69',
          )
        },
      ])
    }
    list.sort((a, b) => a[0] - b[0]).forEach(([, draw]) => draw())
    for (let i = 0; i < 10; i++) {
      const f = a['post.flash'][i]
      if (!f) continue
      const [x, y] = point('post', i),
        k = a['post.kind'][i],
        [u, v] = pt(a['post.hitX'][i], a['post.hitY'][i])
      // The muzzle of the tower lights for a moment.
      disk(x, y - 9, Math.round(1 + f * 0.4), k === 2 ? '#e1fdff' : '#fff79a')
      if (k !== 3) disk(u, v, 2, k === 2 ? '#e1fdff' : '#fff79a')
    }
    fx.paint(g, box, disk)
    for (let i = 0; i < 8; i++) {
      if (!a['bag.count'][i]) continue
      const [x, y] = point('bag', i)
      disk(x, y + 1, 10, ink)
      disk(x, y, 9, sun)
      disk(x, y, 8, '#fffada')
      sprite(satchel, x, y + 5 + Math.sin(t * 5 + i) * 0.76, {}, 1.17)
      box(x - 1, y - 14, 3, 3, '#fffa8c')
    }
    const [x, y] = point('stop', 8)
    for (let j = 0; j < 6; j++) {
      const h = (j * 6 + t * 12) % 31
      disk(x + 8 + Math.sin(h * 0.23) * 2, y - 22 - h, Math.floor(h * 0.12), '#d0e4f2ac')
    }
    for (let i = 0; i < 220; i++)
      box(
        (i * 71.36 + Math.sin(t + i) * 4 + t * 6) % W,
        (i * 53.47 + t * (12 + (i % 14))) % H,
        i % 5 ? 1 : 2,
        i % 5 ? 1 : 2,
        i % 4 ? '#f7ffffa0' : 'white',
      )
    fx.lights(g, [0, 0, 0.35, 0.6, 1][ground] ?? 0, t, homes)
    if (ground === 4) aurora(g, W, H, t)
    if (fx.alarm > 0) {
      const red = g.createRadialGradient(W / 2, H / 2, H * 0.4, W / 2, H / 2, W * 0.62)
      red.addColorStop(0, '#e7434700')
      red.addColorStop(1, '#e74347')
      g.globalAlpha = fx.alarm * 0.42
      g.fillStyle = red
      g.fillRect(0, 0, W, H)
      g.globalAlpha = 1
    }
    app.g.imageSmoothingEnabled = false
    app.g.drawImage(g.canvas, 0, 0, app.w, app.h)
  }
  function update(dt) {
    if (long) long.follow(dt)
    if (get('phase') === 1 && get('sled') < 0 && !guide.open) {
      delta += dt * rate * 60
      while (delta >= 1) {
        if (long) e.winterTick()
        else e.tick()
        z++
        delta--
      }
      sync()
    } else if (long) sync()
  }
  function press(p) {
    let best = unit * 0.86,
      chosen = -1
    for (let i = 0; i < 10; i++) {
      const [x, y] = point('post', i),
        d = Math.hypot((p.x / app.w) * W - x, (p.y / app.h) * H - y)
      if (d < best) {
        best = d
        chosen = i
      }
    }
    if (get('phase') < 0 || get('phase') >= 2) return
    if (chosen >= 0) {
      e.choose(chosen)
      sync()
    }
  }
  function reset() {
    const winter = !!get('winter')
    if (guide.open) guide.close()
    if (long) long.open()
    else e.init()
    if (winter) e.route(1)
    fx.reset()
    bg = null
    prev = ''
    delta = 0
    z = 0
    sync()
  }
  if (long) {
    long.retry = reset
    long.refresh = sync
  }
  reset()
  return {
    draw,
    update,
    press,
    reset,
    result: () =>
      long ? null : get('phase') === 2 ? ['won'] : get('phase') === -1 ? ['lost'] : null,
    resize() {
      bg = null
    },
    pause(on) {
      extra.inert = on
      app.bar.inert = on
    },
    key(code, ev) {
      if (get('phase') !== 0 && get('phase') !== 1 && code !== 'Space') return
      if (ev?.target?.closest('.mailZone, #tools button') && code === 'Space') {
        ev.target.click()
        return
      }
      if (code === 'Space' && !next.hidden) next.click()
      if (code === 'ArrowLeft' || code === 'ArrowRight') {
        e.choose((get('selected') + (code === 'ArrowLeft' ? 9 : 1)) % 10)
        sync()
      }
      if (/^Digit[123]$/.test(code)) {
        const b = buttons[Number(code.at(-1)) - 1]
        if (!b.hidden) b.click()
      }
      if (code === 'KeyU' && !up.hidden) up.click()
      if (code === 'KeyM' && !haul.hidden) haul.click()
      if (code === 'KeyR' && !forecast.hidden) forecast.click()
    },
  }
}
