import { surface, saveCanvas } from '../paint.mjs'

const reefs = ['Sunlit shelf', 'Kelp forest', 'Violet vents']
const key = 'below-the-blue.migration.1'

// Store the best completed crossing. A dive's photographs stay on this
// page, including when a migration starts, fails or is restarted.
function bestScore() {
  try {
    const score = Number(localStorage.getItem(key))
    return Number.isInteger(score) && score >= 6 && score <= 81 ? score : 0
  } catch {
    return 0
  }
}

export function migration(app, water) {
  const { e, get, $, extra, keys, c } = app
  const chart = document.createElement('section')
  chart.id = 'shoal'
  chart.innerHTML = `
    <div class="shoalTitle"><small></small><strong></strong></div>
    <div class="shoalCount"><span></span><i></i><b></b></div>
    <div class="shoalGuide"><strong role="status"></strong><span></span></div>
  `
  extra.append(chart)
  const title = chart.querySelector('.shoalTitle strong')
  const chapter = chart.querySelector('small')
  const inside = chart.querySelector('.shoalCount span')
  const count = chart.querySelector('.shoalCount b')
  const marks = chart.querySelector('.shoalCount i')
  const info = chart.querySelector('.shoalGuide strong')
  const cue = chart.querySelector('.shoalGuide span')
  const lamps = Array.from({ length: 9 }, () => marks.appendChild(document.createElement('i')))
  const mode = app.button('migration', 'Guide school', toggle)
  mode.title = 'Lead nine bells across three habitats'
  const rally = app.button('callSchool', 'Call in', call, 'action')
  const again = app.button('driftAgain', 'Restart', start)
  const postcard = app.button('driftCard', 'Save card', save)
  let crossing = 0
  let hold = null,
    carry = 0,
    last = '',
    best = bestScore(),
    logged = false
  const saved = n => n + ' rescue' + (n === 1 ? '' : 's')
  function save() {
    water.draw()
    const ctx = surface(1480, 1000),
      scale = Math.min(1480 / c.width, 810 / c.height)
    const w = scale * c.width,
      h = scale * c.height
    ctx.fillStyle = '#041420'
    ctx.fillRect(0, 0, 1480, 1000)
    ctx.drawImage(c, (1480 - w) / 2, (810 - h) / 2, w, h)
    ctx.font = '700 54px Title'
    ctx.fillStyle = '#cffff7'
    ctx.fillText(get('sheltered') + ' of 9 arrived at the violet vents', 50, 895)
    ctx.font = '500 30px Plex'
    ctx.fillStyle = '#a5dcd7'
    ctx.fillText(
      'BELOW THE BLUE    /    ' +
        get('tideScore') +
        ' safe passages    /    ' +
        saved(get('rescued')),
      50,
      957,
    )
    saveCanvas(ctx.canvas, 'below-the-blue-crossing')
  }
  function call() {
    if (e.callSchool()) render()
  }
  function start() {
    if (crossing) e.sail(crossing)
    else e.startMigration()
    last = ''
    carry = 0
    hold = null
    logged = false
    document.body.classList.add('drifting')
    mode.setAttribute('aria-pressed', 'true')
    mode.textContent = 'Photo dive'
    mode.title = 'Return to your photographs'
    render()
  }
  function exit() {
    crossing = 0
    e.endMigration()
    document.body.classList.remove('drifting')
    mode.setAttribute('aria-pressed', 'false')
    mode.textContent = 'Guide school'
    mode.title = 'Lead nine bells across three habitats'
    hold = null
    last = ''
  }
  function toggle() {
    if (get('migration')) exit()
    else start()
  }
  function render() {
    const state = get('migration'),
      passed = get('passed'),
      n = get('sheltered'),
      size = get('schoolSize')
    const left = get('calls'),
      strays = get('strays')
    const done = state === 3 || state < 0
    if (!crossing && state === 3 && !logged) {
      best = Math.max(best, get('tideScore'))
      try {
        localStorage.setItem(key, String(best))
      } catch {}
      logged = true
    }
    const hot = get('signalTime') > 0
    const ring = e.echoGate(),
      ready = e.callWindow()
    const code = [state, passed, n, size, left, strays, hot, crossing, ring, ready].join()
    if (last === code) return
    last = code
    chart.dataset.state = state === 1 ? 'ready' : state < 0 ? 'lost' : state === 3 ? 'home' : 'swim'
    chapter.textContent = 'Gate ' + (done ? passed : passed + 1) + ' / ' + e.gateTotal()
    title.textContent = reefs[get('habitat')]
    inside.textContent = n + (state === 3 ? ' at home' : ' in the ring')
    count.textContent = done
      ? saved(get('rescued'))
      : strays
        ? strays + ' drifting'
        : size + ' following'
    for (const [i, p] of lamps.entries()) {
      if (state === 3) {
        p.className = e.homeSlot(i) < 0 ? 'lost' : ''
        continue
      }
      p.className = app.a['school.lost'][i] ? 'lost' : app.a['school.warned'][i] ? 'stray' : ''
    }
    info.textContent =
      state === 1
        ? 'Lead at least six to the violet vents.'
        : state < 0
          ? 'The tide split the school.'
          : state === 3
            ? n + ' bells made it home.'
            : strays
              ? 'Bring the amber bells back.'
              : hot
                ? 'The school is closing in.'
                : n === size
                  ? 'Hold your light here.'
                  : n >= 6
                    ? 'Keep the group inside.'
                    : 'Follow the ring.'
    cue.textContent = done
      ? get('tideScore') +
        ' / 81 crossings · ' +
        get('safePasses') +
        ' perfect' +
        (best ? ' · Best ' + best : '')
      : state === 1
        ? 'Tap the ring to begin. Drag the light or use the arrow keys.'
        : strays
          ? 'Two misses in a row lose a bell. Call in to tighten the group.'
          : passed === 8
            ? 'Keep at least six inside until the ring closes.'
            : 'Stay inside until the rim runs out. Call in to gather stragglers.'
    again.textContent = done ? 'Try again' : 'Restart'
    postcard.hidden = state !== 3
    rally.hidden = done
    rally.textContent = hot ? 'Calling…' : 'Call in · ' + left
    if (crossing && !done) {
      if (state === 1) info.textContent = 'Bring ' + e.quota() + ' bells home. Tap the ring.'
      if (ring && state === 2)
        info.textContent = hot
          ? 'The beacon heard you.'
          : ready
            ? 'Call in now!'
            : 'Wait for the silver rim.'
      if (ring)
        cue.textContent =
          state === 1
            ? 'Follow the ring. Call in when the silver rim fills.'
            : ready
              ? 'Press Call in or Space before the gate shuts.'
              : 'Keep the school inside. A call is required at this gate.'
      else if (state === 2)
        cue.textContent =
          passed === e.gateTotal() - 1
            ? 'Keep ' + e.quota() + ' bells inside for the last tide.'
            : 'Follow the moving ring. A second miss loses a bell.'
      if (hot && ring) cue.textContent = 'Stay inside until the tide turns.'
      if (ring) rally.textContent = hot ? 'Answered' : ready ? 'Call in now' : 'Wait for rim'
      else if (
        left <=
        app.a.songs[crossing - 1].toString(2).split('1').length - 1 - get('echoCount')
      )
        rally.textContent = 'Reserved'
    }
    rally.disabled =
      state !== 2 ||
      hot ||
      left === 0 ||
      (ring && !ready) ||
      (crossing &&
        !ring &&
        left <= app.a.songs[crossing - 1].toString(2).split('1').length - 1 - get('echoCount'))
    rally.title = 'Pull the school together · Space'
  }
  function steer(p) {
    const scale = 2 / Math.min(app.w, app.h)
    e.guide((p.x - app.w * 0.5) * scale, (app.h * 0.5 - p.y) * scale)
    render()
  }
  function update(dt) {
    if (get('migration') === 1 || get('migration') === 2) {
      const dx = Number(keys.has('ArrowRight')) - Number(keys.has('ArrowLeft'))
      const dy = Number(keys.has('ArrowUp')) - Number(keys.has('ArrowDown'))
      if (dx || dy) e.guide(get('lureX') + dx * dt * 1.25, get('lureY') + dy * dt * 1.25)
      if (get('migration') === 2) {
        carry += dt * 120
        while (carry >= 1) {
          carry--
          e.swim()
        }
      }
      render()
    }
  }
  return {
    active: () => !!get('migration'),
    crossing(n) {
      crossing = n
      start()
    },
    exit,
    update,
    press(p) {
      if (hold == null) {
        hold = p.id
        steer(p)
      }
    },
    move(p) {
      if (hold === p.id) steer(p)
    },
    release(p) {
      if (hold === p.id) hold = null
    },
    pause() {
      hold = null
    },
    key(k) {
      if (k === 'Space' || k === 'KeyF') call()
    },
  }
}
