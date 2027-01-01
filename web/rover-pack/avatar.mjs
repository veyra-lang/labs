// One identity next to the driver's name on every surface. The network carries
// short tags. Downloading a photo is independent of simulation and input packets.
import { NAMES } from './paint/names.mjs'
import { stickerImage } from './paint/stick.mjs'
import { stillWebp } from './paint/art.mjs'
import { ACHIEVEMENTS } from './achievements.mjs'
import { decal, drawn } from './decals.mjs'

const badges = ACHIEVEMENTS.filter(a => drawn(a.id))
export const portraits = [...NAMES, ...badges.map(b => b.name)]
const stickers = new Map(),
  cache = new Map()
const tags = /^[A-Z2-9]{5}$/
let packRef
function fallback(p) {
  const list = [42, 43, 45, 46, 47, 49, 52, 54, 57, 58, 62, 69, 72, 85, 87, 91, 92, 96, 97, 99]
  let h = 0
  for (const ch of p.name || p.tag || '') h = (31 * h + ch.charCodeAt(0)) >>> 0
  return list[h % list.length]
}
function image(id) {
  if (typeof id === 'string') {
    if (!/^data:image\/webp;base64,[a-zA-Z0-9+/=]+$/.test(id)) return ''
    return `<img alt="" class="custom-avatar" src="${id}">`
  }
  if (id >= NAMES.length && badges[id - NAMES.length])
    return decal(badges[id - NAMES.length], { circuits: packRef?.facts?.circuits ?? 51 })
  if (!NAMES[id] || typeof document === 'undefined') return ''
  if (!stickers.has(id)) stickers.set(id, stickerImage(NAMES[id], 100).toDataURL())
  return `<img alt="" src="${stickers.get(id)}">`
}
export const avatar = (p = {}) => {
  const tag = tags.test(p.tag) ? p.tag : ''
  const mine = p.mine || (tag && tag === packRef?.net?.me?.tag)
  const preset = fallback(p)
  const id = (mine ? packRef?.profile?.avatar : null) ?? p.avatar ?? cache.get(tag)?.value ?? preset
  const color = (Number.isInteger(id) ? id : 0) % 8
  return `<i aria-hidden="true" class="avatar av-${color}" ${tag ? `data-pilot="${tag}" data-preset="${preset}"` : ''}>${image(id)}</i>`
}

export function avatars(host, pack) {
  packRef = pack
  const { ui } = host
  const reach = new Set()
  let scheduled = false
  function put(tag, value) {
    if (!tags.test(tag)) return
    // A missing public picture is a valid answer. Keep the same name-based
    // preset as the local driver button. Don't cache a tag-based substitute.
    if (tag === pack.net?.me?.tag) value = pack.net.me.avatar ?? pack.profile.avatar ?? value
    if (cache.size >= 240) cache.delete(cache.keys().next().value)
    cache.set(tag, { value, at: Date.now() })
    for (const node of ui.querySelectorAll(`.avatar[data-pilot="${tag}"]`)) {
      const id = value ?? Number(node.dataset.preset)
      node.className = 'avatar av-' + (Number.isInteger(id) ? id % 8 : 0)
      node.innerHTML = image(id)
    }
  }
  async function flush() {
    if (!pack.net?.state.features.avatars) {
      scheduled = false
      return
    }
    const batch = [...reach].slice(0, 5)
    for (const tag of batch) reach.delete(tag)
    try {
      const result = await pack.net.avatars(batch)
      for (const [tag, value] of result) put(tag, value)
    } catch {
      /* Use the local icon until we are connected again. */
    }
    scheduled = false
    if (reach.size) request()
  }
  function request() {
    if (!scheduled && reach.size) {
      scheduled = true
      setTimeout(flush, 140)
    }
  }
  const watch = node => {
    const tag = node.dataset.pilot
    if (!tags.test(tag) || Date.now() - (cache.get(tag)?.at ?? 0) < 60000) return
    reach.add(tag)
    request()
  }
  pack.watchPortrait = watch
  const added = node => {
    // The lineup already observes visible rows. Avoid fetching every friend
    // and every circuit holder before the driver scrolls to them.
    if (pack.roster && node.closest('.grid-driver') && pack.net.state.features.roster) return
    watch(node)
  }
  const observer = new MutationObserver(mutations => {
    for (const change of mutations)
      for (const node of change.addedNodes) {
        if (node.nodeType !== 1) continue
        if (node.matches('.avatar[data-pilot]')) added(node)
        else for (const item of node.querySelectorAll('.avatar[data-pilot]')) added(item)
      }
  })
  observer.observe(ui, { subtree: true, childList: true })
  pack.net?.on(event => {
    if (event.type === 'me' && pack.net.me) {
      const me = pack.net.me
      if (me.avatar !== undefined && me.avatar !== null && pack.profile.avatar !== me.avatar) {
        pack.profile.avatar = me.avatar
        pack.save()
        const own = ui.querySelector('.me .avatar')
        if (own) own.outerHTML = avatar({ tag: me.tag, mine: true })
      }
      put(me.tag, me.avatar)
    }
    if (event.type === 'avatar') put(event.tag, event.value)
    if (event.type === 'link' && pack.net.state.link === 'on') request()
  })
  pack.acts.avatar = () => chooseAvatar(host, pack, put)
}

function chooseAvatar(host, pack, put) {
  const { ui, icon } = host
  if (ui.querySelector('dialog[open]')) return
  const dlg = document.createElement('dialog')
  dlg.className = 'avatar-sheet'
  dlg.setAttribute('aria-label', 'Driver avatar')
  dlg.innerHTML = `<header><h2>Driver avatar</h2><button type="button" class="tab" data-cancel>Cancel</button></header>
 <div class="av-head"><div class="av-current"></div><div><b>Choose your look</b>
 <p>Visible to all drivers.</p>
 <label class="tab clickable">${icon('save')} Your photo<input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/avif" aria-label="Upload avatar"></label></div></div>
 <div class="av-crop" hidden><canvas width="256" height="256" aria-label="Move to frame your photo"></canvas>
 <div><p>Drag to frame</p><input type="range" min="1" max="3" value="1" step=".02" aria-label="Zoom photo"><button type="button" class="tab" data-options>Use an icon</button></div></div>
 <div class="av-choices" role="group" aria-label="Avatar collections"><button type="button" data-page="0">Crew</button><button type="button" data-page="1">Racing</button><button type="button" data-page="2">Decals</button></div>
 <div class="av-shelf scroll"></div>
 <p class="av-message" role="status"></p>
 <button type="button" class="action" data-save>Save avatar ${icon('check')}</button>`
  ui.append(dlg)
  const $ = s => dlg.querySelector(s)
  const note = $('.av-message'),
    canvas = $('canvas'),
    scale = $('[type=range]')
  const save = $('[data-save]')
  let id = pack.profile.avatar ?? fallback(pack.net.me ?? host.profile()),
    file = null,
    drag
  let offset = { x: 0, y: 0 }
  const choices = NAMES.map((_, k) => k)
  const groups = [
    choices.filter(i => i >= 42),
    choices.filter(i => i < 42),
    badges.map((_, i) => i + NAMES.length),
  ]
  const preview = () => {
    $('.av-current').innerHTML = avatar({ avatar: id })
  }
  function show(k) {
    file = null
    $('.av-crop').hidden = true
    $('.av-choices').hidden = $('.av-shelf').hidden = false
    for (const n of dlg.querySelectorAll('[data-page]'))
      n.setAttribute('aria-pressed', +n.dataset.page === k)
    $('.av-shelf').innerHTML = groups[k]
      .map(
        n =>
          `<button type="button" data-icon="${n}" aria-pressed="${n === id}" aria-label="${portraits[n]}">${avatar({ avatar: n })}</button>`,
      )
      .join('')
    $('.av-shelf').scrollTop = 0
    preview()
  }
  function render() {
    if (!file) return
    const ratio = (256 / Math.min(file.width, file.height)) * Number(scale.value)
    const w = file.width * ratio,
      h = file.height * ratio
    const clamp = (n, b) => Math.min((b - 256) / 2, Math.max((256 - b) / 2, n))
    offset = { x: clamp(offset.x, w), y: clamp(offset.y, h) }
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#1b2126'
    ctx.fillRect(0, 0, 256, 256)
    ctx.drawImage(file, 128 - w / 2 + offset.x, 128 - h / 2 + offset.y, w, h)
    const thumb = document.createElement('img')
    thumb.src = canvas.toDataURL('image/jpeg', 0.85)
    thumb.alt = ''
    $('.av-current').replaceChildren(thumb)
  }
  const crop = () => {
    for (const size of [128, 96, 72, 56, 40]) {
      const c = document.createElement('canvas')
      c.width = c.height = size
      c.getContext('2d').drawImage(canvas, 0, 0, size, size)
      const image = c.toDataURL('image/webp', 0.83)
      const data = image.startsWith('data:image/webp') ? image : host.paint3d.lossless(c)
      const got = stillWebp(data, 8000)
      if (got) return got.src
    }
    return null
  }
  scale.oninput = render
  canvas.onpointerdown = e => {
    canvas.setPointerCapture(e.pointerId)
    drag = { x: e.clientX, y: e.clientY }
  }
  canvas.onpointermove = e => {
    if (!drag || !canvas.hasPointerCapture(e.pointerId)) return
    const k = 256 / canvas.clientWidth
    offset.x += (e.clientX - drag.x) * k
    offset.y += (e.clientY - drag.y) * k
    drag = { x: e.clientX, y: e.clientY }
    render()
  }
  canvas.onlostpointercapture = () => {
    drag = null
  }
  $('[type=file]').onchange = async e => {
    const src = e.target.files[0]
    if (!src) return
    e.target.value = ''
    if (src.size > 12 * 1024 * 1024 || !/^image\/(jpeg|png|webp|heic|avif)$/.test(src.type))
      return void (note.textContent = 'Choose a photo up to 12 MB.')
    const url = URL.createObjectURL(src)
    try {
      const img = new Image()
      img.src = url
      await img.decode()
      if (!dlg.open) return
      file = img
      offset = { x: 0, y: 0 }
      scale.value = 1
      $('.av-choices').hidden = $('.av-shelf').hidden = true
      $('.av-crop').hidden = false
      render()
      note.textContent = ''
    } catch {
      note.textContent = 'Could not read that image. Try a JPEG or PNG.'
    } finally {
      URL.revokeObjectURL(url)
    }
  }
  dlg.onkeydown = e => e.stopPropagation()
  dlg.onclick = async e => {
    e.stopPropagation()
    const b = e.target.closest('button')
    if (!b) return
    if (b.hasAttribute('data-cancel')) return dlg.close()
    if (b.hasAttribute('data-page')) return show(+b.dataset.page)
    if (b.hasAttribute('data-options')) return show(0)
    if (b.hasAttribute('data-icon')) {
      id = +b.dataset.icon
      preview()
      for (const key of dlg.querySelectorAll('[data-icon]'))
        key.setAttribute('aria-pressed', key === b)
      return
    }
    if (b !== save || save.disabled) return
    const value = file ? crop() : id
    if (value === null) return void (note.textContent = 'Try another picture.')
    save.disabled = true
    try {
      if (!pack.net.state.features.avatars) throw Error('Connect to save your public avatar.')
      const got = await pack.net.setAvatar(value)
      if (!got?.ok) throw Error('Try again later.')
      pack.profile.avatar = value
      pack.save()
      put(got.tag, value)
      dlg.close()
      if (pack.menus?.mine) pack.menus.mine.avatar = value
      const badge = host.ui.querySelector('.personal .driver-badge .avatar')
      if (badge) badge.outerHTML = avatar({ tag: got.tag, mine: true })
    } catch (error) {
      note.textContent = error.message || 'Could not save the avatar.'
    } finally {
      save.disabled = false
    }
  }
  dlg.onclose = () => {
    file = null
    dlg.remove()
  }
  show(
    Math.max(
      0,
      groups.findIndex(g => g.includes(id)),
    ),
  )
  dlg.showModal()
}
