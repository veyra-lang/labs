// A view of the pit can also be a temporary portrait, rendered on the shared
// canvas. Only a page that owns the garage photograph may change these layers.
import { GROUPS, LINES } from './upgrades.mjs'
import { GLIDE } from './pit.mjs'

const bay = group => (group === 'tires' ? 'wheels' : group)
const ORDER = [...GROUPS.map(g => bay(g.id)), 'paint']

export function station(screen, view) {
  switch (screen) {
    case 'upgrades': {
      const part = LINES.find(l => l.id === view)
      const place = bay(part?.group ?? view)
      return ORDER.includes(place) ? place : null
    }
    case 'repair':
    case 'service':
      return 'body'
    case 'paint':
    case 'skins':
    case 'style':
    case 'rover':
      return 'paint'
    case 'parts':
      return 'wheels'
    case 'tune':
      return 'engine'
    default:
      return null
  }
}

export const backdrop = (room, tall) =>
  'assets/pit/bay-' + room + (tall ? '-tall.jpg' : '-wide.jpg')

/** Keep the default garage photograph underneath, including on a load error.
 * At most one transition is running. A new selection during it can replace
 * the queued destination, but cannot leave a half-transparent screen behind. */
export function workshop(host, pack) {
  const doc = host.ui.ownerDocument
  const win = doc.defaultView
  const floor = doc.getElementById('backplate')

  const less = win.matchMedia('(prefers-reduced-motion: reduce)')
  const cache = new Map()
  const small = () => !!pack.touch?.handheld
  let screen,
    owns = false,
    tall = false
  let previous = 'turbo'
  let current = null,
    wanted = null,
    transition = null
  let warm = 0,
    started = 0

  function drop(card) {
    cache.delete(card.path)
    card.photo.remove()
    card.photo.onload = card.photo.onerror = null
    card.photo.removeAttribute('src')
  }
  function trim() {
    const limit = small() ? 2 : 3
    for (const card of cache.values()) {
      if (card === current || card === wanted || card === transition?.to) continue
      const warmRoom =
        screen === 'garage' && (card.room === previous || (!small() && card.room === 'paint'))
      if (card.tall !== tall || (card.loading && !warmRoom) || cache.size > limit) drop(card)
    }
  }

  function load(room, preload = false) {
    const path = backdrop(room, tall)
    const kept = cache.get(path)
    if (kept) {
      cache.delete(path)
      cache.set(path, kept)
      if (!preload) kept.photo.fetchPriority = 'high'
      return kept
    }
    const photo = new win.Image()
    const card = { path, room, tall, photo, loading: true }
    cache.set(path, card)
    photo.className = 'workshop-bay'
    photo.alt = ''
    photo.draggable = false
    photo.decoding = 'async'
    photo.fetchPriority = preload ? 'low' : 'high'
    photo.dataset.bay = room
    const done = ok => {
      if (cache.get(path) !== card) return
      photo.onload = photo.onerror = null
      card.loading = false
      if (!ok) {
        drop(card)
        if (wanted === card) wanted = null
      }
      show()
    }
    photo.onerror = () => done(false)
    photo.onload = async () => {
      try {
        await photo.decode?.()
        done(photo.naturalWidth > 0)
      } catch {
        done(false)
      }
    }
    photo.src = host.asset(path)
    return card
  }

  function show() {
    if (transition || wanted?.loading || wanted === current) return
    const from = current,
      to = wanted
    if (to) floor.append(to.photo)
    const image = (to ?? from).photo
    const forward = ORDER.indexOf(to?.room) >= ORDER.indexOf(from?.room) ? 1 : -1
    const shift = from?.room === to?.room ? 0 : forward * 0.82
    const finish = () => {
      if (transition?.back) to?.photo.remove()
      else {
        from?.photo.remove()
        current = to
      }
      transition = null
      trim()
      show()
    }
    if (
      screen === 'rover' ||
      host.settings().reduced ||
      less.matches ||
      !image.animate ||
      doc.hidden
    ) {
      finish()
      return
    }
    // The photo glides over the first part of the camera's cubic ease-out.
    // A late decode gets a shorter dissolve. Translation never exposes an edge.
    const travel = GLIDE * 1000
    const duration = Math.min(
      travel * 0.62,
      Math.max(175, travel - (win.performance.now() - started)),
    )
    const keys = [
      { opacity: 0, transform: 'translate3d(' + shift + '%,0,0) scale(1.02)' },
      { opacity: 1, transform: 'none' },
    ]
    const anim = image.animate(to ? keys : keys.reverse(), {
      duration,
      easing: 'cubic-bezier(.2,.72,.25,1)',
    })
    transition = { to, anim, back: false }
    const settle = () => {
      if (transition?.anim === anim) finish()
    }
    anim.finished.then(settle, settle)
  }

  function choose(room) {
    const next = room ? load(room) : null
    if (wanted === next) return
    wanted = next
    started = win.performance.now()
    if (transition) {
      // A fast tap back reverses the in-flight reveal in place. For a third
      // room catch up first, keeping at most two pictures in the page.
      transition.back = next === current
      const rate = transition.back ? -1.7 : transition.to === next ? 1 : 3
      const { anim } = transition
      if (anim.updatePlaybackRate) anim.updatePlaybackRate(rate)
      else anim.playbackRate = rate
    }
    trim()
    show()
  }
  function leave() {
    transition?.anim.cancel()
    transition = current = wanted = null
    for (const card of cache.values()) drop(card)
  }
  function prepare() {
    const network = win.navigator.connection
    if (network?.saveData || /2g/.test(network?.effectiveType) || doc.hidden) return
    // Only when actually in the garage, and only this orientation. A phone
    // keeps the last upgrade room ready, a desktop can also afford paint.
    warm = win.setTimeout(() => {
      if (screen !== 'garage' || doc.hidden) return
      load(previous, true)
      if (!small()) load('paint', true)
      trim()
    }, 160)
  }

  return {
    open(page, view, portrait) {
      win.clearTimeout(warm)
      screen = page
      pack.sound?.display?.page(page)
      pack.menus?.dayScreen?.()
      owns = view !== undefined || page === 'paint'
      tall = portrait
      pack.pit?.room?.(page, owns)
      if (floor?.style) {
        floor.style.position = owns ? 'fixed' : ''
        floor.style.transform = ''
        floor.style.filter = ''
      }
      const room = station(page, view)
      if (!owns || (!room && page !== 'garage')) {
        leave()
        return
      }
      if (page === 'upgrades') previous = room
      choose(room)
      if (page === 'garage') prepare()
    },
    frame(page, view, pose, yaw, position, amount) {
      if (!owns || page !== screen || !floor?.style) return
      const orbit = Math.sin(pose.angle + yaw - 0.662)
      const shift = orbit * 2.5 + Math.sin(position * 0.63) * 2.25
      const rise = (pose.high - 0.55) * 1.65
      const scale = 1.04 + 0.042 * amount + 0.06 * Math.max(0, 3.15 - pose.far)
      floor.style.transform =
        'translate3d(' +
        shift.toFixed(3) +
        '%,' +
        rise.toFixed(3) +
        '%,0) scale(' +
        scale.toFixed(4) +
        ')'
      const blur =
        view === 'flag'
          ? 3.2
          : page === 'rover'
            ? 1.5
            : page === 'upgrades' || page === 'style'
              ? 1.12
              : 0
      floor.style.filter = blur ? 'blur(' + blur + 'px) brightness(.87)' : ''
    },
    focus(group) {
      if (screen !== 'upgrades' || !owns) return
      const room = station(screen, group)
      if (!room) return
      previous = room
      choose(room)
    },
    rotate(portrait) {
      if (!owns) return false
      win.clearTimeout(warm)
      tall = portrait
      if (screen === 'garage') prepare()
      else choose(station(screen, previous))
      trim()
      return true
    },
  }
}
