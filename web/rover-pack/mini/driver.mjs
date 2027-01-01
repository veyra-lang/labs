import { roomLink } from '../invite.mjs'
import { BOOK, LEGACY, FLEET, SYNC, CIRCUITS, SOUNDS, COLLECTION, slotName } from '../slots.mjs'
import { miniSlot } from './identity.mjs'
import { steamClient } from './steam.mjs'

// Invoked only after the same confirmed, typed-tag deletion as in the browser.
// Never enumerate other apps' data or remove another platform account.
export function forgetMini(mini) {
  if (!miniSlot) return
  mini.deleted()
  for (const key of [
    BOOK,
    LEGACY,
    FLEET,
    SYNC,
    CIRCUITS,
    SOUNDS,
    'rover-rally-laps',
    'rover-rally-room',
  ])
    try {
      localStorage.removeItem(slotName(key))
    } catch {}
  try {
    indexedDB.deleteDatabase(slotName(COLLECTION))
  } catch {}
}

// A native Back tap follows the same path as keyboard/controller Back,
// preserving unsaved-editor confirmations, pause and the current room.
export function navigateBack(host) {
  const active = document.activeElement
  if (active?.matches?.('input:not([type=range]),textarea,select,[contenteditable=true]')) {
    active.blur()
    return
  }
  const top = [...document.querySelectorAll('dialog[open]')].at(-1)
  if (top) {
    if (top.requestClose) top.requestClose()
    else if (top.dispatchEvent(new Event('cancel', { cancelable: true }))) top.close()
    return
  }
  ;(active ?? host.ui).dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'Escape',
      code: 'Escape',
      bubbles: true,
      cancelable: true,
    }),
  )
}

function online(pack, mini) {
  const { net } = pack
  const ready = () =>
    net.state.link === 'on' &&
    net.state.features.progress &&
    net.me?.tag === mini.tag &&
    net.me?.platform === mini.platform &&
    net.me?.id === mini.id &&
    net.me.mini === true
  if (ready()) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const stop = error => {
      clearTimeout(timer)
      off()
      if (error) reject(error)
      else resolve()
    }
    const timer = setTimeout(() => stop(Error('No connection.')), 12000)
    const off = net.on(() => {
      if (ready()) stop()
      else if (mini.expired) stop(Error())
    })
    Promise.resolve(pack.connect?.()).catch(() => stop(Error()))
  })
}

// A native header can take the entire gap between the driver and the
// first race button on a phone in landscape. In that case keep the title
// inside the actual free header space, even with a long translated name.
function compactTitle(host) {
  if (!globalThis.ResizeObserver) return () => {}
  let current
  function fit() {
    if (host.screen() !== 'home') return
    const mark = host.ui.querySelector('.wordmark')
    const driver = host.ui.querySelector('.top .me')?.getBoundingClientRect()
    const money = host.ui.querySelector('.top .funds')?.getBoundingClientRect()
    const start = host.ui.querySelector('.race-now')?.getBoundingClientRect()
    if (!mark || !driver || !money || !start) return
    const gap = start.top - driver.bottom
    const compact = gap < Math.min(120, innerHeight * 0.24) && innerWidth > innerHeight * 0.9
    const width = Math.min(136, money.left - driver.right - 36)
    mark.classList.toggle('mini-inline', compact)
    mark.hidden = compact && width < 88
    if (compact) {
      mark.style.setProperty('--logo-center', (driver.right + money.left) / 2 + 'px')
      mark.style.setProperty('--logo-width', Math.max(0, width) + 'px')
      mark.style.setProperty('--logo-y', (driver.top + driver.bottom) / 2 + 'px')
    }
  }
  const resize = new ResizeObserver(fit)
  return () => {
    const first = host.screen() === 'home' ? host.ui.querySelector('.race-now') : null
    if (current === first) return
    current = first
    resize.disconnect()
    if (!first) return
    for (const element of host.ui.querySelectorAll('.top,.top .me,.top .funds,.grid-start'))
      resize.observe(element)
    requestAnimationFrame(fit)
  }
}

export function miniDriver(host, pack, mini) {
  const { net, garage, acts, profile } = pack
  const boot = pack.boot
  const home = pack.home
  const report = steamClient(host, pack, mini)
  let opening = false,
    started = false

  // Do not even draw the name/restore screen while the remote garage is
  // loading. Display only the pseudonym that the game server supplied.
  profile.seen.name = true
  if (!profile.seen.pendingName) host.profile().name = mini.name
  pack.home = () => (mini.pending ? host.menu('', 'home', null) : home())
  delete acts['starter-back']
  const act = pack.act
  pack.act = (name, ...args) => {
    if (mini.pending || ['keys', 'starter-back', 'starter-restore'].includes(name)) return true
    return act(name, ...args)
  }
  const back = () => {
    if (!mini.pending) navigateBack(host)
  }
  const title = mini.platform === 'telegram' ? compactTitle(host) : () => {}
  const controls = () => {
    title()
    const modal = !!document.querySelector('dialog[open]')
    const root = garage.first || ['home', 'loading'].includes(host.screen())
    mini.back(!root || modal ? back : null)
    report?.()
  }
  const observer = new MutationObserver(controls)
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-screen'] })
  observer.observe(host.ui, { childList: true })
  document.addEventListener('close', controls, true)
  acts['copy-invite'] = async () => {
    const code = net.room?.code
    if (!code) return
    try {
      await navigator.clipboard.writeText(roomLink(location.href, code))
      host.notice('Link copied')
    } catch {
      acts['room-qr']?.()
    }
  }

  function enter() {
    if (mini.expired) return
    mini.reveal()
    if (garage.first) {
      home()
      controls()
      return
    }
    if (started) return
    started = true
    const route = mini.route
    if (route?.map && mini.platform === 'telegram') {
      const params = new URLSearchParams({ mini: 'telegram', ...route })
      history.replaceState(null, '', location.pathname + '?' + params)
    }
    if (route?.room) {
      pack.lounge('code', route.room)
    } else {
      home()
      boot()
    }
    controls()
  }
  async function resume() {
    if (opening || mini.expired || started) return
    opening = true
    mini.wait()
    try {
      if (garage.store?.stale) return mini.expire()
      if (!pack.sync || !garage.store) throw Object.assign(Error(), { why: 'storage' })
      await online(pack, mini)
      // Reconcile any existing journal before the player can edit or drive.
      // A genuinely new driver may only choose their first rover. The next
      // pass publishes that starter and waits for the server's clean copy.
      await pack.sync.flush(true)
      if (!garage.first && !pack.sync.revision) throw Error()
      if (garage.first && mini.rev) throw Error()
      if (net.me?.tag !== mini.tag || net.state.link !== 'on') throw Error()
      enter()
    } catch (error) {
      if (error?.why === 'who') mini.expire()
      else mini.problem(resume, error?.why)
    } finally {
      opening = false
    }
  }
  pack.boot = () => void resume()
  pack.onFirstRover = () => {
    if (!garage.first) void resume()
  }
  addEventListener('online', () => {
    if (mini.pending) void resume()
  })
}
