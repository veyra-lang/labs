import { gradient, rect } from '../paint.mjs'
import { centre, span } from './architecture.mjs'
import { id, resolution as tile, stride } from './materials.mjs'

// A smaller ray caster keeps the same generated doors and controls usable
// on machines without WebGL 2. Follow grid boundaries until a closed wall.
export function fallback(app, atlas) {
  const { c, a, get, e } = app
  const g = c.getContext('2d', { alpha: false })
  c.dataset.renderer = 'canvas'
  let depth
  function resize() {
    c.width = Math.min(1080, app.px)
    c.height = Math.round((app.py * c.width) / app.px)
    depth = new Float32Array(c.width)
  }
  function draw(view) {
    const w = c.width,
      h = c.height,
      n = get('size'),
      eye = view.height
    const chase = get('budget') > 0
    const focal =
      h / (2 * Math.tan((Math.min(96, Math.max(63, 74 / Math.pow(w / h, 0.27))) * Math.PI) / 360))
    const horizon = h * 0.5 + Math.tan(view.pitch) * focal
    rect(g, 0, 0, w, h, gradient(g, 0, 0, 0, h, '#dbd5ac', '#726344', '#514323', '#9f8658'))
    const co = Math.cos(view.yaw),
      si = Math.sin(view.yaw)
    const x = view.x / span + 0.5,
      z = view.z / span + 0.5
    for (let i = 0; i < w; i++) {
      const lateral = (i - w / 2) / focal
      const dx = si + co * lateral,
        dz = -co + si * lateral
      let col = Math.floor(x),
        row = Math.floor(z),
        distance = 0,
        kind = id.wall,
        offset = 0
      for (let j = 0; j < 2 * n; j++) {
        const sx = dx > 0 ? 1 : -1,
          sz = dz > 0 ? 1 : -1
        const hitX = dx === 0 ? Infinity : (col + (sx > 0 ? 1 : 0) - x) / dx
        const hitZ = dz === 0 ? Infinity : (row + (sz > 0 ? 1 : 0) - z) / dz
        const across = hitX < hitZ
        const d = across ? (dx > 0 ? 1 : 3) : dz > 0 ? 2 : 0
        distance = across ? hitX : hitZ
        const room = row * n + col
        const wall = !(a['cell.links'][room] & (1 << d))
        const dropout = !wall && chase && e.burned(room + (across ? sx : sz * n))
        if (wall || dropout) {
          offset = across ? z + distance * dz : x + distance * dx
          offset -= Math.floor(offset)
          if (d === 2 || d === 3) offset = 1 - offset
          if (dropout) kind = id.static
          else if (room === get('home') && d === 2) {
            kind = id.door
          } else if (a['cell.note'][room]) kind = id.marker
          break
        }
        if (across) col += sx
        else row += sz
      }
      const d = Math.max(0.08, distance * span)
      depth[i] = d
      const top = horizon - ((2.74 - eye) * focal) / d,
        bottom = horizon + (eye * focal) / d
      const strip = Math.min(255, Math.floor(offset * tile))
      g.drawImage(atlas, strip, 0, 1, tile, i, top, 1, bottom - top)
      if (kind !== id.wall)
        g.drawImage(
          atlas,
          (kind % stride) * tile + strip,
          Math.floor(kind / stride) * tile,
          1,
          tile,
          i,
          top,
          1,
          bottom - top,
        )
      g.fillStyle = 'rgba(35,25,11,' + Math.min(0.8, 0.025 * d) + ')'
      g.fillRect(i, top, 1, bottom - top)
      g.fillStyle = '#322811'
      g.fillRect(i, bottom - (bottom - top) * 0.05, 1, (bottom - top) * 0.05)
    }
    if (chase) rect(g, 0, 0, w, h, '#00477436')
    for (let i = 0; i < (chase ? 4 : 3); i++) {
      const room = i === 3 ? get('gold') : a.reels[i]
      const tape =
        i === 3 ? (get('goldAt') < 0 && room >= 0 && !e.burned(room) ? 4 : 0) : a['cell.tape'][room]
      if (!tape) continue
      const [rx, rz] = centre(room, n)
      const dist = (rx - view.x) * si - (rz - view.z) * co
      if (dist < 0.07) continue
      const px = Math.floor(w / 2 + (((rx - view.x) * co + (rz - view.z) * si) * focal) / dist)
      if (px < 0 || px >= w || depth[px] < dist) continue
      const s = focal / dist,
        k = tape === 4 ? id.master : id.cassette + tape - 1
      rect(g, px - s * 0.05, horizon + s * 0.21, s * 0.1, s * 1.3, '#51311d')
      rect(g, px - s * 0.37, horizon + s * 0.34, s * 0.74, s * 0.07, '#ffec93')
      g.drawImage(
        atlas,
        (k % stride) * tile,
        Math.floor(k / stride) * tile,
        tile,
        tile,
        px - s * 0.34,
        horizon - s * 0.13,
        s * 0.68,
        s * 0.46,
      )
    }
    if (view.vhs)
      for (let y = 0; y < h; y += 3) {
        g.fillStyle = '#100b081a'
        g.fillRect(0, y, w, 1)
      }
  }
  resize()
  return { draw, resize, ink() {}, signal() {}, rebuild() {} }
}
