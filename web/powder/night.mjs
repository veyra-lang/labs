// Night mail on the page: the stamps at the lodge, the ring around the next
// box, the snow gauge and the cards between legs. The rules are in Veyra.
import { snowIcon } from './journey.mjs'
import { dailyLegs, dailyMarks, nightKits, nightMarks, nightMedals } from './rounds.mjs'
import { bestNight, judgeNight, keepNight, planNight } from './rounds.mjs'

const nightArt = `<svg viewBox="0 0 120 140" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
<defs><linearGradient id="nm-sky" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#141437"/><stop offset=".62" stop-color="#2c4a86"/><stop offset="1" stop-color="#6d8fc0"/></linearGradient>
<linearGradient id="nm-band" x1="0" y1="1" x2="0" y2="0"><stop stop-color="#45f0b5" stop-opacity=".95"/><stop offset=".55" stop-color="#4bd0e8" stop-opacity=".5"/><stop offset="1" stop-color="#9a6cf0" stop-opacity="0"/></linearGradient></defs>
<path fill="url(#nm-sky)" d="M0 0h120v140H0z"/>
<path fill="url(#nm-band)" d="M-4 62Q22 36 46 54T92 44t34 4V8Q104 0 88 12T44 14-4 22Z"/>
<g fill="#fff"><circle cx="17" cy="17" r="1.200"/><circle cx="101" cy="28" r="1.500"/><circle cx="62" cy="9" r="1"/><circle cx="35" cy="31" r=".9"/><circle cx="83" cy="20" r=".9"/></g>
<circle cx="96" cy="17" r="7.500" fill="#fff4cf"/>
<path fill="#39578f" d="m-2 92 25-31 13 14 20-27 23 31 14-15 30 30v20H-2Z"/>
<path fill="#e9f3ff" d="m23 61-9 12 7-2 4 5 5-8Zm33-13L45 63l8-2 5 6 4-8 6 2Zm37 16-8 8 6 0 4 5 5-5Z"/>
<path fill="#f4f8ff" d="M-2 101q32-15 60-6t64-7v54H-2Z"/><path fill="#a9c4ec" d="M-2 124q40-20 72-9t52-10v37H-2Z"/>
<g transform="rotate(-12 60 88)"><path fill="#fff2d6" stroke="#35192e" stroke-width="3" d="M34 72h52v34H34z"/><path fill="none" stroke="#35192e" stroke-width="3" d="m35 73 25 20 25-20"/><circle cx="60" cy="94" r="5.500" fill="#d8321a" stroke="#35192e" stroke-width="2.500"/>
<path fill="#fff" stroke="#35192e" stroke-width="2.600" stroke-linejoin="round" d="M33 80Q17 76 10 61q8 5 14 4-6-5-8-12 9 9 19 11ZM87 80q16-4 23-19-8 5-14 4 6-5 8-12-9 9-19 11Z"/></g></svg>`
const kitArt = {
  thermos:
    '<path d="M8 8h8v13H8ZM9 3h6v5H9ZM16 11h3v6h-3" fill="none"/><path d="M8 13h8v4H8Z" fill="currentColor"/>',
  scarf:
    '<path d="M4 6q8 6 16 0v4q-8 6-16 0ZM8 12v9h5v-8" fill="none"/><path d="M8 18h5v3H8Z" fill="currentColor"/>',
  ink: '<path d="M6 11h12v9H6ZM9 11V7h6v4M18 3l-6 8" fill="none"/><path d="M6 15h12v5H6Z" fill="currentColor"/>',
  wax: '<path d="M2 17q10 5 20-3M5 11h9M3 7h8M8 3h9" fill="none"/>',
  bell: '<path d="M7 11a5 5 0 1 1 10 0q0 5 3 7H4q3-2 3-7Zm3 9q2 2 4 0" fill="none"/><path d="M2 8q0-3 2-5M22 8q0-3-2-5" fill="none"/>',
  stamp:
    '<path d="M4 4h16v16H4Z" fill="none"/><path d="M12 7v9m-4-4 4-5 4 5" fill="none" stroke-width="2.400"/>',
  wings:
    '<path d="M12 18Q3 17 2 6q5 4 10 4 5 0 10-4-1 11-10 12Z" fill="none"/><path d="M12 10v8" fill="none"/>',
  satchel:
    '<path d="M4 9h16v11H4ZM8 9V6q4-4 8 0v3" fill="none"/><path d="M4 9h16l-8 6Z" fill="currentColor"/>',
  fence: '<path d="M5 4v17M12 4v17M19 4v17M2 9h20M2 15h20" fill="none"/>',
}
const draw = name =>
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  (kitArt[name] ?? '') +
  '</svg>'

export function mountNight(host) {
  const $ = id => document.getElementById(id)
  const set = (id, value) => {
    const node = $(id)
    if (node.textContent !== String(value)) node.textContent = value
  }
  const commas = n => n.toLocaleString('en-US')
  let plan,
    marks = nightMarks,
    seen = 0,
    chain = 0,
    shown = '',
    result,
    airborne = 0,
    told = false,
    settled = 0,
    held = false,
    tipped = false,
    hint = 0
  const floats = []
  for (const id of ['night-rush', 'night-daily']) $(id).querySelector('.art').innerHTML = nightArt
  $('night-rush').onclick = () => begin('rush')
  $('night-daily').onclick = () => begin('daily')

  function home() {
    const best = bestNight()
    set('night-best', best.legs ? 'Best leg ' + best.legs : 'New')
  }
  function begin(kind, options) {
    const { e } = host.vm()
    plan = planNight(kind, options)
    marks = kind === 'daily' ? dailyMarks(e, plan.seed) : nightMarks
    if (!e.nightStart(plan.seed, 1)) throw Error('Missing night slope')
    chain = airborne = 0
    result = undefined
    told = held = false
    lay()
    if (!tipped) hint = 1
    globalThis.veyraPassport?.show(false)
  }
  function lay() {
    const { e, s } = host.vm()
    seen = s.notices
    settled = 0
    shown = ''
    for (const f of floats.splice(0)) f.node.remove()
    host.stage()
    document.body.dataset.night = 'true'
    $('night-card').hidden = true
    set('night-leg', plan.kind === 'daily' ? s.nightLeg + ' / ' + dailyLegs : s.nightLeg)
    e.nightRide(0, 0, false, false)
  }
  const on = () => host.vm().s.nightLeg > 0
  function toss() {
    if (host.vm().e.nightToss()) {
      hint = 0
      tipped = true
    }
  }
  function float(text, kind, i) {
    const node = document.createElement('div')
    node.className = 'night-float ' + kind
    node.innerHTML = text
    $('night-hud').append(node)
    floats.push({ node, i, born: performance.now() })
    if (floats.length > 6) floats.shift().node.remove()
  }
  function hear() {
    const { s, data } = host.vm()
    while (seen < s.notices) {
      const i = seen++ % 32,
        kind = data['notice.kind'][i],
        worth = data['notice.worth'][i]
      if (kind === 1) {
        const air = worth & 1,
          sharp = worth & 2
        airborne += air
        float(
          '<b>+' +
            (worth >> 2) +
            '</b>' +
            (air ? '<span>Air mail</span>' : '') +
            (sharp ? '<span>First class</span>' : ''),
          sharp ? 'sharp' : air ? 'air' : 'plain',
          i,
        )
        host.sound('latch', 0.34, 0.92 + 0.045 * Math.min(12, s.chain))
        if (airborne === 5) globalThis.veyraPassport?.report('feat', { id: 'airmail' })
      } else if (kind === 2) float('<b>Astray</b>', 'lost', i)
      else if (kind === 3 && chain > 2) float('<b>Missed a box</b>', 'lost', i)
      else if (kind === 6) {
        float('<b>Dug out!</b>', 'sharp', i)
        host.sound('shove', 0.6, 0.6)
      } else if (kind === 7) host.sound('shove', 0.75, 0.45)
      else if (kind === 9) host.sound('scrape', 0.22, 1.9)
      else if (kind === 10) float('<b>Fence up</b>', 'air', i)
      else if (kind === 8 && worth) globalThis.veyraPassport?.report('feat', { id: 'fullround' })
    }
    chain = s.chain
  }
  // Clip space to page pixels.
  const place = (node, s) => {
    const w = innerWidth,
      h = innerHeight
    node.style.transform =
      'translate(' + ((s.markX + 1) / 2) * w + 'px,' + ((1 - s.markY) / 2) * h + 'px)'
  }
  function ring() {
    const { e, s, data } = host.vm()
    const node = $('night-ring'),
      k = s.cueBox
    const near = k >= 0 && s.phase === 1 && data['post.got'][k] === 0 && s.cueError < 26
    const visible = near && s.cueError > -4 && e.markBox(k)
    node.hidden = !visible
    if (!visible) return
    place(node, s)
    const owl = data['post.kind'][k] === 2
    const gap = Math.max(0, s.cueError)
    node.style.setProperty('--gap', (1 + Math.min(2.2, gap / 9)).toFixed(3))
    node.dataset.kind = ['plain', 'gold', 'owl'][data['post.kind'][k]]
    node.dataset.state = s.cueReady ? 'now' : owl && gap < 9 && s.height <= 0.2 ? 'jump' : 'wait'
    node.dataset.empty = String(!s.bag)
    set('night-cue', !s.bag ? 'No letters' : s.cueReady ? 'Throw' : owl && gap < 9 ? 'Jump' : '')
  }
  function gauge() {
    const { e, s } = host.vm()
    $('night-lead').hidden = s.nightPhase !== 0
    const lead = Math.max(0, e.lead())
    $('night-lead').style.setProperty('--lead', Math.min(1, lead / 90).toFixed(3))
    $('night-lead').dataset.state =
      s.holding > 0 ? 'held' : lead < 16 ? 'close' : lead < 32 ? 'near' : 'far'
    set('night-metres', Math.round(lead) + ' m')
    const close = s.nightPhase === 0 && s.phase === 1 ? Math.max(0, 1 - lead / 24) : 0
    $('night-frost').style.opacity = (s.nightPhase === 2 ? 1 : close * 0.9).toFixed(2)
    host.rumble(s.phase === 1 ? Math.max(0, 1 - lead / 60) : s.nightPhase === 2 ? 0.6 : 0)
  }
  function hud(dt) {
    const { e, s } = host.vm()
    if (!on()) return
    hear()
    const now = performance.now()
    for (const f of [...floats]) {
      if (now - f.born > 1250) {
        f.node.remove()
        floats.splice(floats.indexOf(f), 1)
      } else if (e.markNotice(f.i)) place(f.node, s)
    }
    set('night-postage', commas(s.postage))
    set('night-bag', s.bag)
    $('night-bag').parentNode.dataset.low = String(s.bag < 3)
    const rate = e.rate()
    set('night-rate', '×' + rate)
    $('night-chain').dataset.rate = rate
    $('night-pips').style.setProperty('--fill', rate > 4 ? 1 : (s.chain % 3) / 3)
    ring()
    gauge()
    const count = s.phase === 5
    $('count').hidden = true
    $('night-banner').hidden = !count || s.countdown < 34
    if (count)
      set('night-banner', s.nightLeg === 1 ? 'The slope let go. Ride!' : 'Leg ' + s.nightLeg)
    const talk = hint && s.phase === 1 && s.nightLeg === 1 && s.legTicks > 40
    $('night-tip').hidden = !talk
    if (s.nightPhase === 2) {
      e.nightSettle(dt)
      settled += dt
      if (settled > 1.15) card('end')
    } else if (s.nightPhase === 1) {
      settled += dt
      if (settled > 0.5) card(plan.kind === 'daily' && s.nightLeg >= dailyLegs ? 'end' : 'kits')
    } else if (s.phase === 2) card('pause')
  }
  function finish() {
    const { s } = host.vm()
    if (result) return result
    result = judgeNight(plan, s, marks)
    result.record = plan.kind === 'rush' && keepNight(result.legs, s.postage)
    if (plan.counted && !told)
      globalThis.veyraPassport?.report('medal', {
        mode: plan.kind,
        medal: result.medal,
        ...(plan.kind === 'rush' ? { score: result.legs } : {}),
      })
    told = true
    globalThis.veyraPassport?.show(true)
    return result
  }
  const button = (act, label, kind = '') =>
    '<button data-act="' + act + '" class="' + kind + '"><span>' + label + '</span></button>'
  function card(kind) {
    if (shown === kind) return
    shown = kind
    host.quiet()
    const { e, s, data } = host.vm()
    const box = $('night-card')
    box.dataset.kind = kind
    if (kind === 'pause')
      box.innerHTML =
        '<h2>Paused</h2><p>Leg ' +
        s.nightLeg +
        ' · ' +
        commas(s.postage) +
        ' postage</p><div class="row">' +
        button('leave', 'Lodge', 'plain') +
        button('go', 'Ride on', 'leather') +
        '</div>'
    else if (kind === 'kits')
      box.innerHTML =
        '<h2>Leg ' +
        s.nightLeg +
        ' delivered</h2><p>' +
        s.legDelivered +
        ' of ' +
        s.boxes +
        ' boxes' +
        (e.fullRound() ? ' · full round +60' : '') +
        ' · spare letters +' +
        e.leftovers() +
        '</p><div class="kits">' +
        [...data.choice]
          .map((n, i) => {
            const [icon, name, text] = nightKits[n]
            const have = data.kit[n]
            return (
              '<button class="kit" data-act="kit-' +
              i +
              '" data-kit="' +
              icon +
              '"><kbd>' +
              (i + 1) +
              '</kbd><i>' +
              draw(icon) +
              '</i><b>' +
              name +
              '</b><small>' +
              text +
              '</small><em>' +
              (have ? 'Have ' + have : 'Take') +
              '</em></button>'
            )
          })
          .join('') +
        '</div>'
    else {
      const r = finish(),
        daily = plan.kind === 'daily',
        next = marks[r.medal]
      const unit = n => (daily ? commas(n) : 'Leg ' + n)
      box.innerHTML =
        '<h2>' +
        (s.nightPhase === 2 ? 'Snowed under' : 'All letters delivered') +
        '</h2><div class="seals">' +
        [1, 2, 3]
          .map(
            n =>
              '<span class="seal m' +
              n +
              (r.medal >= n ? ' got' : '') +
              '">' +
              snowIcon('star') +
              '<small>' +
              unit(marks[n - 1]) +
              '</small></span>',
          )
          .join('') +
        '</div><dl>' +
        [
          [r.legs, 'legs'],
          [commas(s.postage), 'postage'],
          [s.delivered, 'letters'],
          [s.topChain, 'best chain'],
        ]
          .map(([n, label]) => '<div><dt>' + label + '</dt><dd>' + n + '</dd></div>')
          .join('') +
        '</dl><p>' +
        (r.record ? 'Your best night. ' : '') +
        (next !== undefined
          ? nightMedals[r.medal + 1] + ' from ' + (daily ? unit(next) : 'leg ' + next) + '. '
          : 'Gold. ') +
        (plan.counted ? '' : 'A past day earns no medal. ') +
        (s.airborne < 3
          ? 'A letter thrown from a jump pays twice.'
          : 'Every letter that lands holds the snow back.') +
        '</p><div class="row">' +
        button('leave', 'Lodge', 'plain') +
        button('again', daily ? 'Try again' : 'Ride again', 'leather') +
        '</div>'
    }
    box.hidden = false
    box.querySelector('.leather, .kit')?.focus({ preventScroll: true })
  }
  function act(name) {
    const { e, s } = host.vm()
    if (name === 'leave') return leave()
    if (name === 'again') return begin(plan.kind, { day: plan.day })
    if (name === 'go') {
      if (!e.resume()) return
      shown = ''
      $('night-card').hidden = true
      return host.wake()
    }
    if (name.startsWith('kit-') && s.nightPhase === 1 && e.takeKit(+name.at(-1))) {
      lay()
      host.wake()
    }
  }
  function leave() {
    if (result === undefined && host.vm().s.nightLeg > 1) finish()
    host.vm().e.nightStop()
    delete document.body.dataset.night
    $('night-card').hidden = true
    $('night-frost').style.opacity = 0
    host.rumble(0)
    globalThis.veyraPassport?.show(true)
    home()
    host.home()
  }
  $('night-card').onclick = event => {
    const name = event.target.closest('[data-act]')?.dataset.act
    if (name) act(name)
  }
  // True when the night used the key.
  function key(code, repeat) {
    const { s } = host.vm()
    if (shown && !$('night-card').hidden) {
      if (repeat) return true
      const n = ['Digit1', 'Digit2', 'Digit3'].indexOf(code)
      if (shown === 'kits' && n >= 0) act('kit-' + n)
      else if (shown === 'pause' && (code === 'Escape' || code === 'KeyP')) act('go')
      else if (code === 'Escape') act('leave')
      else return false
      return true
    }
    if (['KeyE', 'KeyF', 'KeyW', 'ArrowUp'].includes(code)) {
      if (!repeat) toss()
      return true
    }
    return ['KeyR', 'KeyG', 'KeyM', 'KeyJ', 'KeyO'].includes(code) && s.nightLeg > 0
  }
  home()
  return { begin, on, hud, key, toss, leave }
}
