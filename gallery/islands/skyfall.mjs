// The Falling isles on the page: input, the words on the glass, the map and the
// way from one sky to the next. The rules are in extension.vey.
import { calm, ease, sheet } from '../juice.mjs'
import { offerSheet } from '../offer.mjs'
import { clamp, tau } from '../paint.mjs'
import { passport } from '../passport.mjs'
import { runFrame } from '../run.mjs'
import { tones } from '../tones.mjs'
import * as R from '../../packages/engine/render/index.mjs'
import { fallStage } from './fall-scene.mjs'
import { dailyFrom, dailyMarks, dailySkies, outfits, skyMarks, weathers } from './skies.mjs'

const STEP = 1 / 120
const seedInks = ['#8dffd2', '#ffd24f', '#ffb0e8']
const gemPath = 'M12 2l7 9-7 11-7-11z'
const kitePath = 'M12 2l7 8-7 9-7-9zM12 2v17M5 10h14M12 19c-1 2 2 2 1 4'
const shipPath = 'M3 9c0-7 18-7 18 0 0 4-6 6-9 6S3 13 3 9zM9 18h6v3H9zM9.500 15v3M14.500 15v3'
const icon = (path, fill = 'none') =>
  `<svg viewBox="0 0 24 24" fill="${fill}" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${path}"/></svg>`

export function skyfall(app, view, kind, leave) {
  const { a, e, get, keys, c } = app,
    daily = kind === 'daily'
  const touch = matchMedia('(pointer:coarse)').matches || innerWidth < 700
  const host = document.createElement('div')
  host.id = 'fall'
  host.innerHTML = `
    <div class="fall-goal"><b id="fallSky"></b><span id="fallWeather"></span><div id="fallPips"></div></div>
    <div id="fallClock"><i><b></b></i><span></span></div>
    <div class="fall-score"><strong id="fallPoints">0</strong><em id="fallRate"></em><i id="fallChain"><b></b></i><div id="fallKites"></div></div>
    <canvas id="fallMap" aria-hidden="true"></canvas>
    <div class="aim"></div>
    <div id="fallWind"><b></b></div>
    <div id="fallTip" role="status"></div>
    <div id="fallStick" hidden><span></span></div>
    <div id="fallPads"><button id="fallPlank">Planks</button><button id="fallJump">Jump</button></div>
    <div id="fallBanner"><b></b><span></span></div>
    <div id="fallVeil"></div>
    <button id="fallHold" aria-label="Pause"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5h3.500v14H7zM13.500 5H17v14h-3.500z"/></svg></button>`
  app.extra.append(host)
  // Leave lies over the pause glass of the page.
  const out = document.createElement('button')
  out.id = 'fallOut'
  out.textContent = 'Leave the sky'
  out.hidden = true
  app.$('resume').after(out)
  const $ = id => host.querySelector('#' + id)
  const stage = fallStage(app, view),
    glass = sheet(app),
    offer = offerSheet('skyGear')
  const run = runFrame(app, {
    mode: kind,
    unit: 'points',
    marks: daily ? dailyMarks : skyMarks,
    words: n => (daily ? n + ' points' : n + (n === 1 ? ' sky' : ' skies') + ' cleared'),
    mark: n => (daily ? n + ' points' : n + ' skies'),
    retry: () => start(),
  })
  const wind = tones.bed('sailwind', { type: 'bandpass', hz: 420, q: 0.5, rate: 0.8 }),
    rumble = tones.bed('isles', { hz: 90, rate: 0.35 })
  const map = $('fallMap'),
    m = map.getContext('2d')
  let seen = 0,
    late = 0,
    phase = 'fly',
    wait = 0,
    shown = 0,
    stick = null,
    drag = null,
    hold = false,
    locked = false,
    quiet = 0,
    tip = '',
    tipLeft = 0,
    learned = new Set(),
    banner = 0,
    pain = 0,
    paintMap = 0,
    held = false,
    resting = false
  const ray = new R.Vec3()
  // Everything that points at the world stays below the numbers at the top.
  let top = 100,
    foot = 600
  function measure() {
    const from = host.getBoundingClientRect().top
    top = 0
    for (const part of host.querySelectorAll('.fall-goal, #fallClock, .fall-score'))
      top = Math.max(top, part.getBoundingClientRect().bottom - from)
    foot = $('fallWind').getBoundingClientRect().top - from - 8
    stage.band = top / app.py
  }

  function start() {
    run.cancel()
    offer.close()
    e.skyStart(run.seed, daily ? dailyFrom : 1)
    shown = 0
    learned = new Set()
    enter()
  }
  // The new sky is built behind a short veil.
  function enter() {
    seen = get('tales')
    stage.lift = 0
    stage.build()
    phase = 'fly'
    late = pain = quiet = 0
    held = hold = false
    glass.sparks.clear()
    glass.floats.clear()
    const veil = $('fallVeil')
    veil.getAnimations().forEach(x => x.cancel())
    veil.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: calm() ? 1 : 700,
      easing: 'ease-out',
    })
    const no = get('skyNo')
    $('fallSky').textContent = daily
      ? 'Sky ' + (no - dailyFrom + 1) + ' of ' + dailySkies
      : 'Sky ' + no
    const [name, text] = weathers[get('weather')]
    $('fallWeather').textContent = name
    say(name, text, 3.4)
    pips()
    kites()
    measure()
    capture()
  }
  function say(title, text, secs) {
    $('fallBanner').firstChild.textContent = title
    $('fallBanner').lastChild.textContent = text
    $('fallBanner').className = 'on'
    banner = secs
  }
  function teach(id, text, secs = 5) {
    if (learned.has(id) || tipLeft > 0) return
    learned.add(id)
    tip = text
    tipLeft = secs
    $('fallTip').textContent = text
    $('fallTip').className = 'on'
  }
  function pips() {
    const need = get('quota'),
      have = get('gathered')
    $('fallPips').innerHTML =
      Array.from({ length: need }, (_, i) =>
        i < have
          ? icon(gemPath, 'currentColor').replace('<svg', '<svg class="got"')
          : icon(gemPath),
      ).join('') + (have > need ? '<em>+' + (have - need) + '</em>' : '')
  }
  function kites() {
    $('fallKites').innerHTML = Array.from({ length: Math.max(3, get('kites')) }, (_, i) =>
      icon(kitePath, i < get('kites') ? '#ff8a52' : 'none').replace(
        '<svg',
        '<svg class="' + (i < get('kites') ? 'full' : 'lost') + '"',
      ),
    ).join('')
  }
  function capture() {
    if (touch || !navigator.userActivation?.isActive) return
    try {
      c.requestPointerLock()?.catch(() => {})
    } catch {}
  }
  const onlock = () => {
    const was = locked
    locked = document.pointerLockElement === c
    if (was && !locked && phase === 'fly' && !resting) app.pause()
  }
  const onmouse = ev => {
    if (locked && phase === 'fly') look(ev.movementX, ev.movementY)
  }
  document.addEventListener('pointerlockchange', onlock)
  document.addEventListener('mousemove', onmouse)
  function look(dx, dy) {
    e.yaw.value = (e.yaw.value + dx * 0.0032) % tau
    e.pitch.value = clamp(e.pitch.value - dy * 0.0032, -1.5, 1.5)
  }
  // Where a point of the world is on the glass, in page pixels.
  function onGlass(x, y, z) {
    ray.set(x, y, z).project(view.camera)
    const ahead = Math.abs(ray.z) <= 1
    return { x: (ray.x * 0.5 + 0.5) * app.px, y: (0.5 - ray.y * 0.5) * app.py, ahead }
  }
  function float(text, color, size = 26, up = 0.46, life = 1) {
    glass.floats.add(app.px / 2, app.py * up, text, color, app.phone ? size * 0.8 : size, life)
  }
  function hear() {
    seen = Math.max(seen, get('tales') - 48)
    for (; seen < get('tales'); seen++) {
      const k = seen % 48,
        what = a['tale.what'][k],
        value = a['tale.value'][k],
        extra = a['tale.extra'][k]
      if (what === 1) {
        const kindOf = a['gem.kind'][extra]
        stage.burst(a['gem.x'][extra], a['gem.y'][extra], a['gem.z'][extra], seedInks[kindOf])
        glass.sparks.burst(app.px / 2, app.py * 0.52, {
          n: 22,
          speed: 420,
          colors: [seedInks[kindOf], '#fff'],
          kind: 'glow',
          size: 4,
          life: 0.55,
        })
        float('+' + value, seedInks[kindOf], 24 + Math.min(20, value / 6))
        tones.chain(Math.min(12, get('combo')))
        pips()
      } else if (what === 2) {
        float(value ? 'Through! +' + value : 'Through!', '#ffe29a', 30, 0.38)
        tones.noise({ dur: 0.5, gain: 0.2, from: 500, to: 2600, q: 0.7 })
        glass.sparks.burst(app.px / 2, app.py / 2, {
          n: 30,
          speed: 700,
          colors: ['#fff3cf', '#ffb057'],
          kind: 'streak',
          size: 3,
          life: 0.5,
          around: 60,
        })
        if (extra === 4) passport.report('islands', 'feat', { id: 'fourhoops' })
      } else if (what === 3) {
        const near = Math.hypot(a['isle.x'][value] - get('px'), a['isle.z'][value] - get('pz'))
        if (near < a['isle.r'][value] + 3) {
          float('This island is breaking', '#ffb08a', 25, 0.56, 1.8)
          tones.noise({ dur: 0.7, gain: 0.28, from: 160, to: 60, q: 0.6 })
          teach('crack', 'Glowing cracks mean the ground will fall. Leave in time.')
        }
      } else if (what === 4) {
        if (extra > 0) {
          stage.tumble(value, extra)
          const cell = a.rubble[value],
            d = Math.hypot((cell & 255) - get('px'), ((cell >> 16) & 255) - get('pz'))
          const loud = clamp(1 - d / 80)
          stage.shake(loud ** 2 * 0.55)
          if (loud > 0.1)
            tones.noise({ dur: 0.6 + loud * 0.5, gain: 0.3 * loud ** 2, from: 220, to: 50, q: 0.4 })
          // The island is found again from the piece itself, before it is gone.
          for (let i = 0; i < get('isles'); i++) if (a['isle.fate'][i] > 1) stage.grow(i)
        }
      } else if (what === 6) {
        kites()
        pain = 1
        stage.shake(0.8)
        tones.play('hurt')
        if (value > 0)
          float(value === 1 ? 'Last kite' : 'The wind caught you', '#ffc0a5', 27, 0.56, 1.7)
      } else if (what === 7) {
        say('The beacon is lit', 'Follow the light to the ship, or stay for more seeds.', 3.6)
        tones.play('level')
      } else if (what === 8 || what === 13) {
        phase = 'lift'
        wait = banner = tipLeft = 0
        $('fallTip').className = ''
        if (what === 8) float('Sky cleared +' + value, '#ffe9a8', 38, 0.34, 2)
        else {
          kites()
          float('The ship threw you a line', '#ffc0a5', 34, 0.34, 2)
        }
        tones.play(what === 8 ? 'win' : 'level')
      } else if (what === 9) {
        phase = 'over'
        wait = banner = tipLeft = 0
        $('fallTip').className = ''
        if (document.pointerLockElement === c) document.exitPointerLock()
      } else if (what === 10) teach('bolt', 'A bolt will strike inside the bright ring.')
      else if (what === 11) {
        stage.hit()
        stage.shake(value ? 1 : 0.3)
        tones.noise({ dur: 1.1, gain: value ? 0.4 : 0.2, from: 2400, to: 90, q: 0.3 })
        if (value) float('Struck! The sail is empty', '#ffe08a', 27, 0.56, 1.5)
      } else if (what === 12) {
        float('Every seed! +' + value, '#ffe08a', 40, 0.42, 2)
        passport.report('islands', 'feat', { id: 'fullsky' })
      }
    }
    e.rubbleCount.value = 0
  }
  function finish() {
    phase = 'done'
    const cleared = get('skyNo') - (daily ? dailyFrom : 1),
      points = get('points')
    const why =
      get('endedBy') === 1 ? 'The last kite is gone.' : 'The last island fell without you.'
    run.finish(daily ? points : cleared, {
      wait: 300,
      note:
        (daily && cleared >= dailySkies ? 'All three skies cleared.' : why) +
        (daily ? '' : ' ' + points + ' points, ' + get('gatheredAll') + ' seeds.'),
    })
  }
  function between() {
    phase = 'pick'
    if (document.pointerLockElement === c) document.exitPointerLock()
    if (daily && get('skyNo') >= dailyFrom + dailySkies - 1) {
      // The number moves on only when a next sky opens.
      e.skyNo.value++
      finish()
      return
    }
    offer.show({
      label: 'Sky ' + (get('skyNo') + 1 - (daily ? dailyFrom - 1 : 0)) + ' is next',
      title: 'The ship has room for one',
      cards: [...a.deal].map(k => outfits[k]),
      pick(i) {
        $('fallVeil').animate([{ opacity: 1 }, { opacity: 1 }], { duration: 400 })
        setTimeout(() => {
          e.takeOutfit(i)
          enter()
        }, 40)
      },
    })
  }
  function planks() {
    if (phase !== 'fly') return
    const n = e.layPlanks()
    if (n > 0) {
      float('Planks ' + a.bag[9] + ' left', '#ffe5b8', 20, 0.6)
      tones.play('drop')
    } else
      float(
        n < 0
          ? 'Stand on ground first'
          : a.bag[9]
            ? 'Face the open air at an edge'
            : 'No planks left',
        '#ffd2bd',
        20,
        0.6,
      )
  }
  function coach() {
    if (tipLeft > 0 || phase !== 'fly') return
    const first = !daily && get('skyNo') === 1
    if (!first) return
    const press = touch ? 'Hold Jump' : 'Hold Space'
    if (get('skyTick') > 60)
      teach(
        'move',
        touch
          ? 'Drag on the left to walk. Drag on the right to look.'
          : 'WASD to walk. Mouse to look. Seeds shine from far away.',
      )
    if (get('skyTick') > 720) teach('lift', press + ' inside a column of wind to rise.', 6)
    if (!get('onGround') && get('py') > 42)
      teach('glide', press + ' in the air to glide. Let go to drop.', 6)
    if (get('wind') < 0.3 && !get('onGround'))
      teach('rest', 'The sail runs out of wind. Land or enter a column to fill it.', 6)
    if (get('skyTick') > 3600 && !touch) teach('plank', 'Q lays planks from an edge.')
  }
  function update(dt) {
    pain = Math.max(0, pain - dt * 1.2)
    banner -= dt
    if (banner <= 0) $('fallBanner').className = ''
    if (tipLeft > 0 && (tipLeft -= dt) <= 0) $('fallTip').className = ''
    if (phase === 'fly' && dt > 0) {
      const k = (x, y) => +(keys.has(x) || keys.has(y))
      const turn = keys.has('ArrowRight') - keys.has('ArrowLeft')
      e.yaw.value = (e.yaw.value + turn * dt * 2.1) % tau
      const strafe = clamp(k('KeyD') - k('KeyA') + (stick?.dx || 0), -1, 1),
        forward = clamp(k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown') + (stick?.dy || 0), -1, 1)
      const jump = keys.has('Space') || hold
      late = Math.min(0.1, late + dt)
      while (late >= STEP && phase === 'fly') {
        late -= STEP
        e.skyStep(strafe, forward, jump ? 1 : 0, keys.has('ShiftLeft') ? 1 : 0)
        if (get('skyPhase') !== 0) {
          hear()
          break
        }
      }
      if (jump && !held && get('onGround')) tones.note(180, { dur: 0.12, gain: 0.12, to: 320 })
      held = jump
      hear()
      coach()
    } else if (phase === 'lift') {
      wait += dt
      stage.lift = wait / 2.1
      if (wait > 2.5) between()
    } else if (phase === 'over') {
      wait += dt
      stage.lift = wait / 1.7
      if (wait > 1.9) finish()
    }
    stage.advance(phase === 'pick' ? 0 : dt)
    const air = get('onGround') ? 0 : clamp((Math.hypot(get('vx'), get('vy'), get('vz')) - 4) / 26)
    wind.set(phase === 'fly' ? air * 0.24 : 0, 320 + air * 900)
    let hot = 0
    for (let i = 0; i < get('isles'); i++)
      if (a['isle.fate'][i] === 1 || a['isle.fate'][i] === 2)
        hot = Math.max(
          hot,
          1 - Math.hypot(a['isle.x'][i] - get('px'), a['isle.z'][i] - get('pz')) / 50,
        )
    rumble.set(phase === 'fly' ? clamp(hot) * 0.2 : 0, 70 + hot * 60)
    words(dt)
  }
  let last = ''
  function words(dt) {
    shown += (get('points') - shown) * Math.min(1, dt * 9)
    const rate = e.comboRate(),
      left = Math.ceil(e.skyLeft() / 120)
    const text = [Math.round(shown), rate, left].join()
    if (text !== last) {
      last = text
      $('fallPoints').textContent = Math.round(shown).toLocaleString('en-US')
      $('fallRate').textContent = rate > 1 ? '×' + rate : ''
      $('fallClock').lastChild.textContent = left + ' s'
      $('fallClock').className = left < 16 ? 'late' : ''
    }
    const full = get('skyLast') || 1
    $('fallClock').firstChild.style.setProperty('--gone', clamp(get('skyTick') / full))
    $('fallChain').firstChild.style.transform =
      'scaleX(' + clamp(get('comboLeft') / 120 / (9 + 3 * a.outfit[5])) + ')'
    const w = get('wind')
    $('fallWind').className = w < 0.28 ? 'low' : ''
    $('fallWind').firstChild.style.transform = 'scaleX(' + w + ')'
    paintMap -= dt
    if (paintMap <= 0) {
      paintMap = 0.066
      chart()
    }
  }
  // The map turns with the flyer. Islands redden before they fall.
  function chart() {
    const side = map.clientWidth || 140,
      ratio = Math.min(2, devicePixelRatio)
    if (map.width !== Math.round(side * ratio)) map.width = map.height = Math.round(side * ratio)
    m.setTransform(ratio, 0, 0, ratio, 0, 0)
    m.clearRect(0, 0, side, side)
    const mid = side / 2,
      scale = side / 132,
      yaw = get('yaw'),
      cos = Math.cos(yaw),
      sin = Math.sin(yaw)
    const spot = (x, z) => {
      const dx = x - get('px'),
        dz = z - get('pz')
      return [mid + (dx * cos + dz * sin) * scale, mid + (dz * cos - dx * sin) * scale]
    }
    m.save()
    m.beginPath()
    m.arc(mid, mid, mid - 1.5, 0, tau)
    m.fillStyle = '#0d2b30c4'
    m.fill()
    m.clip()
    for (let i = 0; i < get('isles'); i++) {
      if (a['isle.fate'][i] === 3) continue
      const [x, y] = spot(a['isle.x'][i], a['isle.z'][i]),
        heat = e.heat(i)
      m.beginPath()
      m.arc(x, y, a['isle.r'][i] * scale * (heat > 1 ? 1.5 - heat / 2 : 1), 0, tau)
      m.fillStyle = heat
        ? `rgb(${200 + 55 * Math.sin(app.time * 9)},${Math.round(120 - 50 * Math.min(1, heat))},60)`
        : i === 1
          ? '#e9d28f'
          : '#6fae7d'
      m.fill()
    }
    for (let i = 0; i < get('gems'); i++) {
      if (!a['gem.here'][i]) continue
      const [x, y] = spot(a['gem.x'][i], a['gem.z'][i])
      m.fillStyle = seedInks[a['gem.kind'][i]]
      m.fillRect(x - 1.6, y - 1.6, 3.2, 3.2)
    }
    const [dx, dy] = spot(get('dockX'), get('dockZ')),
      far = Math.hypot(dx - mid, dy - mid),
      rim = Math.min(1, (mid - 9) / (far || 1))
    m.translate(mid + (dx - mid) * rim, mid + (dy - mid) * rim)
    m.fillStyle = get('dockOpen') ? '#ffd968' : '#e9d28f8c'
    m.beginPath()
    m.arc(0, 0, get('dockOpen') ? 5 + Math.sin(app.time * 6) : 3.5, 0, tau)
    m.fill()
    m.restore()
    m.fillStyle = '#fff'
    m.beginPath()
    m.moveTo(mid, mid - 7)
    m.lineTo(mid + 5, mid + 5)
    m.lineTo(mid, mid + 2)
    m.lineTo(mid - 5, mid + 5)
    m.fill()
    m.strokeStyle = '#f5dfa366'
    m.lineWidth = 1.5
    m.beginPath()
    m.arc(mid, mid, mid - 1.5, 0, tau)
    m.stroke()
  }
  // Names for what shines far away: the nearest seeds, and the ship once it calls.
  function marks(g) {
    if (phase !== 'fly') return
    const w = app.px,
      h = app.py,
      list = []
    for (let i = 0; i < get('gems'); i++)
      if (a['gem.here'][i])
        list.push([
          Math.hypot(
            a['gem.x'][i] - get('px'),
            a['gem.y'][i] - get('py'),
            a['gem.z'][i] - get('pz'),
          ),
          i,
        ])
    list.sort((x, y) => x[0] - y[0])
    g.textAlign = 'center'
    g.font = '800 11.500px Manrope,sans-serif'
    list.slice(0, 5).forEach(([d, i], order) => {
      const p = onGlass(a['gem.x'][i], a['gem.y'][i] + 1.3, a['gem.z'][i])
      const wide = p.ahead && p.x > 20 && p.x < w - 20,
        inside = wide && p.y > top + 24 && p.y < foot
      if (!inside && order) return
      g.globalAlpha = d < 5 ? 0 : 0.95 - order * 0.13
      if (inside) {
        g.fillStyle = seedInks[a['gem.kind'][i]]
        g.strokeStyle = '#0b2529b0'
        g.lineWidth = 3
        const text = Math.round(d) + ' m'
        g.strokeText(text, p.x, p.y - 9)
        g.fillText(text, p.x, p.y - 9)
      } else if (wide && p.y <= top + 24) {
        // The nearest seed is above the view.
        g.fillStyle = seedInks[a['gem.kind'][i]]
        g.strokeStyle = '#0b2529b0'
        g.lineWidth = 3
        g.beginPath()
        g.moveTo(p.x, top + 12)
        g.lineTo(p.x + 9, top + 23)
        g.lineTo(p.x - 9, top + 23)
        g.closePath()
        g.stroke()
        g.fill()
        g.strokeText(Math.round(d) + ' m', p.x, top + 37)
        g.fillText(Math.round(d) + ' m', p.x, top + 37)
      } else edge(g, a['gem.x'][i], a['gem.z'][i], seedInks[a['gem.kind'][i]], 8)
    })
    g.globalAlpha = 1
    if (get('dockOpen')) {
      const p = onGlass(get('dockX'), 44, get('dockZ')),
        far = Math.hypot(get('dockX') - get('px'), get('dockZ') - get('pz'))
      if (p.ahead && p.x > 30 && p.x < w - 30) {
        const y = clamp(p.y, top + 28, h - 190)
        g.save()
        g.translate(p.x, y + Math.sin(app.time * 4) * 3)
        g.fillStyle = '#123236d9'
        g.beginPath()
        g.roundRect(-39, -17, 78, 34, 17)
        g.fill()
        g.strokeStyle = '#ffd968'
        g.lineWidth = 2
        g.stroke()
        g.translate(-32, -10)
        g.scale(0.84, 0.84)
        g.stroke(new Path2D(shipPath))
        g.restore()
        g.fillStyle = '#ffeab0'
        g.fillText(Math.round(far) + ' m', p.x + 14, y + 4 + Math.sin(app.time * 4) * 3)
      } else edge(g, get('dockX'), get('dockZ'), '#ffd968', 13)
    }
  }
  function edge(g, x, z, color, s) {
    let turn = Math.atan2(x - get('px'), -(z - get('pz'))) - get('yaw')
    turn -= Math.round(turn / tau) * tau
    const side = Math.sign(turn) || 1,
      px = app.px / 2 + side * (app.px / 2 - 28),
      py = app.py * 0.5
    g.fillStyle = color
    g.strokeStyle = '#0b2529c0'
    g.lineWidth = 3
    g.beginPath()
    g.moveTo(px + side * s, py)
    g.lineTo(px - side * s * 0.7, py - s)
    g.lineTo(px - side * s * 0.2, py)
    g.lineTo(px - side * s * 0.7, py + s)
    g.closePath()
    g.stroke()
    g.fill()
  }
  function draw(t, dt) {
    if (view.renderer.lost) return
    view.display.begin(performance.now(), dt > 0 && !document.hidden)
    try {
      view.draw(t, 'voyage', 0, false, stage)
    } finally {
      view.display.end()
    }
    glass.frame(dt, g => {
      if (pain) {
        const r = Math.hypot(app.px, app.py) / 2,
          shade = g.createRadialGradient(
            app.px / 2,
            app.py / 2,
            r * 0.45,
            app.px / 2,
            app.py / 2,
            r,
          )
        shade.addColorStop(0, '#fff0')
        shade.addColorStop(1, 'rgba(255,240,220,' + 0.85 * ease.out(pain) + ')')
        g.fillStyle = shade
        g.fillRect(0, 0, app.px, app.py)
      }
      marks(g)
    })
  }
  function press(p) {
    if (phase !== 'fly') return
    if (touch && p.x < app.w * 0.45) {
      stick = { ...p, dx: 0, dy: 0 }
      const pad = $('fallStick')
      pad.hidden = false
      pad.style.left = p.x * app.scale + 'px'
      pad.style.top = p.y * app.scale + 'px'
      pad.firstChild.style.transform = ''
      return
    }
    drag = { ...p }
    if (!locked) capture()
  }
  function move(p) {
    if (stick?.id === p.id) {
      stick.dx = clamp((p.x - stick.x) / 48, -1, 1)
      stick.dy = clamp((stick.y - p.y) / 48, -1, 1)
      $('fallStick').firstChild.style.transform =
        'translate(' + stick.dx * 30 + 'px,' + -stick.dy * 30 + 'px)'
    } else if (drag?.id === p.id && !locked) {
      look((p.x - drag.x) * 1.7, (p.y - drag.y) * 1.7)
      drag.x = p.x
      drag.y = p.y
    }
  }
  function release(p) {
    if (stick?.id === p.id) {
      stick = null
      $('fallStick').hidden = true
    }
    if (drag?.id === p.id) drag = null
  }
  const jump = $('fallJump')
  jump.onpointerdown = ev => {
    jump.setPointerCapture(ev.pointerId)
    hold = true
  }
  jump.onpointerup = jump.onpointercancel = jump.onlostpointercapture = () => (hold = false)
  $('fallPlank').onclick = planks
  $('fallHold').onclick = () => phase === 'fly' && app.pause()
  out.onclick = () => close()
  function close() {
    run.cancel()
    offer.close()
    app.resume()
    document.removeEventListener('pointerlockchange', onlock)
    document.removeEventListener('mousemove', onmouse)
    if (document.pointerLockElement === c) document.exitPointerLock()
    wind.set(0)
    rumble.set(0)
    e.skyStop()
    stage.hide()
    glass.canvas.remove()
    host.remove()
    out.remove()
    document.getElementById('skyGear')?.remove()
    document.getElementById('runCard')?.remove()
    document.body.classList.remove('inRun', 'dailyRun', 'rushRun')
    app.$('genre').textContent = app.meta.genre
    app.$('pause').hidden = true
    leave()
  }
  app.$('pause').hidden = false
  start()
  return {
    update,
    draw,
    press,
    move,
    release,
    key(k) {
      if (k === 'KeyQ') planks()
    },
    wheel() {},
    resize() {
      view.resize()
      measure()
    },
    pause(on) {
      out.hidden = !on
      resting = on
      if (on) {
        view.display.pause()
        if (document.pointerLockElement === c) document.exitPointerLock()
        stick = drag = null
        hold = false
        $('fallStick').hidden = true
        wind.set(0)
        rumble.set(0)
      } else if (phase === 'fly') capture()
    },
    stage,
  }
}
