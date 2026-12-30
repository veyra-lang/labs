import { lantern, padMark, watchman } from './watch.mjs'
import { circle, line, mono, rect, shape } from '../paint.mjs'
import { recording } from '../recording.mjs'
import { reelBytes, reelProof, restoreReels, screening } from './reels.mjs'
import source from './sim.vey'

const palette = ['#31755f', '#496379', '#80526e', '#15617a', '#b13d24']
const ink = '#201e1a'
export function cuttingRoom(app, reels, adopt) {
  const { extra, a, get } = app
  let archive = null,
    playing = false,
    at = 0
  const room = recording(app, {
    id: 'filmArchive',
    title: 'Cutting room',
    prefix: 'second-take',
    limit: reelBytes,
    body: () => `
      <label id="takeSelector">Review take<select id="takeNumber"></select></label>
      <canvas id="cutPreview" width="960" height="392" aria-hidden="true"></canvas>
      <output id="filmFrame"></output>
      <input id="filmTime" type="range" min="0" step="1" aria-label="Frame">
      <div id="filmMarks"><button id="watchTake"></button><button id="findSound" hidden>Footstep</button><button id="findAlarm" hidden>Beam</button><button id="findPass" hidden>Ticket</button><button id="findDiamond">Pickup</button><button id="findRelay">Handover</button><button id="findExit">End</button></div>
      <p id="filmNote"></p>`,
    capture: () => reels.capture(),
    proof: data => reelProof(source, data),
    load: text => {
      restoreReels(reels, text, get('booking'))
      adopt()
    },
    onOpen: prepare,
    onClose: () => {
      archive = null
      playing = false
    },
  })
  const { find } = room
  const canvas = find('#cutPreview'),
    g = canvas.getContext('2d')
  const selector = find('#takeNumber'),
    slider = find('#filmTime'),
    play = find('#watchTake')
  const door = find('#filmNote')
  const reel = () => archive.shots[+selector.value]
  const time = t => (t / 60).toFixed(2) + ' s'
  const open = document.createElement('button')
  open.id = 'viewReels'

  open.textContent = 'Reels'
  open.title = 'Review, save or load takes'

  open.onclick = room.show
  extra.append(open)
  function prepare() {
    archive = screening(app.vm, JSON.stringify(reels.capture()), true)
    selector.replaceChildren()
    const { film } = archive
    for (const [i, strip] of archive.shots.entries()) {
      const who = i === film.result.courier ? 'Courier' : 'Take ' + (i + 1)
      selector.add(new Option(who + '  ·  ' + time(strip.length - 1), i))
    }
    selector.value = String(film.result.take)
    choose()
  }
  function choose() {
    const frames = reel()
    const handoff = archive.film.result.exchange
    const relay = +selector.value === archive.film.result.take && handoff >= 0 ? handoff + 1 : -1
    const collected = frames.findIndex(s => s.owner >= 0)
    slider.max = String(frames.length - 1)
    slider.disabled = play.disabled = frames.length <= 1
    const night = !!frames[0].guard
    find('#findSound').hidden = find('#findAlarm').hidden = !night
    if (night) {
      const steps = frames.flatMap((s, i) => (i > 0 && s.guard.noteAt === i - 1 ? [i] : []))
      const alarm = frames.findIndex(s => s.guard.alarmAt >= 0)
      const crossed = frames.findIndex(s => s.guard.suspicion > 0)
      const next = find('#findSound')
      next.disabled = steps.length === 0
      next.title = 'Next recorded footstep'
      // A handover opens near the end. Begin the cue tour at the first
      // recorded step regardless of the initial playhead position.
      let cue = 0
      next.onclick = () => {
        seek(steps[cue])
        cue = (cue + 1) % steps.length
      }
      find('#findAlarm').textContent = alarm >= 0 ? 'Caught' : 'Beam'
      jumpButton('#findAlarm', alarm >= 0 ? alarm : crossed)
    }
    const pass = frames.findIndex(f => f.pass?.punched)
    find('#findPass').hidden = pass < 0
    jumpButton('#findPass', pass)
    jumpButton('#findDiamond', collected)
    jumpButton('#findRelay', relay)
    jumpButton('#findExit', frames.length - 1)
    seek(relay >= 0 ? relay : frames.length - 1)
  }
  function jumpButton(id, index) {
    const button = find(id)
    button.disabled = index < 0
    button.onclick = () => seek(index)
  }
  function seek(frame) {
    at = frame
    playing = false
    draw()
  }
  function draw() {
    const frames = reel(),
      index = Math.min(frames.length - 1, Math.floor(at))
    const sample = frames[index],
      active = +selector.value
    slider.value = String(index)
    play.textContent = playing ? 'Pause' : 'Play'
    play.setAttribute('aria-pressed', String(playing))
    const courier = archive.film.result.courier
    const owner =
      sample.owner < 0 ? 'At the vault' : sample.owner === courier ? 'With courier' : 'With actor'
    find('#filmFrame').textContent = 'Frame ' + index + '  ·  ' + time(index) + '  ·  ' + owner
    const opened = sample.opened.reduce((n, k) => n + k, 0)
    const exchange = archive.film.result.exchange
    const note =
      exchange >= 0 && archive.film.result.take === active
        ? 'Handover at frame ' + (exchange + 1) + '. '
        : 'Doors open ' + opened + '/' + sample.opened.length + '. '
    door.textContent = note + 'Drag the timeline to inspect any moment.'

    const guard = sample.guard
    if (guard) {
      const place = guard.lastBell < 0 ? '' : guard.lastBell ? ' on B' : ' on A'
      const steps = (active ? 'Heard ' + guard.heard : 'Recorded ' + guard.stepCount) + place
      const sight =
        guard.alarmAt >= 0
          ? 'Caught at frame ' + (guard.alarmAt + 1)
          : guard.sealedAway
            ? 'Shutter closed'
            : guard.suspicion
              ? 'In sight'
              : 'Out of sight'
      door.textContent =
        steps + ' · ' + sight + ' · ' + (sample.opened[0] ? 'Shutter open' : 'Shutter shut')
    }
    rect(g, 0, 0, 960, 392, guard ? '#a0b6b5' : '#e7d8b8')
    if (guard) {
      lantern(g, app.e, guard, a['plate.wall'][0], 1)
      for (let j = 0; j < app.e.audible(); j++)
        padMark(g, a['brass.x'][j], a['brass.y'][j], j, guard.lastBell === j, 1, false)
      watchman(g, app.e, guard, sample.tick, 1, 1, true)
    }
    for (let i = 0; i < 960; i += 32)
      line(
        g,
        [
          [i, 0],
          [i, 392],
        ],
        '#98754a25',
        1.8,
      )
    for (let i = 0; i < 392; i += 32)
      line(
        g,
        [
          [0, i],
          [960, i],
        ],
        '#98754a25',
        1.8,
      )
    for (const [i, on] of sample.opened.entries()) {
      const x = a['plate.x'][i],
        y = a['plate.y'][i],
        wall = a['plate.wall'][i],
        gap = a['plate.gap'][i]
      rect(g, wall - 7, 0, 14, gap - 55, ink)
      rect(g, wall - 7, gap + 55, 14, 392 - gap - 55, ink)
      if (!on) rect(g, wall - 4, gap - 55, 8, 110, '#993e2e')
      if (guard) continue
      circle(g, x, y, 32, on ? '#94bda7' : '#f9c96b', ink, 3)
      mono(g, String(i + 1), x, y, 22, ink, 'center')
    }
    for (let j = 0; j <= active; j++) {
      const route = []
      for (let k = 0; k < index; k += 3) route.push(frames[k].points[j])
      route.push(sample.points[j])
      if (j !== active) g.setLineDash([6, 7])
      line(g, route, palette[j], 5)
      g.setLineDash([])
    }
    if (app.e.handoff() || archive.film.stage === 5) {
      if (app.e.handoff()) circle(g, get('meetX'), get('meetY'), 28, null, '#10877f', 4)
      circle(g, 53, 196, 29, null, '#176a50', 4)
    }
    if (sample.pass?.ready || sample.pass?.punched) {
      const { x, y, punched } = sample.pass
      rect(g, x - 24, y - 17, 48, 34, punched ? '#195344' : '#b03722', 4, ink, 2)
      mono(g, punched ? '✓' : 'T', x, y, 21, '#fff9eb', 'center')
      door.textContent += ' · Ticket ' + (punched ? 'punched' : 'waiting')
    }
    for (const [i, [x, y]] of sample.points.entries()) {
      circle(g, x, y, 18, palette[i], ink, 2.4)
      mono(g, String(i + 1), x, y, 22, '#fff9eb', 'center')
    }
    const [xx, yy] = sample.owner >= 0 ? sample.points[sample.owner] : [get('lootX'), get('lootY')]
    const x = xx + (sample.owner < 0 ? 0 : 26),
      y = yy - (sample.owner < 0 ? 0 : 22)
    if (sample.owner >= 0 && exchange >= 0 && Math.abs(index - exchange - 1) < 16)
      circle(g, x, y, 39, null, '#bf5a20', 4)
    shape(
      g,
      [
        [x - 19, y - 5],
        [x - 11, y - 15],
        [x + 11, y - 15],
        [x + 19, y - 5],
        [x, y + 18],
      ],
      '#ffca42',
      ink,
      3.8,
    )
  }
  slider.oninput = () => seek(+slider.value)
  selector.onchange = choose
  play.onclick = () => {
    if (at >= reel().length - 1) at = 0
    playing = !playing
    draw()
  }
  return {
    active: () => room.dialog.open,
    update(dt) {
      if (!archive || !playing) return
      at += dt * 60
      if (at >= reel().length - 1) playing = false
      draw()
    },
    show: room.show,
  }
}
