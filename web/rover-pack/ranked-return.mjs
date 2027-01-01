// Ranked status belongs to the current socket's driver. A reload asks the
// server for that driver's live race. No token or player id in browser storage.
export const clock = ms => {
  const sec = Math.max(0, Math.ceil(ms / 1000))
  return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0')
}
export function rankedReturn(host, pack) {
  const { ui } = host,
    { net, acts } = pack
  let available = false,
    opening = false,
    until = 0,
    timer,
    restoring = false,
    driver = net.me?.tag
  const left = () => Math.max(0, until - performance.now())
  function paint() {
    clearTimeout(timer)
    const button = ui.querySelector('.match-hub [data-act="find"]')
    const remaining = left()
    if (!button || document.hidden) return
    if (!remaining && !available) {
      if (button.dataset.held) {
        delete button.dataset.held
        button.disabled = false
        button.querySelector('b').textContent = 'Join ranked'
        const n = net.state.activity?.queued
        button.querySelector('small').textContent = n ? n + ' searching' : 'Find a rival'
      }
      return
    }
    button.disabled = !available
    button.dataset.held = available ? 'return' : 'wait'
    button.querySelector('b').textContent = available ? 'Rejoin race' : 'Ranked ' + clock(remaining)
    button.querySelector('small').textContent = available
      ? 'Back to the track'
      : 'Left early · cooldown'
    if (remaining && !available) timer = setTimeout(paint, Math.min(remaining, 1000))
  }
  async function restore() {
    if (!available || restoring || net.room || net.state.link !== 'on') return
    restoring = true
    try {
      const got = await net.join({ kind: 'recover' })
      if (!got?.ok) {
        available = false
        if (!net.room) pack.screens.online()
        if (got?.why !== 'left') host.notice(got?.text || 'This race has ended.')
      }
    } finally {
      restoring = false
    }
  }
  pack.paintRank = paint
  pack.rankEntry = () => {
    if (available) {
      void restore()
      return true
    }
    const ms = left()
    if (ms) {
      host.notice('Ranked opens in ' + clock(ms) + '. Quick Play is available.')
      return true
    }
    return false
  }
  function tryReturn() {
    if (
      !opening ||
      !available ||
      document.hidden ||
      pack.garage.first ||
      net.room ||
      ui.querySelector('dialog[open]')
    )
      return
    if (['home', 'online'].includes(host.screen())) void restore()
  }
  function banner() {
    const racing = host.race()
    const lost = net.room?.status === 'reconnecting' && racing?.plan?.ranked && !racing.results
    const node = ui.querySelector('.rank-return')
    if (!lost) {
      node?.remove()
      return
    }
    if (node) return
    const note = document.createElement('aside')
    note.className = 'rank-return'
    note.setAttribute('role', 'status')
    note.innerHTML =
      '<strong>Reconnecting</strong><span>Race continues · Your seat is held until the finish</span>'
    ui.append(note)
  }
  net.on(event => {
    if (event.type === 'me' && driver !== net.me?.tag) {
      driver = net.me?.tag
      available = opening = false
      until = 0
      paint()
    }
    if (event.type === 'rankAccess') {
      const was = left() > 0
      until = performance.now() + Math.max(0, Number(event.remaining) || 0)
      available = !!event.recoverable
      // A phone that was already idle on Home must not automatically take
      // a desktop driver's seat during a short interruption, or vice versa.
      opening = available && !!event.opening
      paint()
      if (left() > 0 && !was && !net.room)
        host.notice(
          'Ranked paused for ' + clock(left()) + ' after an early exit. Quick Play stays open.',
          6500,
        )
      if (available) queueMicrotask(tryReturn)
    }
    if (event.type === 'room' || event.type === 'link') banner()
  })
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      paint()
      tryReturn()
    }
  })

  // The existing Leave action still handles friends' rooms, spectators,
  // countdowns, finished drivers, replays, Quick Play and practice.
  acts.leave = (_, __, race) => {
    if (
      !race?.plan?.ranked ||
      !race.net ||
      race.results ||
      race.watch ||
      race.countdown > 0 ||
      race.race.cars[race.me]?.finished
    )
      return false
    if (ui.querySelector('.rank-leave')) return
    const dialog = document.createElement('dialog')
    dialog.className = 'match-options rank-leave'
    dialog.setAttribute('aria-labelledby', 'rank-leave-title')
    dialog.innerHTML =
      '<header><h2 id="rank-leave-title">Leave ranked?</h2></header>' +
      '<section class="scroll"><h3>3 minutes out of Ranked</h3><p>Leaving now counts as a retirement behind all finishers. Elo may drop. Quick Play and rooms stay open.</p>' +
      '<p>If you lose your connection, you can return until the race ends.</p></section>' +
      '<footer><button data-exit>Leave ranked</button><button class="mp-go" data-stay autofocus>Stay</button></footer>'
    const close = () => {
      dialog.close()
      dialog.remove()
    }
    dialog.oncancel = e => {
      e.preventDefault()
      close()
    }
    dialog.onclick = e => {
      e.stopPropagation()
      if (e.target.closest('[data-stay]')) close()
      else if (e.target.closest('[data-exit]')) {
        close()
        if (host.race() === race && !race.results) host.leaveNet()
      }
    }
    ui.append(dialog)
    dialog.showModal()
  }
}
