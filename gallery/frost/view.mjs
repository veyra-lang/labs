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
  const { e, a, get, tr, extra, $ } = app
  let g,
    bg,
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
  const names = app.labels(['Стрелок', 'Лёд', 'Мортира'], ['Archer', 'Ice', 'Mortar'])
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
    zone('post-' + i, tr('Участок ', 'Plot ') + (i + 1), () => e.choose(i)),
  )
  const bags = Array.from({ length: 8 }, (_, i) =>
    zone('bag-' + i, tr('Поднять мешок ', 'Recover bag ') + (i + 1), () => e.recover(i)),
  )
  function place(node, kind, index, diameter) {
    const [x, y] = point(kind, index)
    const size = Math.max(35, Math.min(64, (unit * diameter * app.px) / W))
    node.style.width = node.style.height = size + 'px'
    node.style.left = (x / W) * 100 + '%'
    node.style.top = (y / H) * 100 + '%'
  }
  function position() {
    if (!W) return
    for (const [i, n] of posts.entries()) place(n, 'post', i, 1.3)
    for (const [i, n] of bags.entries()) if (a['bag.count'][i]) place(n, 'bag', i, 1.45)
  }
  const range = value => value.toFixed(2).replace('.', tr(',', '.'))
  const next = app.button(
    'wave',
    '',
    () => {
      const phase = get('phase')
      if (phase < 0 || phase === 2) reset()
      else if (get('loose')) e.recover(a['bag.count'].findIndex(v => v > 0))
      else e.start()
      sync()
    },
    'action',
  )
  const buttons = names.map((_, i) => {
    const b = app.button('build' + i, '', () => {
      if (!e.build(i + 1)) app.say(tr('Мало золота', 'Not enough gold'))
      sync()
    })
    app.localize(() => {
      b.innerHTML =
        '<strong>' +
        names[i] +
        ' ' +
        e.price(i + 1) +
        '</strong><small>' +
        tr('Радиус ', 'Range ') +
        range(e.reach(i + 1, 1)) +
        '</small>'
    })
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
  const pace = app.select(
    'fast',
    [
      [1, '1×'],
      [2, '2×'],
      [4, '4×'],
    ],
    s => (rate = +s),
  )
  app.localize(() => pace.setAttribute('aria-label', tr('Скорость', 'Speed')))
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
    ].join()
    if (prev === state) return
    prev = state
    hud.innerHTML =
      '<b id="safeMail">' +
      tr('ПОЧТА ', 'MAIL ') +
      home +
      '/8</b><em>' +
      tr('ВОЛНА ', 'WAVE ') +
      q +
      '/6</em><strong>' +
      coin +
      ' G</strong>'
    const end = p < 0 || p === 2
    mailStatus.hidden = end || (!loose && !stolen && !lost)
    mailStatus.textContent =
      tr('У налётчиков ', 'Carried ') +
      stolen +
      ' · ' +
      tr('На снегу ', 'Dropped ') +
      loose +
      ' · ' +
      tr('Унесли ', 'Lost ') +
      lost
    coach.classList.toggle('end', end)
    if (end) {
      coach.innerHTML =
        '<b>' +
        (p === 2 ? tr('Почта доставлена', 'Mail delivered') : tr('Почта потеряна', 'Mail lost')) +
        '</b><span>' +
        tr('Дома ', 'Safe ') +
        home +
        '/8 · ' +
        tr('Возвращено ', 'Recovered ') +
        get('rescued') +
        '</span>'
    } else if (loose)
      coach.textContent = tr(
        'Нажми на мешок в снегу, чтобы вернуть письма.',
        'Tap a bag in the snow to return its letters.',
      )
    else if (stolen)
      coach.textContent = tr(
        'Перехвати налётчика с письмами на обратном пути.',
        'Stop the carrier before it gets back to the woods.',
      )
    else if (type)
      coach.textContent =
        names[type - 1] +
        ' ' +
        ['', 'I', 'II', 'III'][lvl] +
        ' · ' +
        tr('радиус ', 'range ') +
        range(e.radius(n)) +
        ' · ' +
        tr(
          ['', 'частые выстрелы', 'замедление', 'удар по площади'],
          ['', 'rapid fire', 'slows raiders', 'hits a group'],
        )[type]
    else
      coach.textContent = tr(
        'Выбери участок + и построй башню. У стрелка дальний круг.',
        'Pick a + plot and build a tower. The outer ring is the archer’s range.',
      )
    next.textContent = end
      ? tr('Заново', 'Retry')
      : loose
        ? tr('Поднять мешок', 'Recover bag')
        : p === 1
          ? tr('Волна идёт', 'Wave active')
          : tr('Волна ', 'Wave ') + (q + 1)
    next.disabled = p === 1 && !loose
    buttons.forEach((b, i) => {
      b.hidden = !!type || end || p === 3
      b.disabled = coin < e.price(i + 1)
      b.classList.toggle('planned', get('planned') === i + 1)
    })
    sell.hidden = up.hidden = !type || end || p === 3
    up.disabled = lvl === 3 || e.cost() > coin
    up.textContent = lvl === 3 ? tr('Максимум', 'Maximum') : tr('Улучшить ', 'Upgrade ') + e.cost()
    sell.textContent = tr('Продать ', 'Sell ') + e.refund()
    for (const [i, b] of posts.entries()) {
      b.disabled = end || p === 3
      b.setAttribute('aria-pressed', String(i === n))
      const kind = a['post.kind'][i]
      const text =
        tr('Участок ', 'Plot ') +
        (i + 1) +
        (kind ? ' · ' + names[kind - 1] + ' ' + a['post.level'][i] : '')
      b.setAttribute('aria-label', text)
      b.title = text
    }
    for (const [i, b] of bags.entries()) {
      const amount = a['bag.count'][i]
      b.hidden = !amount || end
      if (amount) {
        const label = tr('Поднять мешок. Писем ', 'Recover mail bag. Letters ') + amount
        b.title = label
        b.setAttribute('aria-label', label)
      }
    }
    pace.disabled = end
    tally.hidden = !end && p !== 3
    if (!tally.hidden)
      tally.textContent =
        tr('Остановлено ', 'Stopped ') +
        get('caught') +
        ' · ' +
        tr('Унесено писем ', 'Letters lost ') +
        lost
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
  const cache = new Map()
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
    const rand = rng(8763)
    phone = app.phone
    const scale = phone
      ? Math.min(app.px / 212, app.py / 385)
      : Math.min(app.px / 391, app.py / 253)
    pixel = Math.max(0.65, scale)
    W = Math.ceil(app.px / pixel)
    H = Math.ceil(app.py / pixel)
    unit = phone ? 18 : 22
    X = Math.floor(W / 2 - (phone ? 4.5 : 7) * unit)
    Y = Math.floor(H / 2 - (phone ? 7 : 4.7) * unit)
    const backdrop = surface(W, H)
    g = backdrop
    g.imageSmoothingEnabled = false
    box(0, 0, W, H, '#83afd9')
    for (let i = 0; i < 420; i++) {
      const x = rand() * W,
        y = rand() * H
      disk(x, y, Math.round(3 + rand() * 19), ['#85b1db', '#8cbae0', '#97c1e6'][i % 3])
    }
    for (let i = 0; i < 4700; i++)
      box(rand() * W, rand() * H, 1 + rand() * 2, 1, i % 3 ? '#a1c9e6' : '#bedfed')
    const road = []
    for (let i = 0; i < 8; i++) {
      const [x, y] = point('stop', i),
        [u, v] = point('stop', i + 1)
      const n = Math.hypot(u - x, v - y)
      for (let j = 0; j <= n; j += 2) road.push([x + ((u - x) * j) / n, y + ((v - y) * j) / n])
    }
    const forbidden = road.concat(Array.from({ length: 10 }, (_, i) => point('post', i)))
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
      box(x - 8, y - 2, 15, 4, '#6491c5')
      if (k < 0.93)
        sprite(
          pine,
          x,
          y,
          k < 0.28 ? { a: '#b6dafe', b: '#7aa5d2', c: '#4779af', d: '#274377' } : {},
          rand() < 0.81 ? 1 : 1.35,
        )
      else sprite(cottage, x, y, {}, 0.87)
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
    for (const k of [1, 2, 3, 4, 5, 6, 7]) {
      const [x, y] = point('stop', k)
      const d = k % 2 === 0 ? 10 : -10
      box(x + d - 1, y - 7, 2, 8, ink)
      box(x + d - 2, y - 9, 4, 4, sun)
      box(x + d - 3, y - 10, 6, 1, ink)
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
    if (!bg) layout()
    g.drawImage(bg, 0, 0)
    const selected = get('selected')
    const [u, v] = point('post', selected),
      r = e.radius(selected) * unit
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
    if (empty) {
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
      if (k === 0) {
        disk(x, y, 6, act ? '#eea436' : '#5078a3')
        box(x - 3, y - 1, 7, 3, paper)
        box(x - 1, y - 3, 3, 7, paper)
      } else
        list.push([
          y,
          () => {
            sprite(
              tower,
              x,
              y + 3,
              { r: colors[k], b: ['', '#ddb481', '#88d3ef', '#bf8587'][k] },
              1.16,
            )
            for (let l = 0; l < a['post.level'][i]; l++) box(x - 6 + l * 4, y - 15, 3, 2, sun)
          },
        ])
    }
    for (let i = 0; i < 36; i++) {
      if (a['thief.life'][i] <= 0) continue
      const [x, y] = point('thief', i),
        k = a['thief.enemy'][i]
      const tint = a['thief.hidden'][i]
        ? { r: '#fff7dd', g: '#648bb1' }
        : a['thief.burn'][i] > 0
          ? { g: '#ff4b37', r: sun }
          : a['thief.ice'][i] > 0
            ? { g: '#286ece', r: '#6effff' }
            : {}
      const size = k === 3 ? 1.44 : k === 2 ? 1.1 : 1
      list.push([
        y,
        () => {
          box(x - 5, y + 2, 10, 2, '#705a64')
          sprite(
            k === 1 ? fox : k > 1 ? big : wolf,
            x,
            y + 3 + Math.sin(z * 0.27 + i) * 1.5,
            tint,
            size,
          )
          if (a['thief.parcels'][i] > 0) sprite(satchel, x + 6, y - 5, {}, 0.87)
          const top = y - 13 * size - (k >= 2 ? 4 : 0)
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
      for (let j = 0; j < 20; j++) {
        const o = j / 20
        box(x + (u - x) * o, y - 8 + (v - y + 6) * o, 2, 2, colors[k])
      }
      disk(u, v, Math.round(1 + f * (k === 3 ? 1 : 0.4)), k === 2 ? '#e1fdff' : '#fff79a')
    }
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
    app.g.imageSmoothingEnabled = false
    app.g.drawImage(g.canvas, 0, 0, app.w, app.h)
  }
  function update(dt) {
    if (get('phase') === 1) {
      delta += dt * rate * 60
      while (delta >= 1) {
        e.tick()
        z++
        delta--
      }
      sync()
    }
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
    e.init()
    prev = ''
    delta = 0
    z = 0
    sync()
  }
  reset()
  return {
    language() {
      prev = ''
      sync()
    },
    draw,
    update,
    press,
    reset,
    resize() {
      bg = null
    },
    pause(on) {
      extra.inert = on
      app.bar.inert = on
    },
    key(code, ev) {
      if (get('phase') !== 0 && get('phase') !== 1 && code !== 'Space') return
      if (ev?.target?.closest('.mailZone') && code === 'Space') {
        ev.target.click()
        return
      }
      if (code === 'Space' && !next.hidden) next.click()
      if (code === 'ArrowLeft' || code === 'ArrowRight') {
        e.choose((get('selected') + (code === 'ArrowLeft' ? 9 : 1)) % 10)
        sync()
      }
      if (/^Digit[123]$/.test(code)) buttons[Number(code.at(-1)) - 1].click()
      if (code === 'KeyU') up.click()
    },
  }
}
