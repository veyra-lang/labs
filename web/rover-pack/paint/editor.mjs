// The paint shop: stickers and pictures on a rover that one can turn.
import { LIMITS, mirrored, picsOf, tidy, tidyItem, wrapTurn } from './art.mjs'
import { MOST } from './closet.mjs'
import { base } from './sheet.mjs'
import { shellOf, unfold } from './shell.mjs'
import { covers, drawItem, drawSticker, extent, lay, lift } from './stick.mjs'
import { GROUPS, STICKERS } from './stickers.mjs'
import { maker } from './maker.mjs'
import { view } from './view.mjs'

const SIDES = { left: 'Left', back: 'Back', right: 'Right', front: 'Front', lid: 'Top' }
const COLOURS =
  '#fffdf6 #15161b #edff00 #ffd21f #ff8a1e #e4232b #ff6fa3 #7b46d8 #1d63e6 #2fb7e8 #22a05a #8fd23c #8c4d27 #8b93a3'.split(
    ' ',
  )
/** Whether a colour cannot be seen on the black shelf. */
const dark = c => !!c && [1, 3, 5].every(i => parseInt(c.slice(i, i + 2), 16) < 70)
const BIGGEST = 20 << 20 // bytes of a file
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const pen = d =>
  `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`
// The camera of the garage on its first page: distance, height, aim, angle, x, y, lens.
const REST = [3.15, 0.55, 0.42, 0.662, 0.658, 0.5, 23.8]
export const ICONS = {
  undo: pen('M3 9h11a6 6 0 0 1 0 12H9M9 3 3 9l6 6'),
  redo: pen('M21 9H10a6 6 0 0 0 0 12h5M15 3l6 6-6 6'),
  flip: pen('M12 3v18M8 7 3 17h5ZM16 7l5 10h-5Z'),
  other: pen('M4 8h13M13 4l4 4-4 4M20 16H7M11 12l-4 4 4 4'),
  copy: pen('M9 9h11v11H9ZM15 5V4H4v11h1'),
  up: pen('M12 20V5M6 11l6-6 6 6'),
  down: pen('M12 4v15M6 13l6 6 6-6'),
  bin: pen('M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5'),
  fill: pen('M4 4h16v16H4ZM4 15l5-5 4 4 3-3 4 4M15 8h.1'),
  wrap: pen('M4 8 12 4l8 4v9l-8 4-8-4ZM4 8l8 4 8-4M12 12v9'),
  turn: pen('M20 5v6h-6M20 11a8 8 0 1 0-2 6'),
  cross: pen('M5 5l14 14M19 5 5 19'),
  tick: pen('M4 12.5 9.500 18 20 6'),
  plus: pen('M12 4v16M4 12h16'),
  dots: pen('M5 12h.1M12 12h.1M19 12h.1'),
  back: pen('M21 12H4M11 5l-7 7 7 7'),
}
const button = (act, label, icon, more = '') =>
  `<button type="button" class="ps-key" data-do="${act}" aria-label="${label}" title="${label}" ${more}>${ICONS[icon]}<span>${label}</span></button>`

const PAGE = `<section class="ps" aria-label="Paint and stickers">
<div class="ps-stage" tabindex="0" role="application" aria-label="Your rover. Drag to turn it. Arrow keys move the chosen sticker, plus and minus change its size, Q and E turn it."></div>
<div class="ps-free"></div>
<div class="ps-grips" hidden>
  <button type="button" tabindex="-1" class="ps-grip" data-grip="turn" aria-label="Turn and resize">${ICONS.turn}</button>
  <button type="button" tabindex="-1" class="ps-grip ps-drop" data-do="delete" aria-label="Take it off">${ICONS.cross}</button>
</div>
<header class="ps-top">
  <button type="button" class="ps-back" data-do="back">${ICONS.back}<span>Back</span></button>
  <h1>Paint <i>&amp;</i> stickers</h1>
  <div class="ps-main">
    <button type="button" class="square" data-do="undo" aria-label="Undo" title="Undo">${ICONS.undo}</button>
    <button type="button" class="square" data-do="redo" aria-label="Redo" title="Redo">${ICONS.redo}</button>
    <button type="button" class="action" data-do="save">Save</button>
  </div>
</header>
<nav class="ps-sides" aria-label="Side of the rover">${Object.entries(SIDES)
  .map(([id, name]) => `<button type="button" class="tab" data-do="side:${id}">${name}</button>`)
  .join('')}</nav>
<div class="ps-shelf">
  <div class="ps-tabs" role="tablist">
    <button type="button" class="tab" role="tab" data-do="tab:stickers">Stickers</button>
    <button type="button" class="tab" role="tab" data-do="tab:own">Yours</button>
    <button type="button" class="tab" role="tab" data-do="tab:layers">Layers</button>
    <button type="button" class="tab" role="tab" data-do="tab:designs">Designs</button>
  </div>
  <div class="ps-groups"></div>
  <div class="ps-tray scroll"></div>
</div>
<div class="ps-tools" hidden>
  <div class="ps-ranges">
    <label><span>Size</span><input type="range" min="0" max="100" step="0.5" data-range="size"></label>
    <label><span>Turn</span><input type="range" min="-180" max="180" step="1" data-range="turn"></label>
    <label><span>Solid</span><input type="range" min="10" max="100" step="1" data-range="alpha"></label>
  </div>
  <div class="ps-colours" role="group" aria-label="Colour"></div>
  <div class="ps-keys">
    ${button('flip', 'Flip', 'flip')}
    ${button('mirror', 'Other side', 'other')}
    ${button('copy', 'Copy', 'copy')}
    ${button('up', 'Forward', 'up')}
    ${button('down', 'Backward', 'down')}
    ${button('fill', 'Fill side', 'fill')}
    ${button('wrap', 'Over edges', 'wrap')}
    ${button('delete', 'Remove', 'bin')}
    ${button('done', 'Done', 'tick')}
  </div>
</div>
<div class="ps-ask" hidden role="dialog" aria-label="Unsaved changes"></div>
<p class="ps-say" role="status" aria-live="polite"></p>
<input type="file" class="ps-file" accept="image/png,image/webp,image/jpeg,image/gif,image/avif,image/svg+xml" multiple hidden>
</section>`

export function editor(host, pack, store) {
  const at = host.paint3d
  let running = false

  return async function open({ id, skin, back, gift } = {}) {
    if (running) return
    running = true
    const we = host.profile()
    const from = host.screen()
    let current = id === undefined ? we.selected : id
    let art = null
    let mine = []
    try {
      art = current ? await store.load(current) : null
      mine = await store.all()
    } catch {
      art = null
    }
    if (!art) current = ''
    const stop = new AbortController()
    at.show('paint', PAGE)
    at.hold({ destroy: close })
    const root = host.ui.querySelector('.ps')
    const $ = q => root.querySelector(q)
    if (pack.touch?.handheld && !back && !pack.screens?.[from]) {
      $('.ps-top .ps-back span').textContent = 'Livery'
    }
    const on = (el, type, fn, more) =>
      el.addEventListener(type, fn, { signal: stop.signal, ...more })
    const stage = host.stage()
    const kit = () => (skin === undefined ? we.kit : { ...we.kit, skin })
    const shell = () => shellOf(kit().kind)

    // ---- state ----
    let items = (art?.design.items ?? []).map(i => ({ ...i }))
    let bare = !!art?.design.bare
    const pics = { ...art?.pics }
    let sel = -1
    let tab = 'stickers'
    let past = []
    let future = []
    let paint = true // the sheet is out of date
    // What lies below and above the chosen item. The canvases are kept: they are large.
    const under = document.createElement('canvas')
    const over = document.createElement('canvas')
    let layers = null // { of, top }: for which sheet they are drawn, and whether `over` is used
    let closed = false
    let busy = false
    const state = () => JSON.stringify({ items, bare })
    let saved = state()
    let before = null

    const eye = view(host, stage, shell, () => {
      const r = $('.ps-free').getBoundingClientRect()
      return { x: r.left, y: r.top, w: Math.max(80, r.width), h: Math.max(80, r.height) }
    })
    pack.paint3d.camera = (cam, w, h, turned) => {
      if (closed) return false
      // The garage has its own camera moves. Let them end here, or it draws all the time.
      pack.pit?.shot?.('paint', h > w, w / h, REST)
      pack.pit?.grab?.()
      eye.turned(turned)
      return eye.place(cam, w, h)
    }
    const dress = () => {
      stage.pit(kit(), { design: { items, bare }, pics }, 'paint', null)
      eye.fresh()
      layers = null
      paint = true
    }
    dress()
    eye.look('back')
    eye.goal.turn = 30
    eye.goal.high = 20

    // ---- drawing ----
    function draw() {
      const sheet = pack.paint3d.pit
      if (!sheet) return
      const { canvas, board, look } = sheet
      const ctx = canvas.getContext('2d', { alpha: false })
      if (layers?.of !== canvas) {
        base(under, canvas.width, look)
        const pencil = under.getContext('2d', { alpha: false })
        const last = sel < 0 ? items.length : sel
        for (const item of items.slice(0, last)) drawItem(pencil, board, item, pics)
        const top = sel >= 0 && sel < items.length - 1
        if (top) {
          over.width = canvas.width // clears it as well
          over.height = canvas.height
          const ink = over.getContext('2d')
          for (const item of items.slice(sel + 1)) drawItem(ink, board, item, pics)
        }
        layers = { of: canvas, top }
      }
      ctx.drawImage(under, 0, 0)
      if (sel >= 0) {
        drawItem(ctx, board, items[sel], pics)
        if (layers.top) ctx.drawImage(over, 0, 0)
        drawItem(ctx, board, items[sel], pics, true)
      }
      sheet.map.needsUpdate = true
    }
    let last = performance.now()
    let ticking = 0
    function frame(time) {
      if (closed) return
      ticking = requestAnimationFrame(frame)
      // The first picture can carry a time from before the page was opened.
      const dt = clamp((time - last) / 1000, 0, 0.06)
      last = time
      const turned = eye.step(dt)
      if (paint) {
        draw()
        paint = false
        stage.changeYaw(0, 0)
        grips()
      } else if (turned) grips()
      if (turned) mark()
    }
    ticking = requestAnimationFrame(frame)

    // ---- the two grips beside the chosen item ----
    const hold = $('.ps-grips')
    function grips() {
      const item = items[sel]
      hold.hidden = !item || tab === 'maker'
      if (!item) return
      const place = lay(item, shell())
      const [w, h] = extent(item, shell(), pics)
      const [c, s] = [Math.cos(place.angle), Math.sin(place.angle)]
      const mid = eye.onScreen(item.side, place.u, place.v)
      hold.hidden = !mid || mid.away || !!drag?.moving
      if (hold.hidden) return
      const put = (el, x, y) => {
        const p = eye.onScreen(item.side, place.u, place.v, x * c - y * s, -(x * s + y * c))
        if (!p) return
        let [dx, dy] = [p.x - mid.x, p.y - mid.y]
        const l = Math.hypot(dx, dy) || 1
        const want = clamp(l + 16, 52, 260)
        dx *= want / l
        dy *= want / l
        el.style.transform = `translate(${mid.x + dx}px,${mid.y + dy}px) translate(-50%,-50%)`
      }
      put(hold.children[0], w / 2, h / 2)
      put(hold.children[1], w / 2, -h / 2)
    }

    // ---- history ----
    const remember = () => (before ??= state())
    /** Call after a change: one step of undo. */
    function commit() {
      if (before !== null && before !== state()) {
        past.push(before)
        if (past.length > 80) past.shift()
        future = []
      }
      before = null
      refresh()
    }
    function travel(a, b) {
      if (!a.length) return
      b.push(state())
      const next = JSON.parse(a.pop())
      items = next.items
      bare = next.bare
      sel = -1
      at.cue('click')
      changed()
      stage.model.setDecal({ design: { items, bare }, pics })
      refresh()
    }
    const changed = () => {
      layers = null
      paint = true
    }

    // ---- panels ----
    function say(text) {
      const p = $('.ps-say')
      p.textContent = text
      p.classList.toggle('on', !!text)
      clearTimeout(say.timer)
      if (text) say.timer = setTimeout(() => p.classList.remove('on'), 3200)
    }
    function mark() {
      const side = eye.facing()
      for (const b of root.querySelectorAll('.ps-sides .tab'))
        b.classList.toggle('on', b.dataset.do === 'side:' + side)
    }
    const known = i => (i.id[0] === '#' ? null : STICKERS[i.id])
    const nameOf = i =>
      known(i)?.name ?? (mine.find(p => '#' + p.key === i.id)?.name || 'Your picture')
    function refresh() {
      const item = items[sel]
      root.classList.toggle('chosen', !!item)
      $('.ps-tools').hidden = !item
      $('[data-do=undo]').disabled = !past.length
      $('[data-do=redo]').disabled = !future.length
      if (item) {
        ranges()
        const sticker = known(item)
        const row = $('.ps-colours')
        row.hidden = !sticker?.tint
        if (sticker?.tint) {
          const now = item.tint ?? sticker.tint
          row.innerHTML =
            COLOURS.map(
              c =>
                `<button type="button" data-do="tint:${c}" class="${c === now.toLowerCase() ? 'on' : ''}" style="--c:${c}" aria-label="Colour ${c}"></button>`,
            ).join('') +
            `<label class="ps-any" title="Any colour"><input type="color" value="${now}" aria-label="Any colour"></label>`
        }
        $('[data-do=up]').disabled = sel === items.length - 1
        $('[data-do=down]').disabled = sel === 0
        $('[data-do=wrap]').setAttribute('aria-pressed', String(!item.only))
      }
      for (const b of root.querySelectorAll('.ps-tabs .tab'))
        b.setAttribute('aria-selected', String(b.dataset.do === 'tab:' + tab))
      if (tab === 'layers') shelf()
      mark()
      paint = true
    }
    // Size runs on a curve, so that small stickers are easy to set as well.
    const toSlider = v => (Math.log(v / 0.05) / Math.log(60)) * 100
    const fromSlider = v => 0.05 * 60 ** (v / 100)
    function ranges() {
      const item = items[sel]
      if (!item) return
      const value = { size: toSlider(item.size), turn: item.turn, alpha: (item.alpha ?? 1) * 100 }
      for (const r of root.querySelectorAll('[data-range]')) {
        r.value = value[r.dataset.range]
        r.style.setProperty('--at', ((r.value - r.min) / (r.max - r.min)) * 100 + '%')
      }
    }
    function choose(i) {
      if (sel === i) return
      sel = i
      changed()
      refresh()
    }

    const queue = []
    let filling = 0
    /** Draws the little pictures of the tray, some in every frame. */
    function fill() {
      filling = 0
      for (let n = 0; n < 10 && queue.length; n++) queue.shift()()
      if (queue.length) filling = requestAnimationFrame(fill)
    }
    const picture = (box, item, size = 132) => {
      const c = document.createElement('canvas')
      c.width = c.height = size
      box.prepend(c)
      queue.push(() => {
        const ctx = c.getContext('2d')
        ctx.translate(size / 2, size / 2)
        if (item.flip) ctx.scale(-1, 1)
        if (item.id[0] !== '#') return drawSticker(ctx, item.id, size * 0.94, item.tint)
        const image = pics[item.id.slice(1)] ?? mine.find(p => '#' + p.key === item.id)?.image
        if (!image) return
        const k = (size * 0.94) / Math.max(image.naturalWidth, image.naturalHeight)
        const [w, h] = [image.naturalWidth * k, image.naturalHeight * k]
        ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(image, -w / 2, -h / 2, w, h)
      })
      filling ||= requestAnimationFrame(fill)
    }
    async function shelf() {
      const tray = $('.ps-tray')
      const groups = $('.ps-groups')
      queue.length = 0
      groups.innerHTML = ''
      const old = tray.dataset.tab === tab ? [tray.scrollLeft, tray.scrollTop] : [0, 0]
      tray.dataset.tab = tab
      if (tab === 'stickers') {
        groups.innerHTML = GROUPS.map(
          g => `<button type="button" data-do="group:${g}">${g}</button>`,
        ).join('')
        tray.innerHTML = GROUPS.map(
          g =>
            `<div class="ps-grid" data-group="${g}" role="group" aria-label="${g}">${Object.values(
              STICKERS,
            )
              .filter(s => s.group === g)
              .map(
                s =>
                  `<button type="button" class="ps-tile${s.box[0] > s.box[1] * 2.4 ? ' wide' : ''}" data-take="${s.id}" aria-label="${s.name}" title="${s.name}"></button>`,
              )
              .join('')}</div>`,
        ).join('')
        for (const b of tray.querySelectorAll('[data-take]')) {
          picture(b, { id: b.dataset.take })
          if (dark(STICKERS[b.dataset.take].tint)) b.classList.add('light')
        }
      } else if (tab === 'own') {
        tray.innerHTML = `<div class="ps-grid">
<button type="button" class="ps-tile ps-new" data-do="make">${ICONS.plus}<b>Make a sticker</b></button>
<button type="button" class="ps-tile ps-new" data-do="photo">${ICONS.fill}<b>Add a picture</b></button>
${mine
  .map(
    p =>
      `<div class="ps-own"><button type="button" class="ps-tile" data-take="#${p.key}" aria-label="${p.sticker ? 'Your sticker' : 'Your picture'}"></button><button type="button" class="ps-dots" data-do="more:${p.key}" aria-label="More">${ICONS.dots}</button></div>`,
  )
  .join(
    '',
  )}</div>${mine.length ? '' : '<p class="note">Your own stickers and pictures appear here. They stay on this device. A picture may have 20 MB; the game keeps it with 1024 pixels.</p>'}`
        for (const b of tray.querySelectorAll('[data-take]')) picture(b, { id: b.dataset.take })
      } else if (tab === 'layers') {
        tray.innerHTML =
          `<div class="ps-list">${items
            .map(
              (i, k) =>
                `<button type="button" class="ps-row${k === sel ? ' on' : ''}" data-do="row:${k}"><span class="ps-name">${nameOf(i).replace(/[<&"]/g, '')}</span><small>${SIDES[i.side]}</small></button>`,
            )
            .reverse()
            .join('')}</div>` +
          (items.length ? '' : '<p class="note">Nothing on the rover yet.</p>') +
          `<label class="ps-check"><input type="checkbox" data-plate ${bare ? '' : 'checked'}> Number plate on top</label>` +
          (items.length
            ? `<button type="button" class="ps-clear" data-do="clear">Take everything off</button>`
            : '')
        for (const b of tray.querySelectorAll('.ps-row'))
          picture(b, items[+b.dataset.do.slice(4)], 72)
      } else if (tab === 'designs') {
        const list = await pack.paint3d.list()
        if (closed || tab !== 'designs') return
        tray.innerHTML = `<div class="ps-grid ps-designs"><button type="button" class="ps-tile ps-new" data-do="fresh">${ICONS.plus}<b>New design</b></button>${list
          .map(
            d =>
              `<div class="ps-own"><button type="button" class="ps-tile${d.id === current ? ' on' : ''}" data-do="design:${d.id}" aria-label="Saved design"></button><button type="button" class="ps-dots" data-do="forget:${d.id}" aria-label="Delete this design">${ICONS.bin}</button></div>`,
          )
          .join(
            '',
          )}</div><p class="note">${list.length} of ${MOST.designs} places in use. A design goes with every livery.</p>`
        list.forEach((d, i) => {
          const im = d.picture.cloneNode()
          im.alt = ''
          tray.querySelectorAll('.ps-own .ps-tile')[i].append(im)
        })
      }
      ;[tray.scrollLeft, tray.scrollTop] = old
    }

    // ---- items ----
    /** Puts something new on the rover. `spot` = { side, u, v } or nothing: where one looks. */
    function add(id, spot, more = {}) {
      if (items.length >= LIMITS.items) return say(`A rover has room for ${LIMITS.items} stickers.`)
      if (id[0] === '#') {
        const key = id.slice(1)
        const p = mine.find(m => m.key === key)
        if (!pics[key] && p) pics[key] = p.image
        if (!picsOf({ items }).includes(key) && picsOf({ items }).length >= LIMITS.pics)
          return say(`A rover can wear ${LIMITS.pics} different pictures of your own.`)
      }
      if (!spot) {
        const r = $('.ps-free').getBoundingClientRect()
        const side = eye.facing()
        // Close by: where one looks. Else the middle of the side.
        if (eye.now.zoom > 1.4) spot = eye.under(r.left + r.width / 2, r.top + r.height * 0.5)
        if (spot?.side !== side) {
          const [u0, u1, v0, v1] = shell().face[side]
          spot = { side, u: (u0 + u1) / 2, v: v0 + (v1 - v0) * (side === 'back' ? 0.62 : 0.5) }
        }
        // Not on top of the last one.
        const same = items.filter(i => i.side === spot.side).length
        spot = { ...spot, u: spot.u + ((same % 3) - 1) * 0.03 * Math.min(1, same) }
      }
      const wide = STICKERS[id] ? STICKERS[id].box[0] / STICKERS[id].box[1] : 1
      const place = lift(shell(), spot.side, spot.u, spot.v)
      const item = tidyItem({ id, ...place, size: wide > 2.4 ? 0.62 : 0.36, turn: 0, ...more })
      if (!item) return
      remember()
      items.push(item)
      sel = items.length - 1
      changed()
      return item
    }
    const act = {
      flip: i => (i.flip ? delete i.flip : (i.flip = true)),
      up: () => shift(1),
      down: () => shift(-1),
      fill(i) {
        const [w, h] = extent({ ...i, size: 1 }, shell(), pics)
        const [u0, u1, v0, v1] = shell().face[i.side]
        const more = 1.04
        Object.assign(i, {
          x: 0.5,
          y: 0.5,
          turn: 0,
          size: clamp(more * Math.max((u1 - u0) / w, (v1 - v0) / h), 0.02, 3),
          only: true,
        })
      },
      wrap: i => (i.only ? delete i.only : (i.only = true)),
      delete() {
        items.splice(sel, 1)
        sel = -1
        at.cue('back')
      },
      copy(i) {
        if (items.length >= LIMITS.items) return
        items.splice(sel + 1, 0, tidyItem({ ...i, x: i.x + 0.07, y: i.y + 0.07 }))
        sel++
      },
      mirror(i) {
        if (items.length >= LIMITS.items) return
        const twin = mirrored(i, !!known(i)?.read)
        items.splice(sel + 1, 0, twin)
        sel++
        if (twin.side !== i.side) eye.look(twin.side)
      },
    }
    function shift(d) {
      const to = clamp(sel + d, 0, items.length - 1)
      items.splice(to, 0, items.splice(sel, 1)[0])
      sel = to
    }
    function edit(name) {
      const item = items[sel]
      if (!item) return
      remember()
      act[name](item)
      changed()
      commit()
    }
    function set(part) {
      const item = items[sel]
      if (!item) return
      const next = tidyItem({ ...item, ...part })
      for (const k of Object.keys(item)) delete item[k]
      Object.assign(item, next)
      paint = true
    }

    // ---- hands on the rover ----
    const fingers = new Map()
    let drag = null
    const area = $('.ps-stage')
    const twist = () => {
      const [a, b] = [...fingers.values()]
      return {
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2,
        far: Math.max(12, Math.hypot(b.x - a.x, b.y - a.y)),
        angle: Math.atan2(b.y - a.y, b.x - a.x),
      }
    }
    /** Moves the chosen item to a point of the screen, over edges as well. */
    function carryTo(x, y) {
      const item = items[sel]
      const to = eye.under(x, y)
      if (!to || !item) return false
      let { turn } = item
      if (to.side !== item.side && Math.abs(turn) > 1) {
        const [u, v] = [lay(item, shell()).u, lay(item, shell()).v]
        const t = unfold(item.side, to.side, u, v, 0.05, shell())
        if (t) turn = wrapTurn(turn - (t.turn * 180) / Math.PI)
      }
      set({ ...lift(shell(), to.side, to.u, to.v), turn })
      return true
    }
    function begin(e) {
      if (fingers.size === 2) {
        const held = drag?.i >= 0 && drag.i === sel
        if (drag?.moving) commit()
        const t = twist()
        // Two fingers take the sticker when one of them, or the middle, is on it. Else they zoom.
        const on = [...fingers.values(), t].some(f => {
          const to = items[sel] && eye.under(f.x, f.y)
          return to && covers(items[sel], shell(), pics, to.side, to.u, to.v)
        })
        const item = held || on ? items[sel] : null
        if (item) remember()
        drag = { kind: 'pinch', t, size: item?.size, turn: item?.turn, zoom: eye.goal.zoom, item }
        if (item) {
          const p = lay(item, shell())
          const mid = eye.onScreen(item.side, p.u, p.v)
          drag.dx = mid ? mid.x - t.x : 0
          drag.dy = mid ? mid.y - t.y : 0
        }
        return
      }
      const to = eye.under(e.clientX, e.clientY)
      const inside = i => to && covers(items[i], shell(), pics, to.side, to.u, to.v)
      let i = sel >= 0 && inside(sel) ? sel : -1
      for (let k = items.length - 1; k >= 0 && i < 0; k--) if (inside(k)) i = k
      drag = { kind: 'press', x: e.clientX, y: e.clientY, i, at: performance.now(), v: 0 }
      if (i >= 0) {
        const p = lay(items[i], shell())
        const mid = eye.onScreen(items[i].side, p.u, p.v)
        drag.dx = mid ? mid.x - e.clientX : 0
        drag.dy = mid ? mid.y - e.clientY : 0
      }
    }
    on(area, 'pointerdown', e => {
      if (busy || fingers.size >= 2 || (e.button && e.button !== 2 && e.button !== 1)) return
      e.preventDefault()
      area.focus({ preventScroll: true })
      area.setPointerCapture(e.pointerId)
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      begin(e)
      if (e.button || e.shiftKey) drag = { kind: 'pan', x: e.clientX, y: e.clientY }
    })
    on(area, 'pointermove', e => {
      const f = fingers.get(e.pointerId)
      if (!f || !drag) return
      f.x = e.clientX
      f.y = e.clientY
      if (drag.kind === 'pinch') {
        const t = twist()
        if (drag.item) {
          set({
            size: (drag.size * t.far) / drag.t.far,
            turn: wrapTurn(drag.turn + ((t.angle - drag.t.angle) * 180) / Math.PI),
          })
          carryTo(t.x + drag.dx, t.y + drag.dy)
          ranges()
        } else {
          eye.goal.zoom = clamp((drag.zoom * t.far) / drag.t.far, 0.75, 5)
          const k = eye.perPixel()
          eye.pan(-(t.x - (drag.px ?? t.x)) * k, (t.y - (drag.py ?? t.y)) * k)
          drag.px = t.x
          drag.py = t.y
        }
        return
      }
      const [dx, dy] = [e.clientX - drag.x, e.clientY - drag.y]
      if (drag.kind === 'pan') {
        const k = eye.perPixel()
        eye.pan(-dx * k, dy * k)
        drag.x = e.clientX
        drag.y = e.clientY
        return
      }
      if (drag.kind === 'press') {
        if (Math.hypot(dx, dy) < 6) return
        if (drag.i >= 0) {
          choose(drag.i)
          remember()
          drag.kind = 'move'
          drag.moving = true
        } else drag.kind = 'orbit'
      }
      if (drag.kind === 'move') {
        if (carryTo(e.clientX + drag.dx, e.clientY + drag.dy)) grips()
      } else if (drag.kind === 'orbit') {
        const now = performance.now()
        eye.orbit(dx, dy)
        drag.v = drag.v * 0.6 + (dx / Math.max(4, now - drag.at)) * 400
        drag.at = now
        drag.x = e.clientX
        drag.y = e.clientY
      }
    })
    const end = e => {
      if (!fingers.delete(e.pointerId)) return
      const d = drag
      if (fingers.size === 1 && d?.kind === 'pinch') {
        // One finger stays: it goes on by moving, not by jumping.
        const [f] = fingers.values()
        commit()
        begin({ clientX: f.x, clientY: f.y })
        return
      }
      if (fingers.size) return
      drag = null
      if (d?.kind === 'press' && e.type === 'pointerup') choose(d.i)
      else if (d?.kind === 'orbit' && performance.now() - d.at < 60) eye.fling(d.v)
      commit()
    }
    on(area, 'pointerup', end)
    on(area, 'pointercancel', end)
    on(area, 'contextmenu', e => e.preventDefault())
    on(
      area,
      'wheel',
      e => {
        e.preventDefault()
        const item = items[sel]
        const k = Math.exp(-e.deltaY * (e.deltaMode ? 0.04 : 0.0014))
        if (item && (e.ctrlKey || e.altKey)) {
          remember()
          set({ size: item.size * k })
          ranges()
          clearTimeout(area.timer)
          area.timer = setTimeout(commit, 300)
        } else eye.zoom(k, e.clientX, e.clientY)
      },
      { passive: false },
    )
    const grip = hold.querySelector('[data-grip]')
    on(grip, 'pointerdown', e => {
      const item = items[sel]
      if (!item) return
      e.preventDefault()
      grip.setPointerCapture(e.pointerId)
      const p = lay(item, shell())
      const mid = eye.onScreen(item.side, p.u, p.v)
      if (!mid) return
      remember()
      grip.pull = {
        mid,
        far: Math.max(8, Math.hypot(e.clientX - mid.x, e.clientY - mid.y)),
        angle: Math.atan2(e.clientY - mid.y, e.clientX - mid.x),
        size: item.size,
        turn: item.turn,
      }
    })
    on(grip, 'pointermove', e => {
      const p = grip.pull
      if (!p) return
      const [dx, dy] = [e.clientX - p.mid.x, e.clientY - p.mid.y]
      let turn = wrapTurn(p.turn + ((Math.atan2(dy, dx) - p.angle) * 180) / Math.PI)
      const straight = Math.round(turn / 45) * 45
      if (Math.abs(turn - straight) < 3.5 && !e.altKey) turn = straight
      set({ turn, size: (p.size * Math.hypot(dx, dy)) / p.far })
      ranges()
    })
    for (const type of ['pointerup', 'pointercancel'])
      on(grip, type, () => {
        if (!grip.pull) return
        grip.pull = null
        commit()
      })

    // ---- from the tray onto the rover ----
    let take = null
    on(root, 'pointerdown', e => {
      const b = e.target.closest('[data-take]')
      if (!b || e.button || busy) return
      take = { b, id: b.dataset.take, x: e.clientX, y: e.clientY, pointer: e.pointerId }
    })
    on(window, 'pointermove', e => {
      if (!take || e.pointerId !== take.pointer) return
      const [dx, dy] = [e.clientX - take.x, e.clientY - take.y]
      if (!take.ghost) {
        const across = $('.ps-tray').scrollWidth > $('.ps-tray').clientWidth + 4
        if (Math.hypot(dx, dy) < 9) return
        // Along the tray it scrolls, away from it the sticker comes with the finger.
        if (
          e.pointerType !== 'mouse' &&
          (across ? Math.abs(dy) < Math.abs(dx) : Math.abs(dx) < Math.abs(dy))
        ) {
          take = null
          return
        }
        take.ghost = document.createElement('div')
        take.ghost.className = 'ps-ghost'
        const c = take.b.querySelector('canvas')
        const copy = document.createElement('canvas')
        copy.width = copy.height = c.width
        copy.getContext('2d').drawImage(c, 0, 0)
        take.ghost.append(copy)
        root.append(take.ghost)
        root.classList.add('taking')
      }
      e.preventDefault()
      take.ghost.style.transform = `translate(${e.clientX}px,${e.clientY}px) translate(-50%,-50%)`
      const over = document.elementFromPoint(e.clientX, e.clientY)
      const spot = over?.closest('.ps-stage,.ps-grips') && eye.under(e.clientX, e.clientY)
      if (spot && !take.item) {
        take.item = add(take.id, spot)
        if (!take.item) {
          take.ghost.remove()
          root.classList.remove('taking')
          take = null
          return
        }
        at.cue('click')
        refresh()
      } else if (spot) carryTo(e.clientX, e.clientY)
      take.ghost.hidden = !!spot
      if (!spot && take.item && over?.closest('.ps-shelf')) {
        items.splice(items.indexOf(items[sel]), 1)
        sel = -1
        take.item = null
        changed()
      }
    })
    const drop = e => {
      if (!take || e.pointerId !== take.pointer) return
      const t = take
      take = null
      t.ghost?.remove()
      root.classList.remove('taking')
      if (!t.ghost) return
      t.b.dataset.skip = '1' // the click that follows is not a tap
      setTimeout(() => delete t.b.dataset.skip, 0)
      if (t.item) at.cue('fit')
      commit()
    }
    on(window, 'pointerup', drop)
    on(window, 'pointercancel', drop)

    // ---- buttons ----
    on(root, 'input', e => {
      const r = e.target.dataset.range
      if (r) {
        remember()
        const v = +e.target.value
        set(
          r === 'size' ? { size: fromSlider(v) } : r === 'alpha' ? { alpha: v / 100 } : { turn: v },
        )
        ranges()
      } else if (e.target.type === 'color') {
        remember()
        set({ tint: e.target.value })
      }
    })
    on(root, 'change', e => {
      if (e.target.dataset.range || e.target.type === 'color') commit()
      else if (e.target.matches('[data-plate]')) {
        remember()
        bare = !e.target.checked
        commit()
        stage.model.setDecal({ design: { items, bare }, pics })
        changed()
      } else if (e.target === $('.ps-file')) {
        const files = [...e.target.files]
        e.target.value = ''
        photos(files)
      }
    })
    async function photos(files) {
      let done = null
      for (const file of files.slice(0, 8)) {
        if (!/^image\//.test(file.type)) {
          say('Choose a picture: PNG, JPEG, WebP or SVG.')
          continue
        }
        if (file.size > BIGGEST) {
          say(`${file.name.slice(0, 30)} is too large. A picture may have ${BIGGEST >> 20} MB.`)
          continue
        }
        const url = URL.createObjectURL(file)
        try {
          const image = new Image()
          image.src = url
          await image.decode()
          if (!image.naturalWidth) throw Error('This picture could not be opened.')
          done = await store.add(image, { name: file.name.replace(/\.\w+$/, '') })
        } catch (error) {
          say(error.message?.includes('tray') ? error.message : 'This picture could not be opened.')
        } finally {
          URL.revokeObjectURL(url)
        }
      }
      if (closed || !done) return
      mine = await store.all()
      tab = 'own'
      add('#' + done.key, null, { size: 0.7 })
      at.cue('fit')
      shelf()
      commit()
    }
    on(root, 'dragover', e => e.preventDefault())
    on(root, 'drop', e => {
      e.preventDefault()
      photos([...(e.dataTransfer?.files ?? [])])
    })

    async function save() {
      if (busy) return false
      const design = tidy({ items, bare })
      busy = true
      try {
        if (!design) {
          // Nothing on it: the plain livery.
          if (current) await store.forget(current)
          current = ''
          await pack.paint3d.wear(null)
        } else {
          const used = Object.fromEntries(picsOf(design).map(k => [k, pics[k]]))
          const done = await store.keep(current, design, used, snapshot())
          current = done.id
          await pack.paint3d.wear(current)
          if (!done.kept) say('Saved until the page closes: this browser keeps nothing.')
        }
        saved = state()
        at.cue('fit')
        return true
      } catch (error) {
        say(error.message || 'Could not save. Try again.')
        return false
      } finally {
        busy = false
      }
    }
    /** A small picture of the rover from behind, for the list of designs. */
    function snapshot() {
      const chosen = sel
      sel = -1
      layers = null
      const was = { ...eye.now }
      Object.assign(eye.now, { turn: 32, high: 22, zoom: 1, x: 0, y: 0 })
      const goal = { ...eye.goal }
      Object.assign(eye.goal, eye.now)
      eye.touch()
      eye.step(0)
      draw()
      const { renderer, camera, model } = stage
      let scene = model.root
      while (scene.parent) scene = scene.parent
      renderer.render(scene, camera)
      const from = renderer.domElement
      const r = $('.ps-free').getBoundingClientRect()
      const k = from.width / from.clientWidth
      const side = eye.scale() * 0.86
      const low = 0.075 * eye.scale() // the pennant may leave the picture
      const c = document.createElement('canvas')
      c.width = c.height = 220
      const ctx = c.getContext('2d')
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(
        from,
        (r.left + (r.width - side) / 2) * k,
        (r.top + (r.height - side) / 2 + low) * k,
        side * k,
        side * k,
        0,
        0,
        220,
        220,
      )
      Object.assign(eye.now, was)
      Object.assign(eye.goal, goal)
      eye.touch()
      sel = chosen
      changed()
      const url = c.toDataURL('image/webp', 0.82)
      return url.startsWith('data:image/webp') ? url : c.toDataURL('image/png')
    }
    function leave() {
      if (closed) return
      close()
      if (back) back()
      else if (pack.screens?.[from]) pack.open(from)
      else at.shelf()
    }
    function ask(text, choices) {
      const box = $('.ps-ask')
      box.innerHTML =
        `<div><p>${text}</p>` +
        choices
          .map(
            ([act, label], i) =>
              `<button type="button" class="${i ? 'tab' : 'action'}" data-do="${act}">${label}</button>`,
          )
          .join('') +
        '</div>'
      box.hidden = false
      box.querySelector('button').focus()
    }
    const hush = () => ($('.ps-ask').hidden = true)

    async function load(next) {
      const wrap = next ? await store.load(next) : null
      current = wrap ? next : ''
      items = (wrap?.design.items ?? []).map(i => ({ ...i }))
      bare = !!wrap?.design.bare
      Object.assign(pics, wrap?.pics)
      sel = -1
      past = []
      future = []
      saved = state()
      stage.model.setDecal({ design: { items, bare }, pics })
      changed()
      refresh()
      shelf()
    }
    const workshop = maker(host, store, {
      root,
      icons: ICONS,
      say,
      stop: stop.signal,
      async done(record) {
        mine = await store.all()
        tab = 'own'
        if (record) add('#' + record.key, null, { size: 0.45 })
        shelf()
        commit()
      },
    })

    /** Goes on with `next`; with unsaved changes it asks before. */
    let onward = leave
    function guard(next) {
      if (state() === saved) return next()
      onward = next
      ask('Keep your changes?', [
        ['yes', 'Save'],
        ['no', 'Do not save'],
        ['stay', 'Stay here'],
      ])
    }
    const run = {
      back: () => guard(leave),
      async yes() {
        hush()
        if (await save()) onward()
      },
      no() {
        hush()
        saved = state()
        onward()
      },
      stay: hush,
      async save() {
        if (await save()) {
          host.notice('Saved. Your rover wears it.')
          leave()
        }
      },
      undo: () => travel(past, future),
      redo: () => travel(future, past),
      done: () => choose(-1),
      side: id => eye.look(id),
      tab(id) {
        tab = id
        shelf()
        refresh()
      },
      group(id) {
        const g = $(`[data-group="${id}"]`)
        const tray = $('.ps-tray')
        const [a, b] = [g.getBoundingClientRect(), tray.getBoundingClientRect()]
        tray.scrollBy({ left: a.left - b.left - 4, top: a.top - b.top - 4, behavior: 'smooth' })
      },
      row(k) {
        choose(+k)
        eye.look(items[+k].side)
      },
      tint(c) {
        remember()
        set({ tint: c })
        commit()
      },
      clear() {
        remember()
        items = []
        sel = -1
        changed()
        commit()
      },
      make: () => workshop.open(null),
      photo: () => $('.ps-file').click(),
      more(key) {
        const p = mine.find(m => m.key === key)
        ask(p?.name || (p?.sticker ? 'Your sticker' : 'Your picture'), [
          ['change:' + key, 'Edit a copy'],
          ['share:' + key, 'Share'],
          ['drop:' + key, 'Delete'],
          ['stay', 'Close'],
        ])
      },
      change(key) {
        hush()
        workshop.open(mine.find(m => m.key === key))
      },
      share(key) {
        hush()
        workshop.share(mine.find(m => m.key === key))
      },
      async drop(key) {
        hush()
        await store.drop(key)
        mine = await store.all()
        shelf()
      },
      fresh: () => guard(() => load('')),
      design: id => guard(() => load(id)),
      forget: id =>
        ask('Delete this design?', [
          ['gone:' + id, 'Delete'],
          ['stay', 'Keep it'],
        ]),
      async gone(id) {
        hush()
        const worn = at.worn()?.id === id
        await store.forget(id)
        if (worn) await pack.paint3d.wear(null)
        if (current === id) await load('')
        else shelf()
      },
    }
    on(root, 'click', e => {
      const b = e.target.closest('button')
      if (!b || b.disabled) return
      e.stopPropagation()
      if (b.dataset.take) {
        if (b.dataset.skip) return
        if (add(b.dataset.take)) at.cue('fit')
        commit()
        return
      }
      const [name, ...rest] = (b.dataset.do ?? '').split(':')
      if (!name) return
      if (act[name] && !rest.length) {
        at.cue('click')
        return edit(name)
      }
      if (!run[name]) return
      if (name !== 'save' && name !== 'yes')
        at.cue(name === 'back' || name === 'no' ? 'back' : 'click')
      Promise.resolve(run[name](rest.join(':'))).catch(error => say(error.message))
    })
    // The game has its own keys for menus; here they would move the focus or leave the shop.
    on(window, 'keydown', e => e.stopPropagation(), { capture: true })
    if (root.contains(document.activeElement)) area.focus({ preventScroll: true })
    on(
      window,
      'keydown',
      e => {
        if (closed || workshop.busy || e.target.matches?.('input:not([type=range]),textarea'))
          return
        const item = items[sel]
        const big = e.shiftKey ? 5 : 1
        const go = (dx, dy) => () => {
          const p = lay(item, shell())
          const mid = eye.onScreen(item.side, p.u, p.v)
          if (mid && carryTo(mid.x + dx * big * 3, mid.y + dy * big * 3)) return
          set({ x: item.x + dx * 0.01 * big, y: item.y + dy * 0.01 * big })
        }
        const onRange = e.target.matches?.('[type=range]')
        const keys = {
          ArrowLeft: go(-1, 0),
          ArrowRight: go(1, 0),
          ArrowUp: go(0, -1),
          ArrowDown: go(0, 1),
          '+': () => set({ size: item.size * 1.04 }),
          '=': () => set({ size: item.size * 1.04 }),
          '-': () => set({ size: item.size / 1.04 }),
          q: () => set({ turn: item.turn - 3 * big }),
          e: () => set({ turn: item.turn + 3 * big }),
        }
        const once = {
          Delete: 'delete',
          Backspace: 'delete',
          f: 'flip',
          m: 'mirror',
          d: 'copy',
          ']': 'up',
          '[': 'down',
        }
        const key = e.key.length === 1 ? e.key.toLowerCase() : e.key
        const stopIt = () => {
          e.preventDefault()
          e.stopPropagation()
        }
        if ((e.ctrlKey || e.metaKey) && (key === 'z' || key === 'y')) {
          stopIt()
          if (key === 'y' || e.shiftKey) run.redo()
          else run.undo()
        } else if (key === 'Escape') {
          stopIt()
          if (!$('.ps-ask').hidden) hush()
          else if (sel >= 0) choose(-1)
          else run.back()
        } else if (item && !e.ctrlKey && !e.metaKey && keys[key] && !onRange) {
          stopIt()
          remember()
          keys[key]()
          ranges()
          clearTimeout(area.timer)
          area.timer = setTimeout(commit, 350)
        } else if (item && !e.ctrlKey && !e.metaKey && once[key]) {
          stopIt()
          edit(once[key])
        } else if (!item && !onRange && /^Arrow/.test(key) && e.target === area) {
          stopIt()
          eye.goal.turn += { ArrowLeft: -15, ArrowRight: 15 }[key] ?? 0
          eye.goal.high = clamp(eye.goal.high + ({ ArrowUp: 8, ArrowDown: -8 }[key] ?? 0), -8, 86)
        }
      },
      { capture: true },
    )
    const look = new ResizeObserver(() => eye.touch())
    look.observe($('.ps-free'))

    function close() {
      if (closed) return
      closed = true
      running = false
      cancelAnimationFrame(ticking)
      cancelAnimationFrame(filling)
      clearTimeout(area.timer)
      workshop.close()
      stop.abort()
      look.disconnect()
      pack.paint3d.camera = null
      under.width = under.height = over.width = over.height = 0
    }
    refresh()
    shelf()
    if (gift) {
      ask('Somebody gave you a sticker', [
        ['take', 'Keep it'],
        ['stay', 'No, thanks'],
      ])
      const image = await at.load(gift).catch(() => null)
      if (closed) return
      if (!image) {
        hush()
        say('This sticker link is broken.')
        return
      }
      image.alt = ''
      image.className = 'ps-gift'
      $('.ps-ask p')?.after(image)
      run.take = async () => {
        hush()
        const record = await store.add(image, { sticker: true, name: 'A gift' })
        mine = await store.all()
        tab = 'own'
        add('#' + record.key, null, { size: 0.45 })
        shelf()
        commit()
      }
    }
    pack.paint3d.shop = {
      eye,
      state,
      run,
      get items() {
        return items
      },
      get sel() {
        return sel
      },
      add,
      choose,
      commit,
      close,
    }
  }
}
