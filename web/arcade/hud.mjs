import { modes, maps, cast, weapons, teamNames, encore } from './i18n.mjs'
import { ico } from './icons.mjs'
import { kitchenNote } from './order-menu.mjs'
import { counters } from './orders.mjs'
import { guestNames } from './dusk.mjs'
import { signTints } from './gloom.mjs'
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
    p = a.player
  const boss = !!e.bottler()
  const task = c.session
  const night = c.night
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
      bit(1, 'aim', 'Fire', 'fire') +
      bit(2, 'jump', 'Jump', 'jump') +
      bit(4, 'bolt', 'Dash', 'dash') +
      bit(16, 'aim', 'Aim', 'scope') +
      bit(64, 'down', 'Crouch', 'duck') +
      bit(8, 'reload', 'Reload', 'reload') +
      bit(-1, 'gun', 'Swap', 'swap') +
      bit(32, 'can', 'Throw', 'throw') +
      bit(128, 'gear', 'Use', 'use') +
      '</div>'
    : ''
  root.innerHTML =
    '<div class="hud' +
    (boss ? ' boss' : task ? ' shift' : night ? ' night' : '') +
    (c.o.touch ? ' mobile' : '') +
    '"><div id="vignette"></div><div id="scope"></div><div id="markers"></div>' +
    '<div class="scoreline"><div id="leftscore"></div><div class="clock"><b id="timer"></b><small>' +
    (task
      ? task.watch
        ? 'Replay'
        : 'Run'
      : night
        ? night.mode === 'daily'
          ? 'Daily night'
          : 'After dark'
        : boss
          ? encore.title
          : modes[s.mode].title) +
    '</small></div><div id="rightscore"></div></div>' +
    '<div class="radar"><canvas id="radar" width="220" height="172"></canvas><small>' +
    (task ? task.card.name : boss ? encore.arena : maps[s.area].title) +
    '</small></div>' +
    '<div class="hudButtons"><span id="latency"></span><button aria-label="' +
    'Scoreboard' +
    '" data-act="board">' +
    ico('list') +
    '</button><button aria-label="' +
    'Pause' +
    '" data-act="pause">' +
    ico('pause') +
    '</button></div>' +
    '<div id="goal"></div><div id="feed"></div><div id="reticle"><i></i><i></i><i></i><i></i></div><div id="confirmed">×</div><div id="scorepop"></div><div id="dead"></div><div id="coins"></div>' +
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
  const gear = c.o.touch ? root.querySelector('.touchButton.use') : null
  const text = (key, value) => set(ids[key], 'textContent', String(value))
  let feedMarkup = ''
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
    frame = 0,
    last = 0
  const playerName = i => (i === me ? 'You' : cast[p.skin[i]].title)
  function event(i) {
    const ev = a.event,
      kind = ev.type[i],
      from = ev.from[i],
      to = ev.to[i]
    if (boss && kind === 3) return
    if (night && kind >= 20) {
      nightEvent(i, kind)
      return
    }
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
            : (chain === 2 ? 'Double pop!' : chain === 3 ? 'Triple fizz!' : 'Soda storm!') +
              ' ×' +
              chain
        blink('scorepop')
      }
    }
    if (kind === 11 && from === me) {
      scoreUntil = s.clock + 44
      scoreText = 'Pressure +1'
      blink('scorepop')
    }
    if ((kind === 8 || kind === 9 || kind === 10) && from === me) {
      flashUntil = s.clock + 90
      flashText =
        kind === 8
          ? ['Heart', 'Shield', 'Speed boost'][ev.value[i]]
          : kind === 9
            ? 'Scored!'
            : 'Go!'
    }
  }
  const rise = []
  function nightEvent(i, kind) {
    const ev = a.event
    if (kind === 20) {
      const el = document.createElement('b')
      el.textContent = '+' + ev.value[i]
      el.className = 'k' + ev.to[i]
      ids.coins.append(el)
      rise.push({ el, x: ev.x[i], y: ev.y[i] + 0.5, z: ev.z[i], left: 1 })
      if (rise.length > 14) rise.shift().el.remove()
      const chain = p.chain[0]
      if (chain > 1 || ev.to[i] > 2) {
        scoreUntil = s.clock + 90
        scoreText = ev.to[i] > 2 ? guestNames[ev.to[i]] + ' popped!' : 'Chain ×' + chain
        blink('scorepop')
      }
    }
    const word =
      kind === 21
        ? 'Sign lit · coins ×' + (s.glowing + 1)
        : kind === 22
          ? 'A sign went dark'
          : kind === 27
            ? 'Spare bottle!'
            : ''
    if (word) {
      flashUntil = s.clock + 110
      flashText = word
    }
  }
  function raise(dt) {
    for (let j = rise.length - 1; j >= 0; j--) {
      const f = rise[j]
      f.left -= dt * 1.1
      const q = view.project(f.x, f.y + (1 - f.left) * 1.1, f.z)
      if (f.left <= 0) {
        f.el.remove()
        rise.splice(j, 1)
        continue
      }
      f.el.style.opacity = q ? Math.min(1, f.left * 2.4) : 0
      if (q)
        f.el.style.transform =
          'translate(' + q[0] * width + 'px,' + q[1] * height + 'px) translate(-50%,-50%)'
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
      if (night) {
        const kind = a.guest.kind[i]
        dot(
          p.x[i],
          p.z[i],
          kind === 4 ? 14 : 8,
          ['#ff7a5c', '#c98aff', '#7fe58f', '#ffd83d', '#ff5a3c'][kind],
        )
        continue
      }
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
    if (night)
      for (let k = 0; k < 3; k++) {
        const x = (a.site.x[k + 2] - s.minX) * sx,
          z = (a.site.z[k + 2] - s.minZ) * sz
        ctx.strokeStyle = '#' + signTints[k].toString(16).padStart(6, '0')
        ctx.lineWidth = 4
        ctx.globalAlpha = a.neon.lit[k] ? 1 : 0.45
        ctx.beginPath()
        ctx.arc(x, z, 11, -Math.PI / 2, -Math.PI / 2 + (a.neon.gas[k] / 3600) * Math.PI * 2 + 0.01)
        ctx.stroke()
        if (a.neon.lit[k]) {
          ctx.fillStyle = ctx.strokeStyle
          ctx.fillRect(x - 4, z - 4, 8, 8)
        }
        ctx.globalAlpha = 1
      }
    for (const n of marks) dot(a.site.x[n], a.site.z[n], 10, n < 2 ? color[n] : '#ffdf4a')
    if (task)
      for (let k = 5; k >= e.orderStep(); k--)
        dot(
          a.booth.x[k],
          a.booth.z[k],
          k === e.orderStep() ? 13 : 5,
          k === e.orderStep() ? '#ffe956' : '#61ece5',
        )
    if (boss) {
      dot(e.capX(), e.capZ(), 18, s.active === 1 ? '#ffe044' : '#fc5089')
      const k = e.padSite()
      dot(a.site.x[k], a.site.z[k], 14, '#5ff1ff')
      if (s.nextWave >= e.sweepStart() && s.active !== 3) {
        ctx.fillStyle = e.sweepHigh() ? '#e899ff' : '#ff9645'
        ctx.fillRect(0, (e.sweepZ() - s.minZ) * sz, 220, 4)
      }
    }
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
  let count = 0,
    pose = p,
    width = 0,
    height = 0
  function marker(x, y, z, label, tint, edge = true, far = true) {
    const point = view.project(x, y, z)
    const d = Math.hypot(x - pose.x[me], z - pose.z[me])
    if (!point && !edge) return
    let dx = point?.[0],
      dy = point?.[1]
    if (!point) {
      const theta = Math.atan2(x - pose.x[me], pose.z[me] - z) - c.input.yaw
      dx = Math.sin(theta) < 0 ? 0.04 : 0.96
      dy = 0.48
    }
    if (!edge && (dx < 0.01 || dx > 0.99 || dy < 0.13 || dy > 0.86)) return
    if (edge && d < 1.6) return
    let slot = pool[count++]
    if (!slot) {
      const el = document.createElement('div')
      el.style.left = el.style.top = '0'
      ids.markers.append(el)
      slot = { el }
      pool.push(slot)
    }
    const { el } = slot
    if (el.hidden) el.hidden = false
    const inset = (task || boss) && edge ? Math.min(0.2, 58 / width) : 0.06
    const left = clamp(dx, inset, 1 - inset) * width,
      top = clamp(dy, 0.2, 0.77) * height
    if (slot.left !== left || slot.top !== top) {
      el.style.transform = 'translate3d(' + left + 'px,' + top + 'px,0) translate(-50%,-50%)'
      slot.left = left
      slot.top = top
    }
    if (slot.tint !== tint) el.style.color = slot.tint = tint
    set(el, 'className', edge ? 'objective' : 'friend')
    set(el, 'textContent', label + (edge && far ? ' ' + Math.ceil(d) + 'm' : ''))
  }
  function updateMarkers() {
    count = 0
    pose = view.poses ?? p
    width = view.graphics.cssWidth
    height = view.graphics.cssHeight
    const other = 1 - p.team[me]
    const label = (index, name, color) =>
      marker(a.site.x[index], a.site.y[index] + 2.7, a.site.z[index], name, color)
    if (s.mode === 2) {
      for (let n = 0; n < 2; n++) {
        const owner = a.banner.owner[n]
        if (owner === me) label(1 - n, 'HOME', color[1 - n])
        else if (owner >= 0)
          marker(pose.x[owner], pose.y[owner] + 2.45, pose.z[owner], 'FLAG', color[n])
        else
          marker(
            a.banner.x[n],
            a.banner.y[n] + 2.3,
            a.banner.z[n],
            n === other ? 'TAKE' : 'BASE',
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
      if (k === me) label(other, 'DROP', color[other])
      else if (k >= 0) marker(pose.x[k], pose.y[k] + 3, pose.z[k], 'CAN', '#ffdf40')
      else if (!s.active) label(3, 'CAN', '#ffdf40')
    }
    if (s.mode === 7) label(5, 'FOUNTAIN', '#ffdf40')
    if (night && !s.nightPhase) {
      for (let k = 0; k < 3; k++) {
        const gas = a.neon.gas[k] / 3600,
          lit = a.neon.lit[k]
        if (e.atSign(k) || (lit && gas > 0.34 && !a.neon.bitten[k])) continue
        marker(
          a.site.x[k + 2],
          a.site.y[k + 2] + 4.9,
          a.site.z[k + 2],
          a.neon.bitten[k] ? 'BITTEN' : lit ? 'LOW' : 'LIGHT',
          a.neon.bitten[k] ? '#ff7a5c' : '#' + signTints[k].toString(16).padStart(6, '0'),
        )
      }
      for (let j = 1; j < 12; j++) {
        if (!p.alive[j]) continue
        const close = Math.hypot(p.x[j] - p.x[0], p.z[j] - p.z[0])
        const danger = a.guest.kind[j] === 2 ? close < 20 : close < 4
        if (!a.guest.fuse[j] || !danger) continue
        const q = view.project(p.x[j], p.y[j] + 1, p.z[j])
        if (!q || q[0] < 0.02 || q[0] > 0.98)
          marker(p.x[j], p.y[j] + 1, p.z[j], '!', '#ff5a3c', true, false)
      }
    }
    if (task) {
      const n = e.orderTarget()
      if (n > 0 && !e.orderUse() && e.orderJob() !== 10) {
        const x = pose.x[n],
          y = pose.y[n] + e.height(n) + 0.4,
          z = pose.z[n],
          q = view.project(x, y, z)
        if (!q || q[0] < 0.11 || q[0] > 0.89 || q[1] < 0.14 || q[1] > 0.8)
          marker(x, y, z, 'POP', '#ff886e')
      } else {
        const job = e.orderJob(),
          tag = e.orderUse()
            ? job === 9
              ? 'VENT'
              : 'PUMP'
            : job >= 6 && job <= 11
              ? 'STOP'
              : counters[job].toUpperCase()
        marker(e.orderX(), e.orderHeight() + 2.81, e.orderZ(), tag, '#fff171')
      }
    }
    if (boss && s.active !== 3) {
      const id = e.padSite()
      if (s.carrier === me && !e.atTap(me))
        marker(a.site.x[id], 0.47, a.site.z[id], 'VENT', '#53efff')
      if (s.carrier !== me) {
        const q = view.project(e.capX(), e.capY(), e.capZ())
        if (!q || q[0] < 0.05 || q[0] > 0.95 || q[1] < 0.14 || q[1] > 0.8)
          marker(e.capX(), e.capY(), e.capZ(), 'VALVE', '#ffe460')
      }
    }
    for (let j = 0; j < (night ? 0 : s.population); j++) {
      if (j === me || !p.alive[j]) continue
      const friend = mates && p.team[j] === p.team[me]
      const echo = p.cheers[j] > 0
      if (!friend && !echo) continue
      marker(
        pose.x[j],
        pose.y[j] + e.height(j) + 0.52,
        pose.z[j],
        echo ? 'GG!' : '◆',
        friend ? color[p.team[me]] : '#ffce39',
        false,
      )
    }
    for (let i = count; i < pool.length; i++) if (!pool[i].el.hidden) pool[i].el.hidden = true
  }
  // One short line, only while it helps.
  function nightTip() {
    if (s.nightPhase) return ''
    for (let k = 0; k < 3; k++)
      if (e.atSign(k))
        return a.neon.lit[k] ? '' : 'Filling… ' + Math.floor(a.neon.gas[k] / 36) + '%'
    if (s.night === 1 && s.clock < 300)
      return 'Stand by a sign to light it. Each lit sign multiplies coins.'
    for (let j = 1; j < 12; j++) {
      if (!p.alive[j] || c.met?.[a.guest.kind[j]] > 420) continue
      const kind = a.guest.kind[j]
      if (Math.hypot(p.x[j] - p.x[0], p.z[j] - p.z[0]) > 24 || !e.inView(j)) continue
      c.met ??= [0, 0, 0, 0, 0]
      c.met[kind]++
      return [
        'Fizzler · it bursts. Pop it in a crowd.',
        'Chomper · eats signs. Shoot its back or throw a can.',
        'Corker · step aside when it leans.',
        'Golden can · pop it to light every sign.',
        'Keg · jump over the wave.',
      ][kind]
    }
    return ''
  }
  function update(now) {
    // The local handoff and a room snapshot can change vent ownership in a
    // single frame. Expose that touch control immediately, even at 120 Hz.
    if (boss && gear) set(gear, 'hidden', !(s.active <= 1 && e.atTap(me)))
    // World labels follow the current camera even between score and radar updates.
    updateMarkers()
    if (night) raise(Math.min(0.1, (now - frame) / 1000))
    frame = now
    if (now - last < 25) return
    last = now
    if (now - oldRadar > 100) {
      radar()
      oldRadar = now
    }
    if (task) {
      text('leftscore', task.card.id + '/50')
      text('rightscore', Math.min(6, s.scoreA) + '/6')
    } else if (boss) {
      text('leftscore', s.scoreA + '/3')
      text('rightscore', Math.ceil((100 * s.scoreB) / e.capMax()) + '%')
    } else if (night) {
      text('leftscore', s.takings)
      text('rightscore', '×' + (1 + s.glowing))
    } else if (mates) {
      text('leftscore', s.scoreA)
      text('rightscore', s.scoreB)
    } else {
      text('leftscore', p.score[me])
      text('rightscore', s.goal)
    }
    text('timer', night ? 'Wave ' + s.night : time(s.duration - (boss ? e.sealTime() : s.clock)))
    text('latency', c.ping ? Math.round(c.ping) + ' ms' : '')
    text('hp', p.hp[me])
    text('shield', p.shield[me])
    text('ammo', p.ammo[me])
    ids.hpbar.style.width = clamp(p.hp[me], 0, 100) + '%'
    ids.shieldbar.style.width = clamp(p.shield[me] * 2, 0, 100) + '%'
    const gun = p.gun[me]
    text('clip', '/ ' + e.capacity(gun))
    text('blaster', p.loading[me] ? 'Reloading…' : weapons[gun].title)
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
    const gone = !p.alive[me] && s.result === -2 && !night
    text('dead', gone ? 'Back in ' + seconds(p.respawn[me]) + '…' : '')
    let goal = 'First to ' + s.goal
    if (s.mode === 5)
      goal = 'Wave ' + s.wave + '/' + s.goal + (s.nextWave ? ' · ' + seconds(s.nextWave) : '')
    if (s.mode === 6)
      goal =
        (s.carrier === me
          ? 'Run! ' + seconds(s.fuse) + ' · ' + '◆'.repeat(s.charge) + '◇'.repeat(3 - s.charge)
          : s.carrier < 0
            ? 'Grab the can'
            : playerName(s.carrier) + ' · ' + seconds(s.fuse)) + ' / 12'
    let using = false
    let pressTip = ''
    if (boss) {
      const mine = s.carrier === me
      using = !!e.atTap(me) && s.active <= 1
      const instruction = c.o.touch ? 'Hold gear' : 'Hold E'
      const distance = Math.hypot(e.capX() - p.x[me], e.capY() - e.eye(me), e.capZ() - p.z[me])
      if (s.active === 3) goal = 'Bottler popped!'
      else if (s.active === 2) goal = mine ? 'Switch · Find the vent' : 'Switch · Take aim'
      else if (mine)
        goal = using
          ? s.active === 1
            ? instruction + ' for extra time'
            : instruction + ' · ' + Math.floor((100 * s.charge) / e.tapTime()) + '%'
          : 'Stand on the blue vent'
      else if (s.active === 0) goal = 'Wait for gold'
      else
        goal =
          gun !== 3 && distance > e.reach(gun) ? 'Move closer or swap' : 'Fire at the gold valve'
      const cue = e.sweepCue(me)
      if (cue) {
        pressTip = cue === 1 ? 'Low wave' : cue === 3 ? 'Crouch' : 'Jump now'
        if (!c.o.touch && cue !== 1) pressTip += cue === 3 ? ' · C' : ' · Space'
        ids.guide.className = cue === 3 ? 'overhead' : cue === 1 ? 'incoming' : 'underfoot'
      } else ids.guide.className = ''
      ids.goal.className = s.active === 1 && !mine ? 'vulnerable' : mine ? 'operate' : ''
      ids.goal.style.setProperty(
        '--remaining',
        100 * (s.active === 1 ? s.fuse / e.openTime() : s.charge / e.tapTime()) + '%',
      )
    }
    if (s.mode === 7) {
      const my = p.team[me],
        needed = my === s.active
      using =
        needed &&
        Math.abs(p.y[me] - a.site.y[5]) < 1.75 &&
        Math.hypot(p.x[me] - a.site.x[5], p.z[me] - a.site.z[5]) < 2.55
      goal = needed ? (my ? 'Stop the foam' : 'Start the fountain') : 'Defend'
      if (using)
        goal =
          (c.o.touch ? 'Hold gear' : 'Hold E') +
          ' · ' +
          Math.floor((my ? s.vent / 150 : s.charge / 120) * 100) +
          '%'
      if (s.active) goal += ' · ' + time(s.fuse)
    }
    if (task) {
      goal = kitchenNote(vm, c.o.touch)
      using = !!e.orderUse()
    }
    if (night) {
      let left = s.coming
      for (let j = 1; j < 12; j++) left += +(p.alive[j] && a.guest.kind[j] !== 3)
      goal = s.nightPhase
        ? 'Street is quiet'
        : left +
          (left === 1 ? ' guest left' : ' guests left') +
          (night.mode === 'daily' ? ' · ' + s.night + '/' + night.waves : '') +
          (s.spares ? ' · ' + '♥'.repeat(s.spares) : '')
    }
    text('goal', goal)
    if (c.o.touch) {
      if (!boss) gear.hidden = !using
      root.querySelector('.touchButton.throw').hidden = s.mode === 4
      root.querySelector('.touchButton.swap').hidden = s.mode === 4
    }
    text(
      'guide',
      task
        ? task.watch
          ? 'Best replay'
          : s.clock - s.orderTicket < 59 && s.scoreA
            ? 'Stop ' + s.scoreA + ' cleared'
            : task.card.id < 3 && s.clock < 186
              ? c.o.touch
                ? 'Move with the left stick'
                : 'WASD · Z or click to fire'
              : ''
        : boss
          ? pressTip
          : flashUntil > s.clock
            ? flashText
            : night
              ? nightTip()
              : s.clock < 270
                ? modes[s.mode].hint
                : p.protection[me]
                  ? 'Shielded'
                  : s.mode === 7 && using
                    ? 'Release fire to use'
                    : '',
    )
    const nextFeed = feed
      .filter(f => s.clock - f.tick < 220)
      .map(f => '<div style="border-color:' + color[f.team] + '">' + f.label + '</div>')
      .join('')
    if (nextFeed !== feedMarkup) ids.feed.innerHTML = feedMarkup = nextFeed
  }
  return { update, event }
}
