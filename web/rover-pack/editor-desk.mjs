// The screen where circuits are made: a map one can touch, five tools, one button to drive.
//
// All changes go through editor-edits.mjs. A drag is a preview made from the state it began
// with; letting go keeps it. What the road does not allow is refused on the spot: the last
// good road stays and the reason stands where it is wrong.
import { KINDS } from './course/kinds.mjs'
import { esc } from './hud.mjs'
import { LIMITS, clamp, metresOf, mod, nearest, placeOf, pose } from './editor-line.mjs'
import { PLACES, PROPS, SHOWN, SKIES, TIMES, WIDTHS, element, nameOf } from './editor-sketch.mjs'
import * as edit from './editor-edits.mjs'
import { GROUND, drawMap, frame, sampleOf, survey, thing } from './editor-map.mjs'
import { SHAPES } from './editor-shapes.mjs'
import { shareIcon } from './editor-drive.mjs'
import { fileIcon, routeFile } from './editor-file.mjs'
import { paper, plot, ink } from './editor-ink.mjs'
import { thumbnail } from './editor-art.mjs'

const ACID = '#ebff00'
const PAPER = '#fffdf2'
const INK = '#0d100e'
const RED = '#ff4a2e'
const svg = d =>
  `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" d="${d}"/></svg>`
const ICONS = {
  undo: svg('M8 5L4 9l4 4M4 9h10a5.5 5.5 0 010 11H9'),
  redo: svg('M16 5l4 4-4 4M20 9H10a5.5 5.5 0 000 11h5'),
  line: svg('M5 17c0-9 5-1 7-7s7-5 7 1-4 9-7 9-7 1-7-3z'),
  items: svg('M3 19h18M4 19l10-9v9M17 6v6M14 9h6'),
  road: svg('M7 20L10 4M17 20L14 4M12 6v2M12 11v2M12 16v3'),
  height: svg('M3 19l6-9 4 5 3-4 5 8zM17 4v4M15 6l2-2 2 2'),
  place: svg('M12 21c-5-6-7-8.500-7-12a7 7 0 0114 0c0 3.500-2 6-7 12zM12 7v4M10 9h4'),
  bin: svg('M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10.500 11v5M13.500 11v5'),
  copy: svg('M9 9h11v11H9zM15 9V4H4v11h5'),
  flip: svg('M12 4v16M8 8l-4 4 4 4M16 8l4 4-4 4'),
  turn: svg('M4 12a8 8 0 0114-5l2 2M20 4v5h-5M20 12a8 8 0 01-14 5l-2-2M4 20v-5h5'),
  flat: svg('M3 17h18M7 12h10'),
  flag: svg('M6 21V4M6 5h12l-3 4 3 4H6'),
  whole: svg('M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'),
  close: svg('M6 6l12 12M18 6L6 18'),
}
const TOOLS = [
  ['line', 'Line'],
  ['items', 'Objects'],
  ['road', 'Road'],
  ['height', 'Height'],
  ['place', 'Place'],
]
const GROUPS = [
  ['Things', 'Trackside'],
  ['Air', 'Jumps'],
  ['Moving', 'Moving'],
  ['Lines', 'Barriers'],
  ['Ground', 'Rough'],
  ['Shape', 'Banks'],
]
const PAD = 'pad'
const TAP = 7 // points that a finger may move and still tap

export function desk(host, pack, { shelf, drives }) {
  const { ui, icon, time } = host
  let d = null // the state of the screen; it stays while one drives

  // ---- opening and closing ----
  function open(record) {
    if (d?.record !== record) {
      const now = edit.open(record.sketch)
      if (now.no) return host.notice('This circuit cannot be opened.')
      d = {
        record,
        now,
        proof: edit.prove(now),
        past: [],
        future: [],
        name: record.sketch.name,
        tool: 'line',
        group: 'Things',
        brush: { what: 'width', value: record.sketch.width[0][1] },
        paint: { ground: 3, width: record.sketch.width[0][1] },
        draft: paper(),
        zone: null,
        thing: null,
        mode: 'move',
        pick: null, // { kind: 'point' | 'item' | 'thing' | 'pad', k }
        from: null, // where Drive starts, counted in points; null is the line
        view: null,
        bot: null,
        fresh: true,
      }
    }
    show()
  }

  const button = (act, html, cls, more = '') =>
    `<button type="button" class="${cls}" data-desk="${act}" ${more}>${html}</button>`
  const drawing = () => d.tool === 'line' && d.mode === 'draw'
  function show() {
    fingers.clear()
    pinch = null
    host.menu(
      `<section class="desk">
        <canvas class="desk-map" tabindex="-1" aria-label="Map of the circuit"></canvas>
        <canvas class="desk-over" aria-hidden="true"></canvas>
        <header class="desk-bar">
          ${button('close', icon('back'), 'desk-key', 'aria-label="Back"')}
          <input class="desk-name" maxlength="24" value="${esc(d.name)}" aria-label="Name of the circuit" spellcheck="false" autocomplete="off" enterkeyhint="done">
          <span class="desk-group">
            ${pack.touch?.handheld ? button('tray', icon('arrow'), 'desk-key', 'aria-controls="desk-tray" aria-expanded="true" aria-label="Hide tools"') : ''}
            ${button('undo', ICONS.undo, 'desk-key', 'aria-label="Undo"')}
            ${button('redo', ICONS.redo, 'desk-key', 'aria-label="Redo"')}
            ${button('share', shareIcon, 'desk-key', 'aria-label="Share"')}
          </span>
        </header>
        <nav class="desk-tools" aria-label="Tools">${TOOLS.map(([id, name]) => button('tool:' + id, ICONS[id] + `<span>${name}</span>`, 'desk-tool', `aria-pressed="false"`)).join('')}</nav>
        <div class="desk-fact" role="status"></div>
        <span class="desk-tip"></span>
        <div class="desk-side">
          ${iconButton('zoom-in', svg('M5 12h14M12 5v14'), 'Zoom in')}
          ${iconButton('zoom-out', svg('M5 12h14'), 'Zoom out')}
          ${button('fit', ICONS.whole, 'desk-key', 'aria-label="Whole circuit" hidden')}</div>
        <div class="desk-tray" id="desk-tray"></div>
        <div class="desk-start">
          ${button('line', ICONS.flag, 'desk-key', 'aria-label="Drive from the start line" hidden')}
          ${button('drive', 'Drive' + icon('arrow'), 'action desk-go')}
        </div>
      </section>`,
      'editor',
      null,
    )
    document.documentElement.classList.remove('photo-mode')
    const root = ui.querySelector('.desk')
    d.el = {
      root,
      map: root.querySelector('.desk-map'),
      over: root.querySelector('.desk-over'),
      tray: root.querySelector('.desk-tray'),
      fact: root.querySelector('.desk-fact'),
      tip: root.querySelector('.desk-tip'),
      name: root.querySelector('.desk-name'),
    }
    listen(root)
    tray()
    size()
    refresh()
    test()
    loop()
  }
  const shown = () => d?.el?.root.isConnected && host.screen() === 'editor'

  // ---- state ----
  const state = () => d.preview ?? d.now
  /** Keep a change. Returns false when the circuit could not be driven like that. */
  function commit(next, { quiet = false } = {}) {
    d.preview = null
    if (!next || next.no) {
      if (next?.no) complain(next)
      refresh()
      return false
    }
    if (next.sketch === d.now.sketch) {
      refresh()
      return true
    }
    const proof = edit.prove(next)
    if (proof.stop) {
      complain({ text: proof.stop.text, s: proof.stop.s, line: next.line })
      refresh()
      return false
    }
    d.past.push(d.now)
    if (d.past.length > 300) d.past.shift()
    d.future = []
    d.now = { sketch: next.sketch, line: next.line }
    d.proof = proof
    d.wrong = null
    if (next.lost)
      host.notice(
        next.lost === 1 ? 'One element had no room.' : `${next.lost} elements had no room.`,
      )
    changed(quiet)
    return true
  }
  function changed(quiet) {
    d.fresh = false
    d.bot = null
    d.info = null
    save()
    refresh()
    if (!quiet) tray()
    test()
  }
  function complain({ no, at, text, s, line }) {
    const say = text ?? edit.WHY[no] ?? 'This does not work here'
    let place = at
    if (!place && line) place = pose(line, s)
    d.wrong = place ? { x: place.x, z: place.z, text: say.replace(/ at \d+ m\.?/, '.') } : null
    if (!d.wrong || text) host.notice(say)
    clearTimeout(complain.timer)
    complain.timer = setTimeout(() => {
      if (d) d.wrong = null
      dirty()
    }, 1800)
  }
  function step(from, to) {
    if (drawing()) {
      const a = from === 'past' ? d.draft.strokes : d.draft.future
      const b = to === 'past' ? d.draft.strokes : d.draft.future
      if (a.length) b.push(a.pop())
      return redrawInk()
    }
    if (!d[from].length) return
    d.zone = null
    d.from = null
    d.preview = null
    d[to].push(d.now)
    d.now = d[from].pop()
    d.paint.width = d.now.sketch.width[0][1]
    if (d.brush.what === 'width') d.brush.value = d.paint.width
    d.proof = edit.prove(d.now)
    d.pick = null
    changed()
    fit()
  }
  let saver = 0
  function save(now = false) {
    clearTimeout(saver)
    const write = () => {
      if (!d || d.fresh) return
      const sketch = { ...d.now.sketch, name: nameOf(d.name) || 'Circuit' }
      d.persist = shelf.keep(d.record, sketch) ? 'saved' : 'failed'
      if (shown()) facts()
      if (d.persist === 'failed' && !save.told) {
        save.told = true
        host.notice(
          shelf.full
            ? 'The shelf is full. Delete a circuit to keep this one.'
            : 'Your browser does not store circuits.',
        )
      }
    }
    if (now) write()
    else {
      d.persist = 'saving'
      saver = setTimeout(write, 250)
    }
  }
  addEventListener('pagehide', () => shown() && save(true))

  // ---- the bot ----
  let tester = 0
  function test() {
    clearTimeout(tester)
    drives.stop()
    if (d.bot) return
    const { track } = d.proof
    tester = setTimeout(() => {
      if (!shown() || d.proof.track !== track || drawing() || ui.querySelector('.route-file'))
        return
      drives.test(track, bot => {
        if (d?.proof.track !== track) return
        d.bot = { ...bot, since: performance.now() }
        facts()
        dirty()
      })
    }, 500)
  }

  // ---- drive ----
  /** Metres where Drive starts. In front of an element, never inside it. */
  function startOf() {
    if (d.from === null) return 0
    const { sketch, line } = d.now
    let s = metresOf(line, mod(d.from, line.span))
    for (const a of [...sketch.items].reverse()) {
      const at = metresOf(line, a.u)
      if (s > at - 2 && s < at + a.length) s = at - 4
    }
    return s < 3 || s > line.length - 2 ? 0 : s
  }
  function drive(from = startOf()) {
    if (d.preview || drawing()) return
    save(true)
    drives.stop()
    clearTimeout(tester)
    // The name may be newer than the built circuit.
    const track = Object.assign(d.proof.track, { name: nameOf(d.name) || 'Circuit' })
    drives.go({ record: d.record, track, from, back: () => open(d.record) })
  }
  /** Put the start of Drive in front of a place. */
  function aim(s) {
    const { line } = state()
    d.from = s < 4 || s > line.length - 3 ? null : placeOf(line, s)
  }

  // ---- the view ----
  const room = () => {
    const box = d.el.root.getBoundingClientRect()
    const near = name => ui.querySelector(name)?.getBoundingClientRect()
    const bar = near('.desk-bar')
    const under = near('.desk-tray')
    const tools = near('.desk-tools')
    const beside = tools.height > tools.width
    const bottom = Math.min(under.height ? under.top : 1e9, beside ? 1e9 : tools.top)
    const top = bar.bottom - box.top
    // Reserve the true tray and header, including the flag on a shallow screen.
    const small = box.height < 430
    const side = beside ? tools.right - box.left : 0
    return [
      top + (small ? 23 : 41),
      beside && box.width > 690 ? 52 : 24,
      box.bottom - Math.min(bottom, box.bottom) + (beside ? (small ? 4 : 22) : 67),
      side + (small ? 9 : 26),
    ]
  }
  function size() {
    const { width, height } = d.el.root.getBoundingClientRect()
    placeDrive()
    d.w = width
    d.h = height
    d.ratio = Math.min(2, devicePixelRatio || 1)
    for (const c of [d.el.map, d.el.over]) {
      c.width = Math.round(width * d.ratio)
      c.height = Math.round(height * d.ratio)
    }
    if (!d.view || d.fitted !== false) fit()
    refresh()
  }
  /**
   * After a change: show the whole road again when a part of it is hidden, or when it
   * has become much smaller. Otherwise the map keeps still under the finger.
   */
  function settle() {
    if (!d.fitted || !d.w) return
    const info = d.info?.sketch === state().sketch ? d.info : survey(state().sketch, state().line)
    const [x0, z0, x1, z1] = info.box
    const [top, right, bottom, left] = room()
    const [a, b] = [screen({ x: x0, z: z0 }), screen({ x: x1, z: z1 })]
    const margin = (Math.max(...info.half) + 0.4) * d.view.scale
    const seen =
      a.x > left + margin - 5 &&
      a.y > top + margin - 5 &&
      b.x < d.w - right - margin + 5 &&
      b.y < d.h - bottom - margin + 5
    const best = frame(info, d.w, d.h, room())
    if (!seen || best.scale > d.view.scale * 1.13) fit()
  }
  function fit() {
    d.fitted = true
    const { sketch, line } = state()
    const info = d.info?.sketch === sketch ? d.info : survey(sketch, line)
    d.view = frame(info, d.w, d.h, room())
    ui.querySelector('[data-desk="fit"]').hidden = true
    dirty(true)
  }
  function moved() {
    d.fitted = false
    const { view } = d
    view.scale = clamp(view.scale, 0.5, 46)
    view.x = clamp(view.x, -LIMITS.size, LIMITS.size)
    view.z = clamp(view.z, -LIMITS.size, LIMITS.size)
    ui.querySelector('[data-desk="fit"]').hidden = false
    dirty(true)
  }
  function zoom(x, y, factor) {
    const p = world({ x, y })
    d.view.scale = clamp(d.view.scale * factor, 0.5, 46)
    d.view.x = p.x - (x - d.w / 2) / d.view.scale
    d.view.z = p.z - (y - d.h / 2) / d.view.scale
    moved()
  }
  const world = p => ({
    x: d.view.x + (p.x - d.w / 2) / d.view.scale,
    z: d.view.z + (p.y - d.h / 2) / d.view.scale,
  })
  const screen = p => ({
    x: d.w / 2 + (p.x - d.view.x) * d.view.scale,
    y: d.h / 2 + (p.z - d.view.z) * d.view.scale,
  })

  // ---- drawing ----
  let mapDirty = true
  let overDirty = true
  const dirty = (map = false) => {
    overDirty = true
    mapDirty ||= map
  }
  function refresh() {
    const now = state()
    if (d.info?.sketch !== now.sketch || d.info.road !== now.line) {
      const last = d.info
      d.info = survey(now.sketch, now.line, d.preview ? null : d.proof.track)
      if (last?.road === now.line) d.info.coast = last.coast
    }
    dirty(true)
    if (d.tool === 'height') profile()
    for (const [act, list] of [
      ['undo', drawing() ? d.draft.strokes : d.past],
      ['redo', drawing() ? d.draft.future : d.future],
    ])
      ui.querySelector(`[data-desk="${act}"]`).disabled = !list.length
    ui.querySelector('[data-desk="line"]').hidden = startOf() === 0
    facts()
  }
  function facts() {
    const { bot, now, el } = d
    const long = `<b>${Math.round(now.line.length)} m</b>`
    const lap = !bot
      ? '<span class="busy">Bot drives</span>'
      : bot.stuck !== undefined
        ? '<span class="bad">A bot gets stuck here</span>'
        : `<span>Bot ${time(bot.time)}</span>`
    const own = shelf.best(d.record, d.proof.track.id)
    const stash =
      d.persist === 'failed'
        ? 'Retry save'
        : d.persist === 'saving'
          ? 'Saving…'
          : d.persist === 'saved' || shelf.list.includes(d.record)
            ? '✓ Saved'
            : 'Save'
    const saved = button('keep', stash, 'desk-keep' + (d.persist === 'failed' ? ' bad' : ''))
    const html = long + lap + (own ? `<span class="own">You ${time(own)}</span>` : '') + saved
    if (el.fact.innerHTML !== html) el.fact.innerHTML = html
  }
  let running = 0
  function loop() {
    cancelAnimationFrame(running)
    let stamp = 0
    const turn = (at = 0) => {
      if (!shown()) return
      running = requestAnimationFrame(turn)
      if (document.hidden || ui.querySelector('.route-file,.desk-catalog')) return
      if (mapDirty) {
        mapDirty = false
        drawMap(d.el.map.getContext('2d'), d.w, d.h, d.view, d.info, {
          ratio: d.ratio,
          track: d.preview ? null : d.proof.track,
        })
      }
      if (overDirty || (d.bot?.line && !drawing() && at - stamp >= 33)) {
        stamp = at
        overDirty = false
        over()
      }
    }
    mapDirty = overDirty = true
    turn()
  }

  function over() {
    const ctx = d.el.over.getContext('2d')
    const { sketch, line } = state()
    ctx.setTransform(d.ratio, 0, 0, d.ratio, 0, 0)
    ctx.clearRect(0, 0, d.w, d.h)
    ctx.lineJoin = ctx.lineCap = 'round'
    if (drawing()) return ink(ctx, d.draft, d.stroke, screen, d.w, d.h)
    const dot = (p, r, fill, edge, wide = 2) => {
      ctx.beginPath()
      ctx.arc(p.x, p.y, r, 0, 7)
      ctx.fillStyle = fill
      ctx.fill()
      if (edge) {
        ctx.strokeStyle = edge
        ctx.lineWidth = wide
        ctx.stroke()
      }
    }
    const at = (s, off = 0) => screen(pose(line, s, off))
    const halfAt = s => d.info.half[Math.round(mod(s, line.length) / line.step) % line.count]
    const outline = (from, run, color, wide = 3) => {
      const n = Math.max(2, Math.ceil(run / 0.7))
      ctx.beginPath()
      for (const side of [-1, 1])
        for (let k = 0; k <= n; k++) {
          const s = from + (run * (side < 0 ? k : n - k)) / n
          const p = at(s, side * (halfAt(s) + 0.15))
          ctx.lineTo(p.x, p.y)
        }
      ctx.closePath()
      ctx.strokeStyle = color
      ctx.lineWidth = wide
      ctx.stroke()
    }

    // A lap of the bot, again and again.
    const run = d.bot?.line
    if (run?.length && !d.preview) {
      const seconds = ((performance.now() - d.bot.since) / 1000) % (run.length / 30 + 1)
      const p = run[Math.min(run.length - 1, Math.floor(seconds * 30))]
      dot(screen({ x: p[0], z: p[2] }), Math.max(3.5, d.view.scale * 0.32), INK, ACID, 2)
    }

    if (d.tool === 'line') {
      if (d.mode === 'move') {
        for (const b of line.bridges) {
          const p = screen(b)
          ctx.save()
          ctx.translate(p.x, p.y)
          dot({ x: 0, y: 0 }, 13, '#0d100ecc', PAPER, 1.5)
          ctx.strokeStyle = ACID
          ctx.lineWidth = 2
          ctx.beginPath()
          for (const v of [-1, 1]) {
            ctx.moveTo(-4, v * 2)
            ctx.lineTo(0, v * 6)
            ctx.lineTo(4, v * 2)
          }
          ctx.stroke()
          ctx.restore()
        }
        for (const [k, q] of sketch.points.entries()) {
          const on = d.pick?.kind === 'point' && d.pick.k === k
          dot(screen(q), on ? 10 : 7, on ? ACID : PAPER, INK, 2.5)
        }
      }
      // The start line can be moved by its flag.
      const s = flagAt(line)
      const p = screen(s)
      ctx.strokeStyle = INK
      ctx.lineWidth = 5
      const flag = () => {
        ctx.beginPath()
        ctx.moveTo(p.x, p.y + 11)
        ctx.lineTo(p.x, p.y - 13)
        ctx.lineTo(p.x + 15, p.y - 8)
        ctx.lineTo(p.x, p.y - 2)
      }
      flag()
      ctx.stroke()
      ctx.strokeStyle = PAPER
      ctx.fillStyle = PAPER
      ctx.lineWidth = 2.5
      ctx.stroke()
      ctx.fill()
    }
    if (d.stroke?.length > 1) {
      for (const [color, wide] of [
        [INK, 9],
        [ACID, 5],
      ]) {
        ctx.beginPath()
        for (const q of d.stroke) {
          const p = screen(q)
          ctx.lineTo(p.x, p.y)
        }
        ctx.strokeStyle = color
        ctx.lineWidth = wide
        ctx.stroke()
      }
    }
    if (d.tool === 'height')
      for (const [k, q] of sketch.points.entries()) {
        const s = metresOf(line, k)
        const p = screen(q)
        const on = d.pick?.kind === 'point' && d.pick.k === k
        dot(p, on ? 8 : 4.5, on ? ACID : PAPER, INK, 2)
        const h = pose(line, s).y
        if (h > 0.05 || on) label(ctx, p.x, p.y - 16, h.toFixed(1), on ? ACID : PAPER)
      }
    if (d.tool === 'items') {
      const { pick } = d
      if (pick?.kind === 'item' && sketch.items[pick.k]) {
        const a = sketch.items[pick.k]
        const s = metresOf(line, a.u)
        outline(s, a.length, INK, 6)
        outline(s, a.length, ACID, 3)
        const e = at(s + a.length)
        dot(e, 9, ACID, INK, 2.5)
      }
      for (const [kind, list, r] of [
        ['thing', sketch.props, 0.7],
        ['pad', sketch.boosts, 1.1],
      ])
        if (pick?.kind === kind && list[pick.k]) {
          const [u, off] = kind === 'thing' ? list[pick.k].slice(1, 3) : list[pick.k]
          const p = at(metresOf(line, u), off)
          ctx.beginPath()
          ctx.arc(p.x, p.y, Math.max(12, r * d.view.scale), 0, 7)
          ctx.strokeStyle = ACID
          ctx.lineWidth = 3
          ctx.stroke()
          // The selected object is only a few pixels wide on a phone.
          // Show its real bearing and scale without changing map coordinates.
          if (kind === 'thing' && d.view.scale < 17) {
            const [type, u, , rotation = 0, size = 1] = list[pick.k]
            const q = pose(line, metresOf(line, u))
            const top = d.h < 430 ? 80 : 104
            const side = p.y < top + 60 ? 1 : -1
            const x = clamp(p.x + (p.x < d.w / 2 ? 32 : -32), 28, d.w - 28)
            const y = p.y + side * 43
            ctx.save()
            ctx.strokeStyle = ACID
            ctx.lineWidth = 1.5
            ctx.setLineDash([3, 3])
            ctx.beginPath()
            ctx.moveTo(p.x, p.y)
            ctx.lineTo(x, y)
            ctx.stroke()
            ctx.setLineDash([])
            dot({ x, y }, 21, '#07131ff7', ACID)
            ctx.translate(x, y)
            ctx.rotate(Math.atan2(q.fx, -q.fz) + (rotation * Math.PI) / 180)
            const magnify = size * Math.min(34, 16 / (PROPS[type][2] * 1.08))
            ctx.scale(magnify, magnify)
            thing(ctx, PROPS[type][0])
            ctx.restore()
          }
        }
    }
    if (d.tool === 'road') {
      const zone = d.zone
      if (zone && zone.run < line.length - 1) {
        outline(zone.from, zone.run, INK, 6)
        outline(zone.from, zone.run, ACID, 3)
      }
      if (d.brush.what === 'width') {
        const targets =
          zone && zone.run < line.length - 1
            ? [zone.from + zone.run / 2]
            : d.w < 550 || d.h < 470
              ? [line.length * 0.27, line.length * 0.74]
              : [0.16, 0.4, 0.65, 0.88].map(k => line.length * k)
        for (const s of targets) {
          const a = halfAt(s),
            left = at(s, -a),
            right = at(s, a)
          ctx.beginPath()
          ctx.moveTo(left.x, left.y)
          ctx.lineTo(right.x, right.y)
          ctx.lineWidth = 2.2
          ctx.strokeStyle = ACID
          ctx.stroke()
          for (const p of [left, right]) dot(p, 3.5, ACID, INK, 1.5)
          const mid = at(s)
          label(ctx, clamp(mid.x, 34, d.w - 34), mid.y - 19, (2 * a).toFixed(1) + ' m', ACID)
        }
      }
    }
    // Advice: a small sign on the road, its text on touch.
    if (!d.preview)
      for (const n of d.proof.notes) {
        const p = at(n.s + 0.1, halfAt(n.s) + 1)
        sign(ctx, p, ACID)
      }
    if (d.bot?.stuck !== undefined) sign(ctx, at(d.bot.stuck), RED)

    // The rover stands where Drive begins.
    const s = d.drag?.rover ?? startOf()
    const p = pose(line, s ? s : line.length - 1.6)
    const q = screen(p)
    rover(ctx, q, Math.atan2(p.fx, -p.fz), Math.max(17, d.view.scale * 0.95))

    if (d.wrong) {
      const w = screen(d.wrong)
      ctx.beginPath()
      ctx.arc(w.x, w.y, 20, 0, 7)
      ctx.strokeStyle = INK
      ctx.lineWidth = 7
      ctx.stroke()
      ctx.strokeStyle = RED
      ctx.lineWidth = 4
      ctx.stroke()
      label(ctx, clamp(w.x, 90, d.w - 90), Math.max(90, w.y - 38), d.wrong.text, RED)
    }
    if (d.carry && d.drag?.where) {
      const { x, y } = d.drag.where
      ctx.globalAlpha = 0.9
      ctx.drawImage(
        d.carry,
        x - d.carry.width / d.ratio / 2,
        y - d.carry.height / d.ratio / 2,
        d.carry.width / d.ratio,
        d.carry.height / d.ratio,
      )
      ctx.globalAlpha = 1
    }
  }
  function label(ctx, x, y, text, back) {
    ctx.font = 'italic 800 15px Sprint, Impact, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const w = ctx.measureText(text.toUpperCase()).width + 18
    ctx.fillStyle = back
    ctx.beginPath()
    ctx.moveTo(x - w / 2 + 4, y - 11)
    ctx.lineTo(x + w / 2 + 4, y - 11)
    ctx.lineTo(x + w / 2 - 4, y + 11)
    ctx.lineTo(x - w / 2 - 4, y + 11)
    ctx.fill()
    ctx.fillStyle = back === RED ? PAPER : INK
    ctx.fillText(text.toUpperCase(), x, y + 1)
  }
  function sign(ctx, p, color) {
    ctx.beginPath()
    ctx.moveTo(p.x, p.y - 11)
    ctx.lineTo(p.x + 11, p.y + 8)
    ctx.lineTo(p.x - 11, p.y + 8)
    ctx.closePath()
    ctx.fillStyle = color
    ctx.fill()
    ctx.strokeStyle = INK
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.fillStyle = color === RED ? PAPER : INK
    ctx.fillRect(p.x - 1.2, p.y - 5, 2.4, 7)
    ctx.fillRect(p.x - 1.2, p.y + 3.4, 2.4, 2.4)
  }
  function rover(ctx, p, yaw, size) {
    ctx.save()
    ctx.translate(p.x, p.y)
    ctx.rotate(yaw)
    const w = size * 0.68
    const box = (x, y, a, b, r, fill) => {
      ctx.beginPath()
      ctx.roundRect(x, y, a, b, r)
      ctx.fillStyle = fill
      ctx.fill()
    }
    box(-w / 2 - 3, -size / 2 - 3, w + 6, size + 6, 6, '#0d100e66')
    for (const y of [-0.42, -0.1, 0.22]) box(-w / 2 - 2, y * size, w + 4, size * 0.2, 2, INK)
    box(-w / 2, -size / 2, w, size, w * 0.22, PAPER)
    box(-w / 2, -size / 2, w, size * 0.24, w * 0.2, INK)
    box(-w / 2, size * 0.12, w, size * 0.15, 0, ACID)
    ctx.restore()
  }
  /** Where the flag of the start line stands: beside the road. */
  const flagAt = line => pose(line, 0, -d.info.half[0] - Math.max(1, 13 / d.view.scale))

  // ---- pointers ----
  const fingers = new Map()
  let pinch = null
  function listen(root) {
    const canvas = d.el.map
    const spot = e => {
      const box = root.getBoundingClientRect()
      return { x: e.clientX - box.left, y: e.clientY - box.top }
    }
    canvas.addEventListener('pointerdown', e => {
      e.preventDefault()
      if (document.activeElement !== document.body) document.activeElement?.blur()
      const p = spot(e)
      fingers.set(e.pointerId, p)
      canvas.setPointerCapture(e.pointerId)
      if (fingers.size === 2) {
        cancel()
        const [a, b] = [...fingers.values()]
        pinch = { far: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      } else if (fingers.size === 1) begin(p, e.pointerType === 'mouse' ? 13 : 24, e.button !== 0)
    })
    canvas.addEventListener('pointermove', e => {
      const p = spot(e)
      if (!fingers.has(e.pointerId)) return hover(p, e)
      fingers.set(e.pointerId, p)
      if (pinch && fingers.size >= 2) {
        const [a, b] = [...fingers.values()]
        const far = Math.hypot(a.x - b.x, a.y - b.y)
        const x = (a.x + b.x) / 2
        const y = (a.y + b.y) / 2
        d.view.x -= (x - pinch.x) / d.view.scale
        d.view.z -= (y - pinch.y) / d.view.scale
        zoom(x, y, far / Math.max(1, pinch.far))
        pinch = { far, x, y }
      } else if (d.drag) dragTo(p)
    })
    const end = e => {
      if (!fingers.delete(e.pointerId)) return
      if (fingers.size < 2) pinch = null
      if (d.drag) {
        if (e.type === 'pointerup') {
          if (drawing()) dragTo(spot(e))
          finish()
        } else cancel()
      }
    }
    canvas.addEventListener('pointerup', end)
    canvas.addEventListener('pointercancel', end)
    canvas.addEventListener('lostpointercapture', end)
    canvas.addEventListener('contextmenu', e => e.preventDefault())
    root.addEventListener(
      'wheel',
      e => {
        if (e.target !== canvas) return
        e.preventDefault()
        const p = spot(e)
        const lines = e.deltaMode === 1 ? 18 : 1
        zoom(p.x, p.y, Math.exp(clamp(-e.deltaY * lines, -240, 240) * (e.ctrlKey ? 0.01 : 0.0016)))
      },
      { passive: false },
    )
    root.addEventListener('click', e => {
      const node = e.target.closest('[data-desk]')
      if (node && !node.disabled) act(node.dataset.desk)
    })
    root.addEventListener('input', slide)
    root.addEventListener('change', slide)
    root.addEventListener('pointerdown', lift)
    d.el.name.addEventListener('input', () => {
      d.name = d.el.name.value
      d.fresh = false
      save()
    })
    d.el.name.addEventListener('blur', () => {
      d.name = nameOf(d.name) || 'Circuit'
      if (d.el.name.value !== d.name) d.el.name.value = d.name
    })
  }
  const roadHit = (p, extra = 0) => {
    const { line } = state()
    const w = world(p)
    const near = nearest(line, w.x, w.z)
    const half = d.info.half[Math.round(near.s / line.step) % line.count]
    return near.off < half + Math.max(0.4, (8 + extra) / d.view.scale) ? near : null
  }
  /** The handle under a finger: { kind, k }, or null. */
  function handle(p, reach) {
    const { sketch, line } = d.now
    const far = q => {
      const s = screen(q)
      return Math.hypot(s.x - p.x, s.y - p.y)
    }
    const best = (list, most) => {
      let k = -1
      for (const [i, q] of list.entries()) {
        const f = far(q)
        if (f < most) [most, k] = [f, i]
      }
      return k
    }
    if (d.tool === 'line' && d.mode === 'move') {
      const k = best(sketch.points, reach)
      if (k >= 0) return { kind: 'point', k }
      if (far(flagAt(line)) < reach + 4) return { kind: 'flag' }
      const b = best(line.bridges, reach)
      if (b >= 0) return { kind: 'bridge', k: line.bridges[b].k }
    }
    if (d.tool === 'items') {
      const { pick } = d
      if (pick?.kind === 'item' && sketch.items[pick.k]) {
        const a = sketch.items[pick.k]
        // The middle of a short element belongs to the element, not to its end.
        const most = Math.min(reach, Math.max(10, (a.length * d.view.scale) / 3))
        if (far(pose(line, metresOf(line, a.u) + a.length)) < most)
          return { kind: 'end', k: pick.k }
      }
      const spots = list =>
        list.map(a => {
          const i = list === sketch.props ? 1 : 0
          return pose(line, metresOf(line, a[i]), a[i + 1])
        })
      const t = best(spots(sketch.props), Math.max(reach * 0.7, d.view.scale * 0.4))
      if (t >= 0) return { kind: 'thing', k: t }
      const b = best(spots(sketch.boosts), Math.max(reach * 0.7, d.view.scale))
      if (b >= 0) return { kind: 'pad', k: b }
    }
    const s = startOf()
    if (far(pose(line, s ? s : line.length - 1.6)) < Math.min(reach, 18)) return { kind: 'rover' }
    if (d.tool === 'items') {
      const on = roadHit(p, reach / 3)
      if (on) {
        const inside = sketch.items
          .map((a, k) => ({ k, a, q: mod(on.s - metresOf(line, a.u), line.length) }))
          .filter(({ a, q }) => q <= a.length)
          // The shorter one lies on top, a chosen one wins.
          .sort((x, y) => (y.k === d.pick?.k) - (x.k === d.pick?.k) || x.a.length - y.a.length)
        if (inside.length) return { kind: 'item', k: inside[0].k }
      }
    }
    return null
  }
  function hover(p, e) {
    if (e.pointerType !== 'mouse') return
    const hit = handle(p, 13)
    const paints = d.tool === 'road' || (d.tool === 'items' && d.thing !== null)
    d.el.map.style.cursor = hit
      ? 'grab'
      : d.tool === 'line' && d.mode === 'draw'
        ? 'crosshair'
        : roadHit(p)
          ? paints
            ? 'crosshair'
            : d.tool === 'height'
              ? 'ns-resize'
              : 'pointer'
          : ''
  }

  const pan = p => {
    const from = { ...d.view }
    return {
      move(q) {
        d.view.x = from.x - (q.x - p.x) / from.scale
        d.view.z = from.z - (q.y - p.y) / from.scale
        moved()
      },
      tap() {
        if (!d.pick) return
        d.pick = null
        tray()
        dirty()
      },
      up() {},
    }
  }
  /** A drag that previews an edit and keeps the last one that worked. */
  const preview = (run, tap) => {
    let last = null
    return {
      move(q) {
        const next = run(q)
        if (!next) return
        if (next.no) {
          complain(next)
          return dirty()
        }
        last = next
        d.wrong = null
        d.preview = next
        if (next.pick !== undefined && d.pick) d.pick = { ...d.pick, k: next.pick }
        refresh()
      },
      up: () => commit(last),
      tap: tap ?? (() => {}),
    }
  }
  const choose = pick => {
    d.pick = pick
    tray()
    dirty()
  }

  function begin(p, reach, other) {
    d.moved = false
    const make = () => {
      if (other) return pan(p)
      const { sketch, line } = d.now
      if (d.tool === 'line' && d.mode === 'draw') return stroke()
      const hit = handle(p, reach)
      const w0 = world(p)
      switch (hit?.kind) {
        case 'point': {
          const q = sketch.points[hit.k]
          return preview(
            to => {
              d.pick = hit
              const w = world(to)
              return edit.movePoint(d.now, hit.k, q.x + w.x - w0.x, q.z + w.z - w0.z)
            },
            () => choose(hit),
          )
        }
        case 'flag':
          return preview(to => {
            const w = world(to)
            return edit.moveStart(d.now, nearest(line, w.x, w.z).s)
          })
        case 'bridge':
          return { ...pan(p), tap: () => commit(edit.swapBridge(d.now, hit.k)) }
        case 'rover':
          return {
            move(to) {
              const w = world(to)
              d.drag.rover = nearest(line, w.x, w.z).s
              dirty()
            },
            up() {
              aim(d.drag.rover)
              refresh()
            },
            tap() {
              d.from = null
              refresh()
            },
          }
        case 'end': {
          const s = metresOf(line, sketch.items[hit.k].u)
          return preview(
            to => {
              const w = world(to)
              const long = mod(nearest(line, w.x, w.z, pose(line, s)).s - s, line.length)
              return edit.stretchItem(d.now, hit.k, long > line.length / 2 ? 1 : long)
            },
            () => choose({ kind: 'item', k: hit.k }),
          )
        }
        case 'item': {
          const a = sketch.items[hit.k]
          const s = metresOf(line, a.u)
          const g = nearest(line, w0.x, w0.z, pose(line, s))
          let way = pose(line, g.s)
          return preview(
            to => {
              const w = world(to)
              const q = nearest(line, w.x, w.z, way)
              way = pose(line, q.s)
              if (d.pick?.kind !== 'item') d.pick = hit
              const by = mod(q.s - g.s + line.length / 2, line.length) - line.length / 2
              const side = 'd' in a ? a.d + q.d - g.d : null
              return edit.moveItem(
                d.now,
                hit.k,
                s + by,
                side !== null && Math.abs(side) < 0.25 ? 0 : side,
              )
            },
            () => {
              aim(s - 13)
              choose(hit)
              refresh()
            },
          )
        }
        case 'thing':
        case 'pad': {
          const set = hit.kind === 'pad' ? edit.setPad : edit.setThing
          return preview(
            to => {
              const w = world(to)
              const q = nearest(line, w.x, w.z)
              d.pick = hit
              return set(d.now, hit.k, q.s, q.d)
            },
            () => choose(hit),
          )
        }
      }
      const on = roadHit(p, reach / 3)
      if (!on) return pan(p)
      const come = () => {
        d.pick = null
        aim(on.s)
        tray()
        refresh()
      }
      if (d.tool === 'line') {
        // Pull a new point out of the road.
        return preview(to => {
          const w = world(to)
          const next = edit.addPoint(d.now, on.s, { x: w.x, z: w.z })
          if (!next.no) d.pick = { kind: 'point', k: next.pick }
          return next
        }, come)
      }
      if (d.tool === 'road') return paintFrom(on)
      if (d.tool === 'height') return raise(on, p)
      if (d.tool === 'items' && d.thing !== null) return strew(on)
      return { ...pan(p), tap: come }
    }
    d.drag = make()
    d.drag.at = p
    dirty()
  }
  function dragTo(p) {
    const { at } = d.drag
    if (!d.moved && Math.hypot(p.x - at.x, p.y - at.y) < TAP) return
    d.moved = true
    d.drag.move(p)
  }
  function finish() {
    const { drag } = d
    if (d.moved) drag.up()
    else drag.tap()
    d.drag = null
    d.stroke = null
    dirty()
    if (d.moved && !drawing()) settle()
  }
  function cancel() {
    if (!d?.drag) return
    d.drag = d.stroke = d.preview = d.carry = null
    refresh()
  }

  /** Draw the line by hand: a part from road to road, or all of it. */
  function redrawInk() {
    if (!d) return
    d.draft.caption = plot(d.draft, d.now)
    tray()
    refresh()
  }
  function stroke() {
    d.stroke = []
    const add = p => {
      if (d.stroke.length >= 4000) return
      const w = world(p)
      const last = d.stroke.at(-1)
      if (!last || Math.hypot(w.x - last.x, w.z - last.z) > 2.5 / d.view.scale) d.stroke.push(w)
    }
    const up = () => {
      if (!d.stroke.length) add(d.drag.at)
      const draft = d.draft
      const first = draft.strokes[0]?.[0] ?? d.stroke[0]
      const last = d.stroke.at(-1)
      if (
        !draft.section &&
        (draft.strokes.length >= 2 || d.stroke.length >= 6) &&
        Math.hypot(first.x - last.x, first.z - last.z) * d.view.scale < 19
      ) {
        d.stroke[d.stroke.length - 1] = first
      }
      if (
        draft.strokes.length >= 128 ||
        draft.strokes.reduce((n, a) => n + a.length, 0) + d.stroke.length > 8000
      ) {
        host.notice('Undo a stroke or start a new drawing.')
        return
      }
      draft.strokes.push(d.stroke)
      draft.future = []
      d.stroke = null
      redrawInk()
    }
    return {
      move(p) {
        if (!d.stroke.length) add(d.drag.at)
        add(p)
        dirty()
      },
      up,
      tap: up,
    }
  }
  /** Follow the road with a finger: metres from the first touch, forwards and backwards. */
  function along(on) {
    let last = on.s
    let now = 0
    let low = 0
    let high = 0
    return to => {
      const { line } = d.now
      const w = world(to)
      const q = nearest(line, w.x, w.z, pose(line, last))
      const by = mod(q.s - last + line.length / 2, line.length) - line.length / 2
      if (q.off < 9 && Math.abs(by) < 16) {
        now += by
        last = q.s
        low = Math.min(low, now)
        high = Math.max(high, now)
      }
      return { low, high, now, d: q.d }
    }
  }
  function paintZone(value) {
    const { line } = d.now
    const { from = 0, run = line.length } = d.zone ?? {}
    return edit.paintRoad(d.now, d.brush.what, from, run, value)
  }
  function paintFrom(on) {
    const follow = along(on)
    const apply = (lo, hi) => {
      const radius = d.brush.what === 'width' ? 5 : 3
      d.zone = { from: on.s + lo - radius, run: Math.min(d.now.line.length, hi - lo + 2 * radius) }
      return paintZone(d.brush.value)
    }
    return preview(
      to => {
        const { low, high } = follow(to)
        return apply(low, high)
      },
      () => commit(apply(0, 0)),
    )
  }
  /** Breakable things: a tap puts one, a drag a row of them. */
  function strew(on) {
    const follow = along(on)
    const add = (now, s, off) =>
      d.thing === PAD ? edit.addPad(now, s, off) : edit.addThing(now, d.thing, s, off)
    const gap = d.thing === PAD ? 4 : PROPS[d.thing][2] * 2 + 0.5
    let far = 0
    let row = add(d.now, on.s, on.d)
    return preview(
      to => {
        const { now, d: side } = follow(to)
        while (!row.no && Math.abs(now) - far >= gap) {
          far += gap
          const next = add(row, on.s + Math.sign(now) * far, side)
          if (next.no) return next
          row = next
        }
        return row.no ? row : { sketch: row.sketch, line: row.line }
      },
      () => {
        if (!row.no) d.pick = { kind: d.thing === PAD ? 'pad' : 'thing', k: row.pick }
        if (!commit(row)) {
          d.pick = null
          tray()
        }
      },
    )
  }
  /** Pull the road up or push it down on the map. */
  function raise(on, p) {
    const h = pose(d.now.line, on.s).y
    return preview(
      to => heighten(on.s, h - (to.y - p.y) / 26),
      () => {
        const k = edit.pointAt(d.now, on.s, 8)
        choose(k < 0 ? null : { kind: 'point', k })
      },
    )
  }
  function heighten(s, h) {
    const k = edit.pointAt(d.now, s)
    h = Math.abs(h) < 0.12 ? 0 : clamp(h, 0, LIMITS.top)
    const next =
      k < 0 ? edit.addPoint(d.now, s, { ...pose(d.now.line, s), h }) : edit.lift(d.now, k, h)
    if (!next.no) d.pick = { kind: 'point', k: k < 0 ? next.pick : k }
    return next
  }

  // ---- elements out of the palette ----
  let taken = null
  function lift(e) {
    const card = e.target.closest('[data-type],[data-thing]')
    if (!card || e.button > 0) return
    const box = d.el.root.getBoundingClientRect()
    const start = { x: e.clientX, y: e.clientY }
    const { type, thing: object } = card.dataset
    const mouse = e.pointerType === 'mouse'
    taken = null
    const move = m => {
      if (m.pointerId !== e.pointerId) return
      const p = { x: m.clientX - box.left, y: m.clientY - box.top }
      if (!taken) {
        // A finger that goes sideways scrolls the row, until it leaves the tray.
        const up = start.y - m.clientY
        const over = Math.abs(m.clientX - start.x)
        const out = p.y < d.el.tray.getBoundingClientRect().top - box.top
        if (mouse ? Math.hypot(up, over) < 6 : !out && (up < 14 || over > up * 1.6)) return
        taken = card
        d.carry = card.querySelector('canvas')
        d.drag = preview(to => {
          const w = world(to)
          const q = nearest(d.now.line, w.x, w.z)
          d.drag.where = q.off > 6 ? to : null
          if (q.off > 6) {
            d.preview = null
            d.pick = null
            refresh()
            return null
          }
          const next = type
            ? edit.addItem(d.now, type, q.s, true, Math.abs(q.d) < 0.4 ? 0 : q.d)
            : object === PAD
              ? edit.addPad(d.now, q.s, q.d)
              : edit.addThing(d.now, +object, q.s, q.d)
          if (!next.no)
            d.pick = {
              kind: type ? 'item' : object === PAD ? 'pad' : 'thing',
              k: next.pick,
              fresh: !!type,
            }
          return next
        })
      }
      d.moved = true
      d.drag.move(p)
      dirty()
    }
    const end = m => {
      if (m.pointerId !== e.pointerId) return
      for (const [name, fn] of [
        ['pointermove', move],
        ['pointerup', end],
        ['pointercancel', end],
      ])
        removeEventListener(name, fn)
      if (!taken) return
      const kept = m.type === 'pointerup' ? d.preview : null
      d.drag = d.carry = null
      if (kept) {
        if (type) placed(kept, true)
        else if (!commit(kept)) {
          d.pick = null
          tray()
        }
      } else {
        d.pick = null
        cancelled()
        tray()
      }
      // The click that follows belongs to this drag.
      setTimeout(() => (taken = null), 0)
    }
    const cancelled = () => {
      d.preview = null
      refresh()
    }
    addEventListener('pointermove', move)
    addEventListener('pointerup', end)
    addEventListener('pointercancel', end)
  }
  /**
   * After an element came or changed: choose it, and let Drive start in front of it.
   * A fresh one leaves the palette open for the next; a tap on it opens its sliders.
   */
  function placed(next, fresh = false) {
    if (next.no) return commit(next)
    const item = next.sketch.items[next.pick]
    if (!commit(next, { quiet: true })) return
    d.pick = { kind: 'item', k: d.now.sketch.items.indexOf(item), fresh }
    const s = metresOf(d.now.line, item.u)
    aim(s - 13)
    const p = screen(pose(d.now.line, s + item.length / 2))
    const [top, right, bottom, left] = room()
    if (p.x < left || p.x > d.w - right || p.y < top || p.y > d.h - bottom) {
      const w = pose(d.now.line, s + item.length / 2)
      d.view.x = w.x - (left - right) / 2 / d.view.scale
      d.view.z = w.z - (top - bottom) / 2 / d.view.scale
      moved()
    }
    tray()
    refresh()
  }
  /** Where a tapped element goes: the middle of the view, else behind the start. */
  function wished() {
    const { line, sketch } = d.now
    if (d.fitted) {
      // The longest free piece of the lap.
      const taken = sketch.items
        .map(a => [metresOf(line, a.u), a.length])
        .sort((a, b) => a[0] - b[0])
      let from = 8
      let best = [0, 8]
      for (const [s, long] of [...taken, [line.length - 6, 0]]) {
        if (s - from > best[0]) best = [s - from, from]
        from = Math.max(from, s + long)
      }
      return best[1] + best[0] / 2
    }
    const [top, right, bottom, left] = room()
    const w = world({ x: (left + d.w - right) / 2, y: (top + d.h - bottom) / 2 })
    return nearest(line, w.x, w.z).s
  }

  // ---- the tray ----
  // The tray can move without a tool change (rotation, split view, browser bars).
  function placeDrive() {
    const { el } = d
    const edge = el.tray.hidden ? el.root.querySelector('.desk-tools') : el.tray
    const top = edge.getBoundingClientRect().top - el.root.getBoundingClientRect().top
    el.root.style.setProperty('--tray', Math.round(top) + 'px')
  }
  function fold(closed) {
    const { el } = d
    const button = el.root.querySelector('[data-desk="tray"]')
    el.tray.hidden = closed
    button.setAttribute('aria-expanded', String(!closed))
    button.setAttribute('aria-label', closed ? 'Show tools' : 'Hide tools')
    if (closed) placeDrive()
    else tray()
    if (d.fitted !== false) fit()
    refresh()
  }
  const chip = (act, html, on, more = '') =>
    button(act, html, 'desk-chip' + (on ? ' on' : ''), `aria-pressed="${!!on}" ${more}`)
  const tile = (act, name, on, more = '') =>
    `<button type="button" class="desk-tile ${on ? 'on' : ''}" data-desk="${act}" aria-pressed="${!!on}" ${more}><canvas aria-hidden="true"></canvas><span>${name}</span></button>`
  function tray() {
    const { el, tool } = d
    if (!el) return
    const { sketch } = d.now
    if (d.pick?.kind === 'item' && !sketch.items[d.pick.k]) d.pick = null
    if (d.pick?.kind === 'point' && !sketch.points[d.pick.k]) d.pick = null
    if (
      (d.pick?.kind === 'thing' && !sketch.props[d.pick.k]) ||
      (d.pick?.kind === 'pad' && !sketch.boosts[d.pick.k])
    )
      d.pick = null
    el.root.dataset.tool = tool
    for (const node of el.root.querySelectorAll('.desk-tool')) {
      const on = node.dataset.desk === 'tool:' + tool
      node.classList.toggle('on', on)
      node.setAttribute('aria-pressed', on)
    }
    d.el.root.classList.toggle('sketching', drawing())
    d.el.tip.textContent = tip()
    const html = { line, items, road, height, place }[tool]()
    const at = el.tray.querySelector('.desk-row.wide')?.scrollLeft
    const same = el.tray.dataset.what === what()
    el.tray.dataset.what = what()
    el.tray.innerHTML = html
    if (same && at && el.tray.querySelector('.desk-row.wide'))
      el.tray.querySelector('.desk-row.wide').scrollLeft = at
    placeDrive()
    pictures()
    if (tool === 'height') watchProfile()
    settle()
  }
  const what = () => [d.tool, d.group, d.pick?.kind, !d.pick?.fresh, d.mode, d.brush.what].join()

  function tip() {
    if (drawing())
      return (
        d.draft.caption ||
        (d.draft.section
          ? 'Draw between two spots on the road'
          : 'Draw freely or tap to add points')
      )
    if (d.tool === 'road')
      return d.zone && d.zone.run < d.now.line.length - 0.5
        ? Math.round(d.zone.run) + ' m selected · Change the value or draw again'
        : d.zone
          ? 'Whole lap · Drag to paint a section'
          : 'Drag to paint or tap Whole lap'
    if (d.tool === 'items') {
      if (d.pick?.kind === 'thing' || d.pick?.kind === 'pad')
        return 'Drag to move · Tap away to finish'
      if (d.pick?.kind === 'item') return KINDS[d.now.sketch.items[d.pick.k].type].text
      if (d.thing !== null) return 'Tap the road to place one · Drag to make a row'
      return d.group === 'Things'
        ? 'Choose an object or drag it onto the road'
        : 'Tap to auto-place · Drag for a precise spot'
    }
    if (d.tool === 'height') return 'Lift a point on the map or in the profile'
    if (d.tool === 'place') {
      const prior = shelf.otherWeather(d.record, d.proof.plan)
      return prior ? 'Best in ' + prior.weather + ' · ' + time(prior.time) : ''
    }
    return d.pick
      ? 'Drag to move · Use + to insert a point'
      : 'Drag a point or pull a new one from the road'
  }
  const quick = (act, html, extra = '') => button(act, html, 'desk-chip plus', extra)
  const iconButton = (act, icon, label, extra = '') =>
    button(act, icon, 'desk-key', `aria-label="${label}" title="${label}" ${extra}`)
  const range = (name, key, min, max, step, value, shown) =>
    `<label class="desk-slider"><span>${name}</span><input data-slider="${key}" type="range" min="${min}" max="${max}" step="${step}" value="${value}"><output>${shown}</output></label>`

  function line() {
    const selected = d.pick?.kind === 'point'
    if (drawing()) {
      const { ready, smooth, section } = d.draft
      return `<div class="desk-row sketch-commands">${iconButton('mode:move', ICONS.close, 'Leave drawing')}
         ${chip('inking:lap', 'New lap', !section)}${chip('inking:section', 'Redraw part', section)}
         <i class="desk-gap"></i>${quick('use-ink', section ? 'Apply' : 'Close loop', ready ? '' : 'disabled')}</div>
         <div class="desk-row sketch-assist">${section ? '<small>Start and finish on the road</small>' : `<small>Smoothing</small>${chip('soft:0', 'Light', !smooth)}${chip('soft:10', 'Medium', smooth === 10)}${chip('soft:36', 'Strong', smooth === 36)}`}
           <i class="desk-gap"></i>${iconButton('clear-ink', ICONS.bin, 'Clear drawing', d.draft.strokes.length ? '' : 'disabled')}</div>`
    }
    if (selected) {
      const { k } = d.pick,
        p = d.now.sketch.points[k]
      return `<div class="desk-row"><h2>Point ${k + 1}</h2>
         ${iconButton('point-next', svg('M5 12h14M12 5v14'), 'Add a point after this one')}
         ${chip('point-soft', 'Smooth', false)}<i class="desk-gap"></i>
         ${iconButton('drop', ICONS.bin, 'Delete point')}${iconButton('done', ICONS.close, 'Close')}</div>
         <div class="desk-row point-readout"><b>${p.x.toFixed(2)} X</b><b>${p.z.toFixed(2)} Z</b>
         ${range('Height', 'point-h', 0, LIMITS.top, 0.1, p.h, p.h.toFixed(1) + ' m')}</div>`
    }
    return `<div class="desk-row line-commands">
        ${chip('mode:move', 'Points', true)}
        ${chip('mode:draw', 'Draw', false)}
        ${button('import', fileIcon + '<span>Import</span>', 'desk-chip from-file')}
        <i class="desk-gap"></i>
        ${iconButton('auto-start', ICONS.flag, 'Find a good starting line')}
        ${iconButton('turn', ICONS.turn, 'Reverse direction')}
      </div>
      <div class="desk-row wide scroll">${SHAPES.map((s, k) => tile('shape:' + k, s.name, false, `data-shape="${k}"`)).join('')}</div>`
  }

  function items() {
    if (d.pick?.kind === 'item' && !d.pick.fresh) return panel(d.now.sketch.items[d.pick.k])
    const pick = d.pick
    if (pick?.kind === 'thing' || pick?.kind === 'pad') {
      const prop = pick.kind === 'thing'
      const [type, , , angle = 0, size = 1] = prop ? d.now.sketch.props[pick.k] : []
      return `<div class="desk-row">
        <h2>${prop ? PROPS[type][1] : 'Turbo pad'}</h2><i class="desk-gap"></i>
        ${prop ? iconButton('spin', ICONS.turn, 'Rotate 90 degrees') : ''}
        ${iconButton('mirror', ICONS.flip, 'Move to the opposite side')}
        ${prop ? iconButton('another', ICONS.copy, 'Duplicate') : ''}
        ${iconButton('drop', ICONS.bin, 'Delete')}
        ${iconButton('done', ICONS.close, 'Close')}</div>
        ${
          prop
            ? `<div class="desk-form">${range('Turn', 'angle', -180, 180, 5, angle, angle + '°')}
          ${range('Size', 'size', 60, 160, 10, Math.round(size * 100), Math.round(size * 100) + '%')}</div>`
            : ''
        }`
    }
    const list =
      d.group === 'Things'
        ? [
            tile('thing:pad', 'Turbo pad', d.thing === PAD, `data-thing="pad"`),
            ...PROPS.map(([, name], k) =>
              tile('thing:' + k, name, d.thing === k, `data-thing="${k}"`),
            ),
          ]
        : Object.entries(KINDS)
            .filter(([, k]) => k.group === d.group)
            .map(([type, k]) => tile('add:' + type, k.label, false, `data-type="${type}"`))
    return `<div class="desk-row"><span class="desk-catalog-open">${button('catalog', svg('M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z') + ' All', 'desk-chip')}</span><div class="desk-row scroll">${GROUPS.map(([id, name]) => chip('group:' + id, name, d.group === id)).join('')}</div></div>
      <div class="desk-row wide scroll">${list.join('')}</div>`
  }
  const swatches = (key, now) =>
    `<div class="desk-swatches">${KINDS.patch.params.ground.pick
      .map(
        ([code, name]) =>
          `<button type="button" class="desk-swatch ${code === now ? 'on' : ''}" data-desk="${key}:${code}" aria-pressed="${code === now}" aria-label="${name}" style="--c:${GROUND[code][0]};--m:${GROUND[code][1]}"></button>`,
      )
      .join('')}</div>`
  const show2 = (value, unit, key) =>
    key === 'width' && value === 0
      ? 'Full'
      : unit === '%'
        ? Math.round(value * 100) + ' %'
        : +value.toFixed(2) + (unit ? ' ' + unit : '')
  function panel(item) {
    const kind = KINDS[item.type]
    const show = SHOWN[item.type]
    const rows = [...show.rows, ...(show.wide ? [['width', 'Width', 'm']] : [])].map(
      ([key, name, unit]) => {
        const [least, most, by] = kind.params[key]
        return `<label class="desk-slider"><span>${name}</span><input type="range" min="${least}" max="${most}" step="${by}" value="${item[key]}" data-key="${key}" data-unit="${unit}"><output>${show2(item[key], unit, key)}</output></label>`
      },
    )
    const turns = show.side || show.sides || ('d' in item && item.type !== 'pillar')
    return `<div class="desk-row"><h2>${kind.label}</h2><i class="desk-gap"></i>
        ${turns ? button('flip', ICONS.flip + '<span>Flip</span>', 'desk-key') : ''}
        ${button('copy', ICONS.copy + '<span>Copy</span>', 'desk-key')}
        ${button('drop', ICONS.bin + '<span>Delete</span>', 'desk-key')}
        ${button('done', ICONS.close, 'desk-key', 'aria-label="Close"')}</div>
      <div class="desk-form scroll">${rows.join('')}
        ${show.ground ? swatches('ground', item.ground) : ''}
        ${show.sides ? `<div class="desk-pair"><span>Left</span>${swatches('left', item.left)}</div><div class="desk-pair"><span>Right</span>${swatches('right', item.right)}</div>` : ''}</div>`
  }
  function road() {
    const { what, value } = d.brush
    const width = what === 'width'
    const top = `<div class="desk-row road-control">
      ${chip('coat:width', 'Width', width)}${chip('coat:ground', 'Surface', !width)}
      <i class="desk-gap"></i>${quick('all-road', 'Whole lap')}</div>`
    if (width)
      return (
        top +
        `<div class="desk-row road-width">
      ${range('Width', 'width', 4, 10, 0.2, value * 2, (2 * value).toFixed(1) + ' m')}
      <div class="desk-row">${WIDTHS.map(([half]) => chip('brush:width:' + half, half * 2 + ' m', value === half)).join('')}</div>
    </div>`
      )
    return (
      top +
      `<div class="desk-row wide scroll">${KINDS.patch.params.ground.pick.map(([code, name]) => tile('brush:ground:' + code, name, value === code, `data-ground="${code}"`)).join('')}</div>`
    )
  }
  function height() {
    return `<div class="desk-row slim"><canvas class="desk-profile" aria-label="Heights along the lap"></canvas>${button('flat', ICONS.flat + '<span>Flat</span>', 'desk-key')}</div>`
  }
  function place() {
    const { sketch } = d.now
    return `<div class="desk-row wide scroll">${PLACES.map(
      (p, k) =>
        `<button type="button" class="desk-photo ${sketch.place === k ? 'on' : ''}" data-desk="place:${k}" aria-pressed="${sketch.place === k}"><img loading="lazy" alt="" src="${host.asset(host.shot(p.shot))}"><span>${p.name}</span></button>`,
    ).join('')}</div>
      <div class="desk-row scroll">${TIMES.map((t, k) => chip('time:' + k, t.name, sketch.time === k)).join('')}</div>
      <div class="desk-row scroll">${SKIES.map((t, k) => chip('sky:' + k, t.name, sketch.sky === k)).join('')}</div>`
  }
  /** Small drawings on the tiles. */
  function pictures(area = d.el.tray) {
    const ratio = Math.min(2, devicePixelRatio || 1)
    const { region } = PLACES[d.now.sketch.place]
    const ground = [0, 3, 4, 5, 0][region]
    for (const node of area.querySelectorAll('.desk-tile')) {
      const canvas = node.querySelector('canvas')
      const w = canvas.clientWidth || 84
      const h = canvas.clientHeight || 44
      const { type, thing: what, shape, ground: code, width } = node.dataset
      if (shape !== undefined) outlineOf(canvas, SHAPES[shape].line, w, h, ratio)
      else if (type)
        sampleOf(canvas, element(type, d.now.line, 10, d.now.sketch), w, h, ratio, { ground })
      else if (code !== undefined) sampleOf(canvas, null, w, h, ratio, { ground: +code })
      else if (width) sampleOf(canvas, null, w, h, ratio, { width: +width, ground })
      else if (what) thumbnail(canvas, what === PAD ? PAD : PROPS[what][0], w, h, ratio)
    }
  }
  function catalog() {
    const box = document.createElement('dialog')
    box.className = 'desk-catalog'
    box.setAttribute('aria-label', 'Objects and road elements')
    const section = (name, cards) => `<section><h3>${name}</h3><div>${cards}</div></section>`
    const group = (name, types) =>
      section(
        name,
        types
          .map(id =>
            id === PAD
              ? tile('thing:pad', 'Turbo pad', d.thing === PAD, 'data-thing="pad"')
              : tile('thing:' + id, PROPS[id][1], d.thing === id, `data-thing="${id}"`),
          )
          .join(''),
      )
    box.innerHTML = `<header><h2>Objects</h2>
       <input type="search" placeholder="Find an object" aria-label="Find an object" maxlength="32" autocomplete="off">
       ${iconButton('dismiss', ICONS.close, 'Close')}</header><div class="desk-library">
       ${group('Trackside', [PAD, 0, 1, 2, 7, 22, 11, 16, 17, 15])}
       ${group('Cargo', [3, 4, 5, 6, 10, 12, 13])}
       ${group('Nature', [8, 9, 14, 18, 19, 20, 21])}
       ${GROUPS.slice(1)
         .map(([id, label]) =>
           section(
             label,
             Object.entries(KINDS)
               .filter(([, item]) => item.group === id)
               .map(([type, item]) =>
                 tile(
                   'add:' + type,
                   item.label,
                   false,
                   `data-type="${type}" title="${esc(item.text)}"`,
                 ),
               )
               .join(''),
           ),
         )
         .join('')}
       <p hidden>No matching objects</p></div>`
    const close = () => {
      box.close()
      box.remove()
    }
    box.addEventListener('click', e => {
      e.stopPropagation()
      const card = e.target.closest('[data-desk]')
      if (!card) return
      const action = card.dataset.desk
      close()
      if (action === 'dismiss') return
      d.pick = null
      d.thing = null
      d.group = card.dataset.type ? KINDS[card.dataset.type].group : 'Things'
      act(action)
      d.el.tray
        .querySelector('.desk-tile.on')
        ?.scrollIntoView({ block: 'nearest', inline: 'center' })
    })
    box.querySelector('input').addEventListener('input', e => {
      const word = e.target.value.toLowerCase().trim()
      let count = 0
      for (const group of box.querySelectorAll('section')) {
        const name = group.querySelector('h3').textContent.toLowerCase()
        let shown = 0
        for (const card of group.querySelectorAll('.desk-tile')) {
          card.hidden = !(name + ' ' + card.textContent.toLowerCase()).includes(word)
          if (!card.hidden) shown++
        }
        group.hidden = shown === 0
        count += shown
      }
      box.querySelector('p').hidden = count > 0
    })
    box.addEventListener('cancel', e => {
      e.preventDefault()
      close()
    })
    box.addEventListener('keydown', e => e.stopPropagation())
    ui.append(box)
    box.querySelector('button').autofocus = true
    box.showModal()
    pictures(box)
  }
  function outlineOf(canvas, line, w, h, ratio) {
    canvas.width = w * ratio
    canvas.height = h * ratio
    const ctx = canvas.getContext('2d')
    const xs = line.map(p => p.x)
    const zs = line.map(p => p.z)
    const [a, b, c, e] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]
    const k = Math.min((w - 14) / (b - a), (h - 14) / (e - c))
    ctx.setTransform(ratio, 0, 0, ratio, (ratio * w) / 2, (ratio * h) / 2)
    ctx.beginPath()
    for (const p of line) ctx.lineTo((p.x - (a + b) / 2) * k, (p.z - (c + e) / 2) * k)
    ctx.closePath()
    ctx.lineJoin = 'round'
    ctx.strokeStyle = PAPER
    ctx.lineWidth = 5
    ctx.stroke()
    ctx.strokeStyle = GROUND[0][0]
    ctx.lineWidth = 2.6
    ctx.stroke()
  }

  // ---- the side view ----
  const TOP = LIMITS.top + 0.6
  function profile() {
    const canvas = d.el?.tray.querySelector('.desk-profile')
    if (!canvas) return
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    const ratio = d.ratio
    if (canvas.width !== Math.round(w * ratio)) canvas.width = Math.round(w * ratio)
    if (canvas.height !== Math.round(h * ratio)) canvas.height = Math.round(h * ratio)
    const ctx = canvas.getContext('2d')
    const { sketch, line } = state()
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.clearRect(0, 0, w, h)
    const X = s => (s / line.length) * w
    const Y = v => h - 9 - (v / TOP) * (h - 18)
    ctx.strokeStyle = '#fffdf226'
    ctx.lineWidth = 1
    for (let v = 0; v <= 6; v += 2) {
      ctx.beginPath()
      ctx.moveTo(0, Y(v))
      ctx.lineTo(w, Y(v))
      ctx.stroke()
    }
    ctx.beginPath()
    ctx.moveTo(0, h)
    for (let i = 0; i <= line.count; i++) ctx.lineTo(X(i * line.step), Y(line.y[i % line.count]))
    ctx.lineTo(w, h)
    ctx.fillStyle = '#fffdf233'
    ctx.fill()
    // Colours of the ground on the edge, red where it is as steep as it can be.
    for (let i = 0; i < line.count; i += 1) {
      const a = line.y[i]
      const b = line.y[(i + 1) % line.count]
      const steep = Math.abs(b - a) / line.step > LIMITS.slope * 0.9
      ctx.beginPath()
      ctx.moveTo(X(i * line.step), Y(a))
      ctx.lineTo(X((i + 1) * line.step), Y(b))
      ctx.strokeStyle = steep ? '#ffb020' : PAPER
      ctx.lineWidth = 3
      ctx.stroke()
    }
    for (const k of sketch.points.keys()) {
      const s = metresOf(line, k)
      const on = d.pick?.kind === 'point' && d.pick.k === k
      ctx.beginPath()
      ctx.arc(X(s), Y(pose(line, s).y), on ? 8 : 5, 0, 7)
      ctx.fillStyle = on ? ACID : PAPER
      ctx.fill()
      ctx.strokeStyle = INK
      ctx.lineWidth = 2
      ctx.stroke()
    }
  }
  function watchProfile() {
    const canvas = d.el.tray.querySelector('.desk-profile')
    profile()
    let hold = null
    const read = e => {
      const box = canvas.getBoundingClientRect()
      const { line } = d.now
      return {
        s: clamp((e.clientX - box.left) / box.width, 0, 0.9999) * line.length,
        h: ((box.bottom - 9 - e.clientY) / (box.height - 18)) * TOP,
        x: e.clientX,
        y: e.clientY,
      }
    }
    canvas.addEventListener('pointerdown', e => {
      canvas.setPointerCapture(e.pointerId)
      hold = read(e)
      hold.base = pose(d.now.line, hold.s).y
      const k = edit.pointAt(d.now, hold.s, 8)
      d.pick = k < 0 ? null : { kind: 'point', k }
      profile()
      dirty()
    })
    canvas.addEventListener('pointermove', e => {
      if (!hold) return
      const p = read(e)
      if (!hold.moved && Math.hypot(p.x - hold.x, p.y - hold.y) < 4) return
      hold.moved = true
      const next = heighten(hold.s, hold.base + p.h - hold.h)
      if (next.no) return complain(next)
      hold.next = next
      d.preview = next
      refresh()
    })
    const end = e => {
      if (!hold) return
      const { next } = hold
      hold = null
      if (e.type === 'pointerup' && next) commit(next, { quiet: true })
      else {
        d.preview = null
        refresh()
      }
    }
    canvas.addEventListener('pointerup', end)
    canvas.addEventListener('pointercancel', end)
  }

  // ---- sliders ----
  function slide(e) {
    const { key, unit, slider } = e.target.dataset
    if (slider) {
      const n = +e.target.value
      let label, next
      if (slider === 'width') {
        d.brush.value = d.paint.width = n / 2
        label = n.toFixed(1) + ' m'
        for (const el of d.el.tray.querySelectorAll('[data-desk^="brush:width"]')) {
          const active = Number(el.dataset.desk.split(':')[2]) === n / 2
          el.classList.toggle('on', active)
          el.setAttribute('aria-pressed', String(active))
        }
        if (d.zone) next = paintZone(n / 2)
      } else if (slider === 'point-h' && d.pick?.kind === 'point') {
        label = n.toFixed(1) + ' m'
        next = edit.lift(d.now, d.pick.k, n)
      } else if (d.pick?.kind === 'thing') {
        label = n + (slider === 'angle' ? '°' : '%')
        next = edit.transformThing(
          d.now,
          d.pick.k,
          slider === 'angle' ? { angle: n } : { size: n / 100 },
        )
      }
      if (label) e.target.nextElementSibling.textContent = label
      if (!next) return
      if (e.type === 'input') {
        if (!next.no) {
          d.preview = next
          refresh()
        }
      } else {
        if (!commit(next, { quiet: true })) tray()
      }
      return
    }
    if (!key || d.pick?.kind !== 'item') return
    const value = Number(e.target.value)
    const next = edit.setItem(d.now, d.pick.k, key, value)
    e.target.nextElementSibling.textContent = show2(value, unit, key)
    if (e.type === 'input') {
      if (!next.no) {
        d.preview = next
        refresh()
      }
    } else {
      if (!commit(next, { quiet: true })) tray()
    }
  }

  // ---- commands ----
  function act(all) {
    const [name, a, b] = all.split(':')
    const { now, pick } = d
    const look = more => commit({ ...now, sketch: { ...now.sketch, ...more } })
    switch (name) {
      case 'keep':
        d.fresh = false
        save(true)
        return
      case 'import':
        save(true)
        drives.stop()
        clearTimeout(tester)
        return routeFile(host, {
          shelf,
          current: {
            name: nameOf(d.name) || 'Circuit',
            sketch: d.now.sketch,
            track: d.proof.track,
          },
          onOpen: record => open(record),
          onClose: () => {
            if (shown()) test()
          },
        })
      case 'auto-start': {
        const next = edit.bestStart(now)
        d.from = null
        if (commit(next)) host.notice('Start moved to a clear stretch.')
        return
      }
      case 'point-next': {
        const { line } = now
        const a = metresOf(line, pick.k),
          b = metresOf(line, (pick.k + 1) % line.span)
        const next = edit.addPoint(now, a + mod(b - a, line.length) / 2)
        if (commit(next)) choose({ kind: 'point', k: next.pick })
        return
      }
      case 'point-soft':
        return commit(edit.smoothPoint(now, pick.k))
      case 'inking':
        d.draft.section = a === 'section'
        return redrawInk()
      case 'clear-ink':
        d.draft.future.push(...d.draft.strokes.splice(0).reverse())
        return redrawInk()
      case 'soft':
        d.draft.smooth = Number(a)
        return redrawInk()
      case 'use-ink': {
        const ready = d.draft.ready
        if (!ready) return
        d.mode = 'move'
        if (commit(ready)) {
          d.draft = paper()
          d.from = null
          fit()
          refresh()
        } else d.mode = 'draw'
        return
      }
      case 'catalog':
        return catalog()
      case 'another': {
        const next = edit.copyThing(now, pick.k)
        if (commit(next)) choose({ kind: 'thing', k: next.pick })
        return
      }
      case 'spin':
        return commit(
          edit.transformThing(now, pick.k, { angle: (now.sketch.props[pick.k][3] ?? 0) + 90 }),
        )
      case 'mirror': {
        if (pick.kind === 'thing')
          return commit(edit.transformThing(now, pick.k, { side: -now.sketch.props[pick.k][2] }))
        const [u, side] = now.sketch.boosts[pick.k]
        return commit(edit.setPad(now, pick.k, metresOf(now.line, u), -side))
      }
      case 'close':
        return close()
      case 'undo':
        return step('past', 'future')
      case 'redo':
        return step('future', 'past')
      case 'drive':
        return drive()
      case 'line':
        return drive(0)
      case 'share':
        save(true)
        return pack.editor.share(d.record, { proof: d.proof, drive: () => drive(0) })
      case 'zoom-in':
      case 'zoom-out': {
        const [top, right, bottom, left] = room()
        const x = (d.w + left - right) / 2,
          y = (d.h + top - bottom) / 2
        const { line, sketch } = d.now
        const point = pick?.kind === 'point' ? sketch.points[pick.k] : null
        const prop = pick?.kind === 'thing' ? sketch.props[pick.k] : null
        const target = point ?? (prop && pose(line, metresOf(line, prop[1]), prop[2]))
        if (target && name === 'zoom-in') {
          d.view.x = target.x - (x - d.w / 2) / d.view.scale
          d.view.z = target.z - (y - d.h / 2) / d.view.scale
        }
        const next = name === 'zoom-in' ? 1.55 : 1 / 1.55
        zoom(x, y, next)
        return
      }
      case 'fit':
        return fit()
      case 'tray':
        return fold(!d.el.tray.hidden)
      case 'tool':
        if (a === d.tool) return d.el.tray.hidden ? fold(false) : undefined
        d.tool = a
        d.zone = null
        d.pick = null
        d.thing = null
        d.preview = null
        if (drawing()) redrawInk()
        else if (!d.bot) test()
        if (d.el.tray.hidden) return fold(false)
        return (tray(), refresh())
      case 'mode':
        d.mode = a
        d.pick = null
        d.preview = null
        if (drawing()) {
          drives.stop()
          clearTimeout(tester)
          return redrawInk()
        }
        if (!d.bot) test()
        return (tray(), refresh())
      case 'shape':
        if (commit(edit.drawNew(now.sketch, SHAPES[a].line))) {
          d.from = null
          fit()
        }
        return
      case 'turn':
        return commit(edit.turnRound(now))
      case 'group':
        d.group = a
        d.thing = null
        return tray()
      case 'add':
        if (taken) return
        return placed(edit.addItem(now, a, wished()), true)
      case 'thing':
        if (taken) return
        d.pick = null
        d.thing = d.thing === (a === PAD ? PAD : +a) ? null : a === PAD ? PAD : +a
        return tray()
      case 'done':
        return choose(null)
      case 'drop':
        return drop()
      case 'copy': {
        const next = edit.copyItem(now, pick.k)
        return next.no ? complain(next) : placed(next)
      }
      case 'flip':
        return placed(edit.flipItem(now, pick.k))
      case 'ground':
      case 'left':
      case 'right':
        return placed(edit.setItem(now, pick.k, name, +a))
      case 'coat':
        if (a !== d.brush.what) d.zone = null
        d.brush = { what: a, value: d.paint[a] }
        return (tray(), dirty())
      case 'all-road':
        d.zone = { from: 0, run: now.line.length + 20 }
        if (!commit(paintZone(d.brush.value))) d.zone = null
        return
      case 'brush':
        d.brush = { what: a, value: +b }
        d.paint[a] = +b
        if (d.zone) return commit(paintZone(+b))
        return tray()
      case 'flat':
        return commit(edit.flatten(now))
      case 'place':
        return look({ place: +a })
      case 'time':
        return look({ time: +a })
      case 'sky':
        return look({ sky: +a })
    }
  }
  function drop() {
    const { pick, now } = d
    if (!pick) return
    const fn = { point: 'dropPoint', item: 'dropItem', thing: 'dropThing', pad: 'dropPad' }[
      pick.kind
    ]
    const next = edit[fn](now, pick.k)
    if (next.no) return complain(next)
    d.pick = null
    commit(next)
  }
  function close() {
    save(true)
    drives.stop()
    clearTimeout(tester)
    const { record } = d
    const kept = !d.fresh || shelf.list.includes(record)
    d = null
    pack.editor.home(kept ? record : null)
  }

  addEventListener(
    'keydown',
    e => {
      if (!shown() || e.altKey || ui.querySelector('.route-file,.desk-catalog')) return
      const text = e.target.matches?.('input:not([type="range"])')
      if (text) {
        if (e.key === 'Enter' || e.key === 'Escape') e.target.blur()
        return
      }
      const ctrl = e.ctrlKey || e.metaKey
      const { pick } = d
      const nudge = {
        ArrowLeft: [-0.5, 0],
        ArrowRight: [0.5, 0],
        ArrowUp: [0, -0.2],
        ArrowDown: [0, 0.2],
      }[e.key]
      if (ctrl && e.code === 'KeyZ') act(e.shiftKey ? 'redo' : 'undo')
      else if (ctrl && e.code === 'KeyY') act('redo')
      else if (ctrl) return
      else if (e.key === 'Escape') {
        if (d.drag) cancel()
        else if (drawing()) act('mode:move')
        else if (pick || d.thing !== null) {
          d.thing = null
          choose(null)
        } else return close()
      } else if (e.key === 'Delete' || e.key === 'Backspace') drop()
      else if (e.key === 'Tab' && !e.shiftKey && document.activeElement === document.body) drive()
      else if (/^[1-5]$/.test(e.key)) act('tool:' + TOOLS[e.key - 1][0])
      else if (nudge && ['thing', 'pad'].includes(pick?.kind) && e.target.type !== 'range') {
        const prop = pick.kind === 'thing'
        const row = (prop ? d.now.sketch.props : d.now.sketch.boosts)[pick.k]
        const [u, side] = row.slice(prop ? 1 : 0)
        const updated = (prop ? edit.setThing : edit.setPad)(
          d.now,
          pick.k,
          metresOf(d.now.line, u) + nudge[0],
          side + nudge[1],
        )
        if (commit(updated)) choose({ kind: pick.kind, k: updated.pick })
      } else if (nudge && pick?.kind === 'item' && e.target.type !== 'range') {
        const a = d.now.sketch.items[pick.k]
        const s = metresOf(d.now.line, a.u)
        placed(edit.moveItem(d.now, pick.k, s + nudge[0], 'd' in a ? a.d + nudge[1] : null))
      } else if (nudge && pick?.kind === 'point' && d.tool === 'line') {
        const p = d.now.sketch.points[pick.k]
        const kept = pick
        commit(edit.movePoint(d.now, pick.k, p.x + nudge[0], p.z + nudge[1] * 2.5), { quiet: true })
        d.pick = kept
        dirty()
      } else return
      e.preventDefault()
      e.stopPropagation()
    },
    true,
  )
  addEventListener('resize', () => {
    if (!shown()) return
    size()
    pictures()
    const open = ui.querySelector('.desk-catalog')
    if (open) pictures(open)
  })

  return {
    open,
    get state() {
      return d
    },
  }
}
