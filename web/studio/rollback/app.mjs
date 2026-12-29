import { board } from './arena.mjs'
import { Practice, roster, idText, settings, score, interception } from './lab.mjs'
import { study } from './study.mjs'
import { roomUI } from './lobby.mjs'

const $ = id => document.getElementById(id)
const text = (id, value) => {
  const item = $(id)
  if (item.textContent !== String(value)) item.textContent = value
}
// The hosted editor adds install metadata for the whole Studio. A saved
// one-file game must not request neighbouring files when opened locally.
function standalonePage() {
  const page = document.documentElement.cloneNode(true)
  for (const link of page.querySelectorAll(
    'head link[rel="manifest"], head link[rel="apple-touch-icon"]',
  ))
    link.remove()
  const policy = page.querySelector('meta[http-equiv="Content-Security-Policy"]')
  if (policy) policy.content = policy.content.replace(" manifest-src 'self';", '')
  return '<!doctype html>\n' + page.outerHTML
}
function boot() {
  // Capture the clean project once. Room codes, temporary addresses,
  // recordings and unsaved editor text must never enter a standalone page.
  const pristine = standalonePage()
  const original = new TextDecoder().decode(
    Uint8Array.from(atob($('rules').textContent.trim()), c => c.charCodeAt(0)),
  )
  // A saved project can contain a secondary caption. Preserve the source data.
  const tr = word => String(word).split('|', 1)[0]
  const smaller = matchMedia('(prefers-reduced-motion: reduce)')
  const canvas = board($('ring'))
  let source = original,
    room = null,
    offline = null,
    saved = null
  let mode = 'idle',
    snapshot,
    pending = 0,
    prior = 0,
    last = performance.now(),
    carry = 0,
    busy = false
  let correction = null,
    changedAt = 0,
    caption = '',
    incident = '',
    warning = false
  const session = () => (room ? room.match : offline?.local)
  const api = {
    tr,
    original,
    get source() {
      return source
    },
    get room() {
      return room
    },
    get online() {
      return !!room
    },
    get correction() {
      return correction
    },
    open(id) {
      if (mode === 'running' && !room) pause()
      const dialog = $(id)
      if (!dialog.open) dialog.showModal()
      dialog.scrollTop = 0
    },
    recording() {
      return session()?.confirmed ? session().recording() : saved
    },
    practice,
    replace(next) {
      if (room) throw Error('room')
      const demo = interception(next)
      const required = [
        'moth.angle',
        'moth.lane',
        'moth.aim',
        'moth.score',
        'moth.dash',
        'moth.wait',
        'moth.shield',
        'moth.flash',
        'spark.angle',
        'spark.lane',
        'spark.sleep',
      ]
      if (
        required.some(
          key => demo.after.fields[key]?.length !== (key.startsWith('moth.') ? 4 : 8),
        ) ||
        demo.after.values.tick !== 24 ||
        demo.after.values.pilots !== 2 ||
        !Number.isInteger(demo.after.values.winner)
      )
        throw Error('Keep the moth and spark fields.')
      source = next
      practice()
    },
    attach(next) {
      if (offline?.local.confirmed) saved = offline.local.recording()
      offline?.dispose()
      offline = null
      room = next
      move('lobby')
    },
    leave() {
      if (room?.match?.confirmed) saved = room.match.recording()
      room?.close()
      room = null
      preview()
    },
    network(event) {
      if (!room) return
      if (event.event === 'start') {
        saved = null
        resetInput()
        move('running')
        window.scrollTo(0, 0)
      }
      if (event.event === 'packet') {
        if (event.report) noteCorrection(event)
        if (document.hidden && mode === 'running') pump(performance.now())
      }
      if (event.event === 'wake' && document.hidden) pump(performance.now())
      if (event.event === 'lost') {
        incident = 'Link interrupted. Reconnect in Room or finish in practice.'
        warning = true
        move('lobby')
        roomControls.open()
      }
      if (event.event === 'error') {
        if (room.phase === 'fault') {
          incident = 'The games disagree. Keep the recordings.'
          warning = true
          move('lobby')
          roomControls.open()
        }
      }
      if (event.event === 'finish') move('finished')
    },
  }
  const roomControls = roomUI(api)
  study(api, pristine)
  function prepareControls() {
    document.title = 'Lantern Circuit · Veyra Studio'
    const standalone = location.protocol === 'file:'
    text('studio', standalone ? 'Studio online' : 'Studio')
    $('studio').href =
      (standalone ? 'https://veyra-lang.github.io/engine/studio/start.html' : './start.html') +
      '#orchard'
    for (const button of document.querySelectorAll('[data-close]'))
      button.setAttribute('aria-label', 'Close')
    $('scores').setAttribute('aria-label', 'Scores')
    $('ring').setAttribute(
      'aria-label',
      'Race on two rings. Use Space to switch and Shift to dash.',
    )
    caption = incident = ''
    delay()
  }
  function delay() {
    const lag = +$('delay').value
    text('delayLabel', Math.round((lag * 1000) / 60) + ' ms')
    offline?.delay(lag, $('loss').checked)
  }
  function resetInput() {
    pending = prior = 0
    correction = null
    caption = incident = ''
    warning = false
  }
  function preview() {
    if (room) return
    offline?.dispose()
    offline = new Practice(source, { players: +$('count').value })
    resetInput()
    delay()
    move('idle')
  }
  function practice(record, seat = 0) {
    if (room) return
    const fresh = new Practice(source, { players: +$('count').value, record, seat })
    offline?.dispose()
    offline = fresh
    $('count').value = String(offline.local.players)
    saved = null
    resetInput()
    delay()
    move('running')
    window.scrollTo(0, 0)
    $('switch').focus({ preventScroll: true })
  }
  function pause() {
    if (room || !['running', 'paused'].includes(mode)) return
    pending = 0
    move(mode === 'running' ? 'paused' : 'running')
  }
  function move(next) {
    mode = next
    document.body.dataset.mode = mode
    last = performance.now()
    carry = 0
    if (session()) snapshot = session().snapshot()
    layout()
    draw()
  }
  function layout() {
    const playing = mode === 'running' || mode === 'paused'
    const completed = mode === 'finished'
    const network = Boolean(room)
    const seat = session()?.seat ?? 0
    const n = session()?.players ?? +$('count').value
    $('steer').hidden = !playing
    $('switch').disabled = mode !== 'running'
    $('dash').disabled = mode !== 'running'
    $('finish').hidden = !completed
    $('startRow').hidden = playing || network
    $('liveRow').hidden = !playing && !network
    $('roomView').hidden = !network
    $('reset').hidden = $('pause').hidden = network
    $('setup').hidden = $('lossLabel').hidden = network
    $('count').disabled = playing
    $('lesson').disabled = $('files').disabled = $('source').disabled = network && playing
    text('start', completed ? 'Play again' : 'Race for 20 s')
    text('pause', mode === 'paused' ? 'Resume' : 'Pause')
    text(
      'goal',
      (network ? 'Your moth' : 'Collect the most sparks') +
        (network ? ' · ' + (Math.max(0, room.seat) + 1) : ''),
    )
    text('instructions', 'Switch lanes to catch sparks. Dash through another moth to steal one.')
    const bar = $('scores')
    bar.dataset.players = n
    bar.replaceChildren()
    for (let i = 0; i < n; i++) {
      const box = document.createElement('div')
      box.className = 'player' + (i === seat ? ' self' : '')
      box.style.setProperty('--who', roster[i].tint)
      const badge = document.createElement('span')
      badge.className = 'who'
      badge.textContent = i + 1
      const label = document.createElement('strong')
      label.textContent = i === seat ? 'You' : tr(roster[i].name)
      const value = document.createElement('b')
      value.id = 'points' + i
      value.textContent = '0'
      box.append(badge, label, value)
      bar.append(box)
    }
    if (completed && snapshot) {
      const amounts = score(snapshot)
      const winners = amounts.flatMap((_, i) => (snapshot.values.winner & (1 << i) ? [i] : []))
      text(
        'finalTitle',
        !winners.length
          ? 'Round finished'
          : winners.length > 1
            ? 'Tie'
            : winners[0] === seat
              ? 'You won'
              : 'Winner · ' + tr(roster[winners[0]].name),
      )
      text('finalScore', amounts.join('  ·  '))
    }
  }
  function noteCorrection(change) {
    const t = performance.now()
    const { report, before, after } = change
    const from = score(before),
      to = score(after)
    const scoring = to.some((v, i) => v !== from[i])
    if (
      correction &&
      t - changedAt < 800 &&
      !scoring &&
      (correction.scoring || report.replayed < correction.report.replayed)
    )
      return
    correction = { ...change, scoring, seat: session().seat }
    changedAt = t
    const recipient = to.findIndex((value, i) => value > from[i])
    const donor = to.findIndex((value, i) => value < from[i])
    const action =
      recipient >= 0 && donor >= 0
        ? 'Spark moved from ' + (donor + 1) + ' to ' + (recipient + 1)
        : 'Late move from player ' + (report.seat + 1)
    caption = action + '. Ticks replayed ' + report.replayed
  }
  function draw() {
    const p = session()
    if (!p || !snapshot) {
      text('status', incident || 'Open the room to start.')
      return
    }
    const now = performance.now()
    const age = now - changedAt
    const fade = correction && !smaller.matches ? Math.max(0, 1 - age / 650) : 0
    canvas.draw(snapshot, { seat: p.seat, ghost: correction, fade })
    const amounts = score(snapshot)
    for (let i = 0; i < amounts.length; i++) text('points' + i, amounts[i])
    const stats = p.stats
    text('confirmed', snapshot.confirmed + ' / ' + snapshot.tick)
    text('fixes', stats.corrections)
    const depth = stats.largest
    const unit = depth === 1 ? 'tick' : 'ticks'
    text('rewind', depth + ' ' + unit)
    const cool = snapshot.fields['moth.wait'][p.seat]
    $('dash').setAttribute('aria-disabled', String(cool > 0))
    text('cooldown', cool ? Math.ceil(cool / 6) / 10 + ' s' : 'Shift')
    if (mode === 'running') {
      const current = snapshot.fields['moth.aim'][p.seat]
      const title = current ? 'Move inside' : 'Move outside'
      $('switch').title = title
      $('switch').setAttribute('aria-description', title)
    }
    let line = incident
    let caution = warning
    if (mode === 'idle') line = 'Practice against the computer. You are number 1.'
    else if (mode === 'paused') line = 'Paused. Adjust the delay or inspect a late move.'
    else if (mode === 'finished') line = 'All players agree. Checksum ' + idText(snapshot.hash)
    else if (p.status === 'waiting' && p.tick < p.frames) {
      line = 'Prediction limit reached. Waiting for input. Play resumes on delivery.'
      caution = true
    } else if (p.tick === p.frames) line = 'Waiting for the final inputs and checksums…'
    else if (!line && caption && age < 2500) line = caption
    else if (!line)
      line = room
        ? 'Connected. Confirmed ticks use every player’s input.'
        : 'Local simulation. A pale trail shows the old prediction.'
    $('status').classList.toggle('warn', caution)
    text('status', line)
  }
  function tick() {
    const input = pending & ~prior
    let advanced = false
    if (room) advanced = room.tick(input)
    else {
      const changed = offline.tick(input)
      advanced = changed.advanced
      for (const report of changed.changes) noteCorrection(report)
    }
    if (advanced) {
      prior = input
      pending &= ~input
    }
    if (!room && offline.verified) move('finished')
  }
  function pump(now) {
    if (busy || mode !== 'running') return
    busy = true
    try {
      carry += Math.max(0, Math.min(0.15, (now - last) / 1000)) * settings.hz
      last = now
      while (carry >= 1 && mode === 'running') {
        carry--
        tick()
      }
      snapshot = session().snapshot()
      draw()
    } catch (error) {
      incident = 'Simulation stopped. ' + error.message
      warning = true
      move('fault')
    } finally {
      busy = false
    }
  }
  function animate(now) {
    pump(now)
    requestAnimationFrame(animate)
  }
  function input(mask) {
    if (mode !== 'running' || document.querySelector('dialog[open]')) return
    if (mask === 2 && snapshot.fields['moth.wait'][session().seat] > 0) return
    pending |= mask
  }
  $('switch').onclick = () => input(1)
  $('dash').onclick = () => input(2)
  $('ring').onclick = () => input(1)
  $('start').onclick = () => practice()
  $('pause').onclick = pause
  $('reset').onclick = () => {
    saved = offline?.local.recording()
    preview()
  }
  $('count').onchange = () => {
    if (mode === 'idle') preview()
  }
  $('delay').oninput = delay
  $('loss').onchange = delay
  for (const button of document.querySelectorAll('[data-close]'))
    button.onclick = () => button.closest('dialog').close()
  window.addEventListener('keydown', e => {
    if (
      e.defaultPrevented ||
      e.metaKey ||
      e.ctrlKey ||
      e.altKey ||
      e.repeat ||
      document.querySelector('dialog[open]') ||
      e.target.closest('input,textarea,select')
    )
      return
    if (e.code === 'Escape' && mode === 'running' && !room) {
      pause()
      return
    }
    if (e.code === 'KeyP' && !room) {
      pause()
      return
    }
    if (e.code === 'Space' && mode === 'idle' && e.target === document.body) {
      e.preventDefault()
      practice()
      return
    }
    if (mode !== 'running') return
    if (e.code === 'Space' && !e.target.closest('button:not(#switch,#dash)')) {
      e.preventDefault()
      input(1)
    }
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      e.preventDefault()
      input(2)
    }
  })
  document.addEventListener('visibilitychange', () => {
    pending = 0
    if (document.hidden && mode === 'running' && !room) pause()
  })
  window.addEventListener('pagehide', () => room?.close())
  window.addEventListener('resize', () => draw())
  prepareControls()
  preview()
  requestAnimationFrame(animate)
}
window.addEventListener('DOMContentLoaded', boot, { once: true })
