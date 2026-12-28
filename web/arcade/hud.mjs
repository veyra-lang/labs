import { modes, maps, cast, weapons, teamNames } from './i18n.mjs'
import { ico } from './icons.mjs'
const clamp = (v, a, b) => Math.max(a, Math.min(v, b))
const color = ['#49ecff', '#ff8154']
const pad = n => String(n).padStart(2, '0')
const seconds = n => Math.ceil(n / 60)
function time(n) {
  const sec = Math.max(0, seconds(n))
  return Math.floor(sec / 60) + ':' + pad(sec % 60)
}
function set(el, key, value) {
  if (el[key] !== value) el[key] = value
}
export function hud(root, c) {
  const { vm, view, me } = c,
    { a, s, e } = vm,
    p = a.player,
    L = +c.ru,
    t = (x, y) => (L ? y : x)
  const bit = (n, icoName, text, cls = '') =>
    '<button aria-label="' +
    text +
    '" class="touchButton ' +
    cls +
    '" data-bit="' +
    n +
    '">' +
    ico(icoName) +
    '</button>'
  const touch = c.o.touch
    ? '<div class="touch"><div id="stick"><i></i></div>' +
      bit(1, 'aim', t('Fire', 'Огонь'), 'fire') +
      bit(2, 'jump', t('Jump', 'Прыжок'), 'jump') +
      bit(4, 'bolt', t('Dash', 'Рывок'), 'dash') +
      bit(16, 'aim', t('Aim', 'Прицел'), 'scope') +
      bit(64, 'down', t('Crouch', 'Присесть'), 'duck') +
      bit(8, 'reload', t('Reload', 'Перезарядить'), 'reload') +
      bit(-1, 'gun', t('Swap', 'Сменить'), 'swap') +
      bit(32, 'can', t('Throw', 'Бросить'), 'throw') +
      bit(128, 'gear', t('Use', 'Действие'), 'use') +
      '</div>'
    : ''
  root.innerHTML =
    '<div class="hud' +
    (c.o.touch ? ' mobile' : '') +
    '"><div id="vignette"></div><div id="scope"></div><div id="markers"></div>' +
    '<div class="scoreline"><div id="leftscore"></div><div class="clock"><b id="timer"></b><small>' +
    modes[s.mode][L] +
    '</small></div><div id="rightscore"></div></div>' +
    '<div class="radar"><canvas id="radar" width="220" height="172"></canvas><small>' +
    maps[s.area][L] +
    '</small></div>' +
    '<div class="hudButtons"><span id="latency"></span><button aria-label="' +
    t('Scoreboard', 'Таблица') +
    '" data-act="board">' +
    ico('list') +
    '</button><button aria-label="' +
    t('Pause', 'Пауза') +
    '" data-act="pause">' +
    ico('pause') +
    '</button></div>' +
    '<div id="goal"></div><div id="feed"></div><div id="reticle"><i></i><i></i><i></i><i></i></div><div id="confirmed">×</div><div id="scorepop"></div><div id="dead"></div>' +
    '<div class="health"><div class="life">' +
    ico('heart') +
    '<b id="hp"></b><div class="hpbar"><span id="hpbar"></span></div></div><div class="life guard">' +
    ico('shield') +
    '<b id="shield"></b><div class="hpbar"><span id="shieldbar"></span></div></div></div>' +
    '<div class="abilities"><b id="dash">' +
    ico('bolt') +
    '<span></span></b><b id="bomb">' +
    ico('can') +
    '<span></span></b></div>' +
    '<div class="ammo"><span id="blaster"></span><div>' +
    ico('gun') +
    '<b id="ammo"></b><small id="clip"></small></div></div>' +
    '<div id="guide"></div>' +
    touch +
    '</div>'
  const ids = Object.fromEntries([...root.querySelectorAll('[id]')].map(e => [e.id, e]))
  const text = (key, value) => set(ids[key], 'textContent', String(value))
  const html = (key, value) => set(ids[key], 'innerHTML', value)
  const feed = []
  const mates = e.together()
  const blink = key => {
    ids[key].style.animation = 'none'
    void ids[key].offsetWidth
    ids[key].style.animation = ''
  }
  let flashUntil = 0,
    flashText = '',
    scoreUntil = 0,
    scoreText = '',
    oldRadar = 0,
    last = 0
  const playerName = i => (i === me ? t('You', 'Ты') : cast[p.skin[i]][L])
  function event(i) {
    const ev = a.event,
      kind = ev.type[i],
      from = ev.from[i],
      to = ev.to[i]
    if (kind === 3) {
      feed.unshift({
        label: playerName(to) + '  ›  ' + playerName(from),
        tick: s.clock,
        team: mates ? p.team[to] : +(to !== me),
      })
      feed.length = Math.min(4, feed.length)
      if (to === me) {
        const chain = p.chain[me]
        scoreUntil = s.clock + 99
        scoreText =
          chain < 2
            ? playerName(from) + '  +100'
            : (chain === 2
                ? t('Double pop!', 'Два хлопка!')
                : chain === 3
                  ? t('Triple fizz!', 'Тройная пена!')
                  : t('Soda storm!', 'Пенный шторм!')) +
              ' ×' +
              chain
        blink('scorepop')
      }
    }
    if (kind === 11 && from === me) {
      scoreUntil = s.clock + 44
      scoreText = t('Pressure +1', 'Давление +1')
      blink('scorepop')
    }
    if ((kind === 8 || kind === 9 || kind === 10) && from === me) {
      flashUntil = s.clock + 90
      flashText =
        kind === 8
          ? [t('Heart', 'Сердце'), t('Shield', 'Щит'), t('Speed boost', 'Ускорение')][ev.value[i]]
          : kind === 9
            ? t('Scored!', 'Очко!')
            : t('Go!', 'Вперёд!')
    }
  }
  const terrain = document.createElement('canvas')
  terrain.width = s.nx
  terrain.height = s.nz
  const lines = terrain.getContext('2d')
  for (let j = 0; j < s.nx * s.nz; j++) {
    const n = a.offsets[j],
      end = a.offsets[j + 1]
    if (n === end) continue
    const base = a.spans[n * 2]
    lines.fillStyle = base > 1.5 ? '#756d93' : end - n > 1 ? '#574d75' : '#393359'
    lines.fillRect(j % s.nx, Math.floor(j / s.nx), 1, 1)
  }
  function radar() {
    const ctx = ids.radar.getContext('2d')
    const sx = 220 / (s.cell * s.nx),
      sz = 172 / (s.cell * s.nz)
    ctx.clearRect(0, 0, 220, 172)
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(terrain, 0, 0, 220, 172)
    const dot = (x, z, size, fill) => {
      ctx.fillStyle = fill
      ctx.fillRect((x - s.minX) * sx - size / 2, (z - s.minZ) * sz - size / 2, size, size)
    }
    for (let i = 0; i < s.population; i++) {
      if (i === me || !p.alive[i]) continue
      const friend = mates && p.team[i] === p.team[me]
      if (friend || s.clock - p.lastShot[i] < 40)
        dot(p.x[i], p.z[i], 7, friend ? color[p.team[i]] : '#ff644e')
    }
    const marks =
      s.mode === 2
        ? [0, 1]
        : s.mode === 3
          ? [2, 3, 4]
          : s.mode === 6
            ? [0, 1, 3]
            : s.mode === 7
              ? [5]
              : []
    for (const n of marks) dot(a.site.x[n], a.site.z[n], 10, n < 2 ? color[n] : '#ffdf4a')
    ctx.save()
    ctx.translate((p.x[me] - s.minX) * sx, (p.z[me] - s.minZ) * sz)
    ctx.rotate(c.input.yaw)
    ctx.fillStyle = '#fffded'
    ctx.beginPath()
    ctx.moveTo(0, -12)
    ctx.lineTo(8, 8)
    ctx.lineTo(0, 4)
    ctx.lineTo(-8, 8)
    ctx.fill()
    ctx.restore()
  }
  const pool = []
  let count = 0
  function marker(x, y, z, label, tint, edge = true) {
    const point = view.project(x, y, z)
    const d = Math.hypot(x - p.x[me], z - p.z[me])
    if (!point && !edge) return
    let dx = point?.[0],
      dy = point?.[1]
    if (!point) {
      const theta = Math.atan2(x - p.x[me], p.z[me] - z) - c.input.yaw
      dx = Math.sin(theta) < 0 ? 0.04 : 0.96
      dy = 0.48
    }
    if (!edge && (dx < 0.01 || dx > 0.99 || dy < 0.13 || dy > 0.86)) return
    if (edge && d < 1.6) return
    let el = pool[count++]
    if (!el) {
      el = document.createElement('div')
      ids.markers.append(el)
      pool.push(el)
    }
    el.style.display = ''
    el.style.left = clamp(dx, 0.06, 0.94) * 100 + '%'
    el.style.top = clamp(dy, 0.2, 0.77) * 100 + '%'
    el.style.color = tint
    el.className = edge ? 'objective' : 'friend'
    set(el, 'textContent', label + (edge ? ' ' + Math.ceil(d) + 'm' : ''))
  }
  function updateMarkers() {
    count = 0
    const other = 1 - p.team[me]
    const label = (index, name, color) =>
      marker(a.site.x[index], a.site.y[index] + 2.7, a.site.z[index], name, color)
    if (s.mode === 2) {
      for (let n = 0; n < 2; n++) {
        const owner = a.banner.owner[n]
        if (owner === me) label(1 - n, t('HOME', 'БАЗА'), color[1 - n])
        else if (owner >= 0)
          marker(p.x[owner], p.y[owner] + 2.45, p.z[owner], t('FLAG', 'ФЛАГ'), color[n])
        else
          marker(
            a.banner.x[n],
            a.banner.y[n] + 2.3,
            a.banner.z[n],
            n === other ? t('TAKE', 'ВЗЯТЬ') : t('BASE', 'БАЗА'),
            color[n],
          )
      }
    }
    if (s.mode === 3)
      for (let k = 0; k < 3; k++) {
        const n = a.beacon.owner[k],
          progress = Math.abs(a.beacon.pull[k])
        label(
          k + 2,
          'ABC'[k] + (progress && progress < 100 ? ' ' + progress + '%' : ''),
          color[n] ?? '#ffde55',
        )
      }
    if (s.mode === 6) {
      const k = s.carrier
      if (k === me) label(other, t('DROP', 'СЮДА'), color[other])
      else if (k >= 0) marker(p.x[k], p.y[k] + 3, p.z[k], t('CAN', 'БАНКА'), '#ffdf40')
      else if (!s.active) label(3, t('CAN', 'БАНКА'), '#ffdf40')
    }
    if (s.mode === 7) label(5, t('FOUNTAIN', 'ФОНТАН'), '#ffdf40')
    for (let j = 0; j < s.population; j++) {
      if (j === me || !p.alive[j]) continue
      const friend = mates && p.team[j] === p.team[me]
      const echo = p.cheers[j] > 0
      if (!friend && !echo) continue
      marker(
        p.x[j],
        p.y[j] + e.height(j) + 0.52,
        p.z[j],
        echo ? 'GG!' : '◆',
        friend ? color[p.team[me]] : '#ffce39',
        false,
      )
    }
    for (let i = count; i < pool.length; i++) pool[i].style.display = 'none'
  }
  function update(now) {
    if (now - last < 25) return
    last = now
    if (now - oldRadar > 100) {
      radar()
      oldRadar = now
    }
    if (mates) {
      text('leftscore', s.scoreA)
      text('rightscore', s.scoreB)
    } else {
      text('leftscore', p.score[me])
      text('rightscore', s.goal)
    }
    text('timer', time(s.duration - s.clock))
    text('latency', c.ping ? Math.round(c.ping) + ' ms' : '')
    text('hp', p.hp[me])
    text('shield', p.shield[me])
    text('ammo', p.ammo[me])
    ids.hpbar.style.width = clamp(p.hp[me], 0, 100) + '%'
    ids.shieldbar.style.width = clamp(p.shield[me] * 2, 0, 100) + '%'
    const gun = p.gun[me]
    text('clip', '/ ' + e.capacity(gun))
    text('blaster', p.loading[me] ? t('Reloading…', 'Зарядка…') : weapons[gun][L])
    for (const [key, value, hotkey] of [
      ['dash', p.dash[me], 'SHIFT'],
      ['bomb', p.tossing[me], 'Q'],
    ]) {
      const el = ids[key]
      if (c.o.touch) {
        const control = root.querySelector(
          key === 'dash' ? '.touchButton.dash' : '.touchButton.throw',
        )
        control.dataset.left = value > 0 ? String(seconds(value)) : ''
      }
      el.classList.toggle('cooling', value > 0)
      set(el.querySelector('span'), 'textContent', value > 0 ? String(seconds(value)) : hotkey)
      el.hidden = key === 'bomb' && s.mode === 4
    }
    const scoped = p.aim[me] && gun === 2 && p.alive[me]
    ids.scope.style.display = scoped ? 'block' : 'none'
    ids.vignette.style.opacity = p.hurt[me] / 27
    ids.confirmed.style.opacity = p.tagged[me] ? 1 : 0
    ids.reticle.style.transform =
      'translate(-50%,-50%) scale(' +
      (scoped ? 0.48 : p.aim[me] ? 0.72 : 1 + p.flashed[me] * 0.074) +
      ')'
    text('scorepop', scoreUntil > s.clock ? scoreText : '')
    const gone = !p.alive[me] && s.result === -2
    text('dead', gone ? t('Back in ', 'Возвращение через ') + seconds(p.respawn[me]) + '…' : '')
    let goal = t('First to ', 'До ') + s.goal
    if (s.mode === 5)
      goal =
        t('Wave ', 'Волна ') +
        s.wave +
        '/' +
        s.goal +
        (s.nextWave ? ' · ' + seconds(s.nextWave) : '')
    if (s.mode === 6)
      goal =
        (s.carrier === me
          ? t('Run! ', 'Беги! ') +
            seconds(s.fuse) +
            ' · ' +
            '◆'.repeat(s.charge) +
            '◇'.repeat(3 - s.charge)
          : s.carrier < 0
            ? t('Grab the can', 'Забери банку')
            : playerName(s.carrier) + ' · ' + seconds(s.fuse)) + ' / 12'
    let using = false
    if (s.mode === 7) {
      const my = p.team[me],
        needed = my === s.active
      using =
        needed &&
        Math.abs(p.y[me] - a.site.y[5]) < 1.75 &&
        Math.hypot(p.x[me] - a.site.x[5], p.z[me] - a.site.z[5]) < 2.55
      goal = needed
        ? my
          ? t('Stop the foam', 'Останови пену')
          : t('Start the fountain', 'Запусти фонтан')
        : t('Defend', 'Защищай')
      if (using)
        goal =
          (c.o.touch ? t('Hold gear', 'Удерживай шестерёнку') : t('Hold E', 'Удерживай E')) +
          ' · ' +
          Math.floor((my ? s.vent / 150 : s.charge / 120) * 100) +
          '%'
      if (s.active) goal += ' · ' + time(s.fuse)
    }
    text('goal', goal)
    if (c.o.touch) {
      const use = root.querySelector('.touchButton.use')
      use.hidden = !using
      root.querySelector('.touchButton.throw').hidden = s.mode === 4
      root.querySelector('.touchButton.swap').hidden = s.mode === 4
    }
    text(
      'guide',
      flashUntil > s.clock
        ? flashText
        : s.clock < 270
          ? modes[s.mode][2 + L]
          : p.protection[me]
            ? t('Shielded', 'Защита после старта')
            : s.mode === 7 && using
              ? t('Release fire to use', 'Отпусти огонь, чтобы включить')
              : '',
    )
    html(
      'feed',
      feed
        .filter(f => s.clock - f.tick < 220)
        .map(f => '<div style="border-color:' + color[f.team] + '">' + f.label + '</div>')
        .join(''),
    )
    updateMarkers()
  }
  return { update, event }
}
