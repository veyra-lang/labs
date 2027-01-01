// The card has its own public channel. Never copy an asset record, file
// name or shared-room photo to it. A custom picture requires a separate
// action which bakes only the paint on the active rover.
import { visibleKit, standardStickers, checkedWrap, WRAP_SIZES } from './public-rover.mjs'
import { bake } from './paint/sheet.mjs'
import { shellOf } from './paint/shell.mjs'
import { NUMBERS } from './plates.mjs'
import { picsOf } from './paint/art.mjs'

export function raster(host, kit, art) {
  const keys = picsOf(art?.design)
  if (!keys.length || keys.some(k => !art.pics?.[k]))
    throw Error('Load your current pictures in the garage first.')
  const canvas = document.createElement('canvas')
  try {
    for (const width of WRAP_SIZES) {
      bake(canvas, width, {
        skin: kit.skin,
        text: NUMBERS[kit.skin],
        shell: shellOf(kit.kind),
        jets: Math.min(2, kit.build.turbine),
        design: art.design,
        pics: art.pics,
      })
      for (const q of [0.86, 0.65]) {
        const url = canvas.toDataURL('image/webp', q)
        const encoded = url.startsWith('data:image/webp') ? url : host.paint3d.lossless(canvas)
        const picture = checkedWrap(encoded)
        if (picture) return picture
        if (encoded !== url) break
      }
    }
  } finally {
    canvas.width = canvas.height = 0
  }
  throw Error('This wrap is too detailed for a public preview.')
}

async function slotOf(tag, vehicle, choice) {
  if (!globalThis.crypto?.subtle) return ''
  const data = new TextEncoder().encode(JSON.stringify(['public-paint', tag, vehicle, choice]))
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
  return Array.from(bytes.subarray(0, 16), n => n.toString(16).padStart(2, '0')).join('')
}

export function showcase(host, pack) {
  const { net } = pack
  const me = host.profile()
  let timer,
    revision = 0,
    previous = '',
    session = 0
  const current = () =>
    net.state.features.showcase &&
    net.me?.tag &&
    !pack.garage.first &&
    !pack.garage.switching &&
    !pack.garage.store?.stale
  const worn = () => host.paint3d?.worn?.()
  function changed() {
    revision++
    clearTimeout(timer)
    timer = setTimeout(() => send('update').catch(() => {}), 420)
  }
  function authorized(tag) {
    return !!tag && tag === net.me?.tag && !!net.state.features.showcase && net.state.link === 'on'
  }
  async function send(action, tag = net.me?.tag) {
    const epoch = session
    if (!authorized(tag)) throw Error('Reconnect to your driver profile.')
    if (action === 'clear') return net.showcase({ action, tag })
    if (!current() || host.race() || net.room || pack.sync?.pending)
      throw Error('Return to a synced garage first.')
    const id = pack.garage.current
    const choice = me.selected || ''
    const generation = revision
    const kit = visibleKit({ ...me.kit, level: pack.level() })
    const slot = await slotOf(tag, id, choice)
    let art = worn()
    if (choice && art?.id !== choice) art = await pack.paint3d?.load(choice)
    if (!choice) art = null
    if (
      (choice && !art) ||
      !authorized(tag) ||
      generation !== revision ||
      epoch !== session ||
      id !== pack.garage.current ||
      choice !== (me.selected || '')
    )
      throw Error('The active paint changed. Try again.')
    const body = {
      tag,
      kit,
      slot,
      rev: pack.sync?.revision ?? 0,
      stickers: standardStickers(art?.design),
    }
    const key = JSON.stringify(body)
    if (action === 'update' && key === previous) return
    if (action === 'publish') Object.assign(body, { consent: true, image: raster(host, kit, art) })
    const result = await net.showcase({ action, ...body })
    if (!authorized(tag) || epoch !== session) throw Error('The active account changed.')
    if (result?.ok) previous = key
    return result
  }
  pack.showcase = {
    changed,
    send,
    authorized,
    custom: () => !!me.selected && !!picsOf(worn()?.design).length,
  }
  net.on(e => {
    if (e.type === 'me' || e.type === 'link') {
      previous = ''
      session++
      changed()
    } else if (e.type === 'room' && !net.room) changed()
  })
  queueMicrotask(() => {
    pack.sync?.on(changed)
    changed()
  })
  addEventListener('pageshow', changed)
}
