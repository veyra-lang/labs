// Leaderboards show the currently shared rover beside a driver. A lap's
// historical model is a separate fact and never supplies a missing portrait.
import { avatar } from './avatar.mjs'
import { flag } from './country.mjs'
import { esc } from './hud.mjs'
import { KINDS } from './kinds.mjs'
import { checkedWrap, standardCode, visibleKit } from './public-rover.mjs'
import { photoBooth } from './rover-rack.mjs'

const names = new Map(KINDS.map(k => [k.id, k.name]))
const valid = tag => typeof tag === 'string' && /^[A-Z2-9]{5}$/.test(tag)
const BATCH = 8,
  MAX_PHOTOS = 48
export function driverRow(row, detail = '', lap = '', timed = !!lap) {
  const tag = valid(row.tag) ? row.tag : ''
  return `<span class="grid-driver" data-grid-driver="${tag}" ${timed ? 'data-set-with' : ''}>
    <span class="grid-model"><img alt="" hidden>${avatar(row)}</span>
    <span class="grid-name"><strong>${flag(row.country)}${esc(row.name)}</strong>
      <span class="grid-tune">—</span>
      ${detail ? '<small>' + esc(detail) + '</small>' : ''}
      ${lap ? '<small class="grid-lap">Set with ' + esc(lap) + '</small>' : ''}
    </span></span>`
}

export function sharedRover(row) {
  if (!valid(row?.tag)) return null
  const kit = visibleKit(row.loadout)
  const name = names.get(kit.kind)
  if (!name) return null
  const active = row.showcase === true
  const stickers = standardCode(row.stickers)
  const stamp =
    active && typeof row.wrap === 'string' && /^[A-Z2-9]{20}$/.test(row.wrap) ? row.wrap : ''
  const key = JSON.stringify([kit, stickers])
  return { name, kit, active, stickers, stamp, key }
}

// An image decoded here always came from publicWrap. Do not look in a
// garage, the room paint cache or the local picture tray, even for oneself.
async function flatten(source) {
  const url = checkedWrap(source)
  if (!url) return null
  const image = new Image()
  image.src = url
  await image.decode()
  return image
}

function show(node, look, source) {
  const image = node.querySelector('.grid-model img')
  const label = node.querySelector('.grid-tune')
  const text = !look
    ? 'No rover shared'
    : (look.active ? (node.hasAttribute('data-set-with') ? 'Now · ' : '') : 'Last online · ') +
      look.name
  if (label.textContent !== text) label.textContent = text
  label.title = look ? (look.active ? 'Active rover · ' : 'Last online · ') + look.name : text
  const time = node.closest('.grid-time')
  if (time)
    time.setAttribute(
      'aria-description',
      [label.title, node.querySelector('.grid-lap')?.textContent].filter(Boolean).join('. '),
    )
  node.dataset.source = !look ? 'missing' : look.active ? 'active' : 'last'
  if (source) {
    if (image.getAttribute('src') !== source) image.src = source
    image.hidden = false
  } else {
    image.hidden = true
    image.removeAttribute('src')
  }
  node.toggleAttribute('data-rendered', !!source)
}

export function roster(host, pack) {
  const { net } = pack
  const publicShots = new Map()
  let current = null,
    busy = false
  const enabled = () => net.state.link === 'on' && net.state.features.roster
  const live = view => current === view && view.root.isConnected && !document.hidden
  const cardOpen = () => host.ui.querySelector('.card-box, dialog[open]')
  const clean = view => {
    view.booth?.close()
    view.booth = null
  }
  function stop() {
    const view = current
    if (!view) return
    current = null
    view.observer?.disconnect()
    view.leave.disconnect()
    clearInterval(view.poll)
    clearTimeout(view.batch)
    clearTimeout(view.timer)
    clearTimeout(view.release)
    view.private.clear()
    // Forget custom images immediately on disconnect, account change or exit.
    for (const row of view.root.querySelectorAll('[data-grid-driver]'))
      if (row.isConnected) show(row, null)
    if (!view.drawing) clean(view)
  }
  function present(view, tag) {
    const look = view.looks.get(tag)
    const source = look && (view.private.get(look.stamp) || publicShots.get(look.key))
    for (const node of view.nodes.get(tag) ?? [])
      if (node.isConnected)
        show(node, look, !view.observer || view.onScreen.has(node) ? source : null)
  }
  // Public previews always have priority. A distant friend's large wrap
  // must not delay every other driver's basic picture by a round trip.
  function queue(view, tag) {
    const look = view.looks.get(tag)
    if (!look?.kit.build || !view.visible.has(tag)) return
    if (!publicShots.has(look.key)) view.work.add(tag)
    if (look.stamp && !view.private.has(look.stamp)) view.wrapped.add(tag)
  }
  function revoke(view, stamp) {
    view.private.delete(stamp)
    for (const [tag, look] of view.looks) {
      if (!look || look.stamp !== stamp) continue
      look.stamp = ''
      present(view, tag)
      view.wrapped.delete(tag)
      queue(view, tag)
    }
    draw(view)
  }
  function draw(view) {
    if (!live(view) || view.timer || busy || (!view.work.size && !view.wrapped.size)) return
    view.timer = setTimeout(
      () => {
        view.timer = 0
        if (!live(view) || busy) return
        if (cardOpen()) return draw(view)
        requestAnimationFrame(() => void paint(view))
      },
      cardOpen() ? 300 : pack.touch?.handheld ? 42 : 18,
    )
  }
  async function paint(view) {
    if (!live(view) || busy) return
    if (cardOpen()) return draw(view)
    const base = !!view.work.size
    const pending = base ? view.work : view.wrapped
    const tag = pending.values().next().value
    if (!tag) return
    pending.delete(tag)
    const look = view.looks.get(tag)
    const valid = () => live(view) && view.visible.has(tag) && view.looks.get(tag) === look
    if (!look?.kit.build || !valid()) return draw(view)
    const { stamp, key, kit, stickers } = look
    if (base ? publicShots.has(key) : !stamp || view.private.has(stamp)) {
      present(view, tag)
      return draw(view)
    }
    busy = true
    view.drawing = true
    clearTimeout(view.release)
    try {
      const decal = stickers ? await pack.paint3d.receive({ code: stickers, pics: [] }) : null
      if (!valid()) return
      const emit = async art => {
        view.booth ??= photoBooth(
          host,
          pack.touch?.handheld ? 0 : 1,
          pack.touch?.handheld ? 192 : 320,
        )
        return view.booth?.capture(kit, art)
      }
      // Keep a public fallback ready even if an image is revoked mid-decode.
      if (base) {
        const url = await emit(decal)
        if (!valid()) return
        if (url) {
          if (publicShots.size >= MAX_PHOTOS) publicShots.delete(publicShots.keys().next().value)
          publicShots.set(key, url)
          present(view, tag)
        }
      }
      if (base || !stamp || look.stamp !== stamp || view.private.has(stamp) || !valid()) return
      const { image } = await net.publicWrap(tag, stamp)
      if (!valid() || look.stamp !== stamp) return
      const atlas = await flatten(image)
      if (!atlas || !valid() || look.stamp !== stamp) return
      const url = await emit({ ...decal, atlas })
      if (!url || !valid() || look.stamp !== stamp) return
      view.private.set(stamp, url)
      present(view, tag)
    } catch {
      // Keep the avatar and exact model name when graphics or a wrap are unavailable.
    } finally {
      busy = view.drawing = false
      if (live(view)) view.release = setTimeout(() => clean(view), 1500)
      else clean(view)
      if (current) draw(current)
    }
  }
  function schedule(view) {
    if (!live(view) || !view.tags.size || view.batch || view.reading) return
    view.batch = setTimeout(() => void read(view), 24)
  }
  async function read(view) {
    view.batch = 0
    if (!live(view) || !enabled()) return
    if (cardOpen()) {
      view.batch = setTimeout(() => void read(view), 500)
      return
    }
    const tags = [...view.tags].filter(tag => view.visible.has(tag)).slice(0, BATCH)
    if (!tags.length) return
    for (const tag of tags) view.tags.delete(tag)
    view.reading = true
    try {
      const rows = await net.roster(tags)
      if (!live(view) || !Array.isArray(rows)) return
      const found = new Map(rows.map(r => [r.tag, sharedRover(r)]))
      for (const tag of tags) {
        const look = found.get(tag)
        const old = view.looks.get(tag)
        if (old?.stamp && old.stamp !== look?.stamp) view.private.delete(old.stamp)
        view.looks.set(tag, look)
        present(view, tag)
        queue(view, tag)
      }
    } catch {
      // A busy or older server can still supply a perfectly usable times table.
    } finally {
      view.reading = false
      schedule(view)
      draw(view)
    }
  }
  function refresh(view) {
    if (!live(view) || !enabled() || cardOpen()) return
    for (const tag of view.visible) view.tags.add(tag)
    schedule(view)
    draw(view)
  }
  function mount(root) {
    // Friends refresh in place every few seconds. Keep their images through
    // the DOM replacement, then revalidate visible entries in the new batch.
    let previous =
      root?.matches('.rk-network') &&
      current?.root.matches('.rk-network') &&
      current.viewer === net.me?.tag &&
      enabled()
        ? current
        : null
    const retained = previous && new Map(previous.private)
    stop()
    if (!root || !enabled()) return
    const nodes = new Map()
    for (const node of root.querySelectorAll('[data-grid-driver]')) {
      const tag = node.dataset.gridDriver
      if (!valid(tag)) continue
      if (!nodes.has(tag)) nodes.set(tag, [])
      nodes.get(tag).push(node)
    }
    if (!nodes.size) return
    const view = (current = {
      root,
      nodes,
      viewer: net.me?.tag,
      looks: new Map(),
      private: new Map(),
      onScreen: new Set(),
      visible: new Set(),
      tags: new Set(),
      work: new Set(),
      wrapped: new Set(),
      leave: new MutationObserver(() => {
        if (current === view && !root.isConnected) stop()
      }),
    })
    const recheck = new Set()
    if (previous)
      for (const tag of nodes.keys()) {
        const look = previous.looks.get(tag)
        if (!look) continue
        view.looks.set(tag, look)
        recheck.add(tag)
        if (look.stamp && retained.has(look.stamp))
          view.private.set(look.stamp, retained.get(look.stamp))
      }
    previous = null
    retained?.clear()
    view.leave.observe(host.ui, { childList: true })
    if (root.parentElement && root.parentElement !== host.ui)
      view.leave.observe(root.parentElement, { childList: true })
    if (globalThis.IntersectionObserver) {
      const active = view.onScreen
      view.observer = new IntersectionObserver(
        entries => {
          if (current !== view) return
          const tags = new Set()
          for (const { target, isIntersecting } of entries) {
            if (isIntersecting) active.add(target)
            else active.delete(target)
            tags.add(target.dataset.gridDriver)
          }
          for (const tag of tags) {
            // A scroll through 100 friends must not leave a decoded texture
            // attached to every row. Keep the lightweight equipment facts.
            if (view.looks.has(tag)) present(view, tag)
            if (nodes.get(tag).some(node => active.has(node))) {
              view.visible.add(tag)
              pack.watchPortrait?.(nodes.get(tag)[0].querySelector('.avatar'))
              if (view.looks.has(tag)) queue(view, tag)
              if (!view.looks.has(tag) || recheck.delete(tag)) view.tags.add(tag)
            } else {
              view.visible.delete(tag)
              view.tags.delete(tag)
              view.work.delete(tag)
              view.wrapped.delete(tag)
            }
          }
          schedule(view)
          draw(view)
        },
        { rootMargin: '80px 0px' },
      )
      for (const rows of nodes.values()) for (const node of rows) view.observer.observe(node)
    } else {
      for (const [tag, rows] of nodes) {
        view.visible.add(tag)
        pack.watchPortrait?.(rows[0].querySelector('.avatar'))
      }
      refresh(view)
    }
    view.poll = setInterval(() => refresh(view), 15000)
  }
  net.on(event => {
    if (!current) return
    if (event.type === 'wrap-removed') revoke(current, event.stamp)
    if (event.type === 'link' || (event.type === 'me' && net.me?.tag !== current.viewer))
      mount(current.root)
  })
  document.addEventListener('visibilitychange', () => {
    if (current && !document.hidden) refresh(current)
  })
  pack.roster = { mount }
}
