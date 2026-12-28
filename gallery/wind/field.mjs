import { surface, clamp } from '../paint.mjs'

const W = 432,
  H = 216
export const stops = [
  '#124ff0',
  '#1683fc',
  '#18d0ee',
  '#108193',
  '#163949',
  '#101e26',
  '#483335',
  '#a94624',
  '#ff6421',
  '#ffb43a',
  '#ffe97f',
]

export function visual(app) {
  const { a, e, g } = app
  const heat = stops.map(s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)))
  for (let i = 0; i < 1025; i++) {
    const u = (i * 10) / 1024,
      k = Math.min(9, Math.floor(u)),
      f = u - k
    const rgb = heat[k].map((n, j) => Math.round(n + f * (heat[k + 1][j] - n)))
    a.ramp[i] = 0xff000000 | rgb[0] | (rgb[1] << 8) | (rgb[2] << 16)
  }
  let image, trail, previous
  function clear() {
    previous = null
    if (trail) trail.clearRect(0, 0, trail.canvas.width, trail.canvas.height)
  }
  function advance(n) {
    const x = a['dust.x'],
      y = a['dust.y']
    if (!previous) previous = [x.slice(), y.slice()]
    previous[0].set(x)
    previous[1].set(y)
    e.advance(n)
    e.trace()
    if (!trail) return
    const ratio = trail.canvas.width / W
    trail.globalCompositeOperation = 'destination-out'
    trail.fillStyle = 'rgba(0,0,0,.18)'
    trail.fillRect(0, 0, trail.canvas.width, trail.canvas.height)
    trail.globalCompositeOperation = 'source-over'
    trail.lineWidth = Math.max(0.9, app.ratio * 0.78)
    trail.lineCap = 'round'
    trail.strokeStyle = 'rgba(223,247,251,.32)'
    trail.beginPath()
    for (let i = 0; i < x.length; i += app.phone ? 4 : 3) {
      const ax = previous[0][i],
        ay = previous[1][i]
      if (Math.abs(x[i] - ax) + Math.abs(y[i] - ay) > 8) continue
      trail.moveTo(ax * ratio, ay * ratio)
      trail.lineTo(x[i] * ratio, y[i] * ratio)
    }
    trail.stroke()
  }
  function colours(fields, view) {
    const rho = fields['flow.rho'],
      fx = fields['flow.x'],
      fy = fields['flow.y']
    const wall = fields['flow.wall'],
      curl = fields['flow.curl']
    const values = a.display
    for (let i = 0; i < values.length; i++) {
      const v =
        view === 0
          ? curl[i] * 50
          : view === 1
            ? (Math.sqrt(fx[i] * fx[i] + fy[i] * fy[i]) - 0.085) / 0.085
            : (rho[i] - 1) * 20
      values[i] = wall[i] ? 0 : clamp(v, -1, 1)
    }
  }
  function contours(wall, z) {
    const values = a.display
    g.beginPath()
    for (let y = 1; y < H - 1; y++)
      for (let x = 1; x < W - 1; x++) {
        const i = y * W + x
        if (wall[i]) continue
        const a = values[i],
          b = values[i + 1],
          c = values[i + W + 1],
          d = values[i + W]
        const lo = Math.min(a, b, c, d),
          hi = Math.max(a, b, c, d)
        if (hi - lo < 0.005) continue
        for (let k = Math.floor((lo + 0.075) / 0.15) * 0.15 + 0.075; k <= hi; k += 0.15) {
          let start = false
          const pt = (sx, sy) => {
            const px = (x + sx + 0.5) * z,
              py = (y + sy + 0.5) * z
            if (start) g.lineTo(px, py)
            else g.moveTo(px, py)
            start = !start
          }
          if (a < k !== b < k) pt((k - a) / (b - a), 0)
          if (b < k !== c < k) pt(1, (k - b) / (c - b))
          if (c < k !== d < k) pt((k - d) / (c - d), 1)
          if (d < k !== a < k) pt(0, (k - a) / (d - a))
        }
      }
    g.lineWidth = 0.85 / app.scale
    g.strokeStyle = '#e2ffff63'
    g.stroke()
  }
  function paint(fields, width, view, cells, live) {
    const z = width / W
    const px = clamp(Math.round((width * app.ratio * app.scale) / 2) * 2, 2, W * 4)
    if (!image || image.canvas.width !== px) image = surface(px, px / 2)
    if (live && (!trail || trail.canvas.width !== px)) trail = surface(px, px / 2)
    colours(fields, view)
    e.rasterize(px, px / 2, cells)
    const bytes = new Uint8ClampedArray(a.raster.buffer, a.raster.byteOffset, px * px * 2)
    image.putImageData(new ImageData(bytes, px, px / 2), 0, 0)
    g.save()
    g.beginPath()
    g.rect(0, 0, width, width / 2)
    g.clip()
    g.imageSmoothingEnabled = false
    g.drawImage(image.canvas, 0, 0, width, width / 2)
    const wall = fields['flow.wall']
    if (!cells) contours(wall, z)
    const tx = fields['stream.x'],
      ty = fields['stream.y'],
      speed = fields['stream.speed']
    g.lineWidth = 0.74 / app.scale
    g.strokeStyle = '#cbe5f64d'
    g.beginPath()
    for (let j = 0; j < 128; j += live ? (app.phone ? 4 : 2) : 4) {
      const offset = j * 223
      for (let i = offset; i < offset + 223 && speed[i] >= 0; i++) {
        if (i === offset) g.moveTo(tx[i] * z, ty[i] * z)
        else g.lineTo(tx[i] * z, ty[i] * z)
      }
    }
    g.stroke()
    if (live && trail) g.drawImage(trail.canvas, 0, 0, width, width / 2)
    // Render the exact selected lattice cells. A newly drawn edge and its
    // simulated obstacle should not disagree by a decorative brush radius.
    for (let pass = 0; pass < 2; pass++) {
      g.beginPath()
      for (let y = 0; y < H; y++) {
        let x = 0
        while (x < W) {
          const index = y * W + x
          if (!wall[index] || a.fixedBody[index] !== pass) {
            x++
            continue
          }
          const first = x++
          while (x < W && wall[y * W + x] && a.fixedBody[y * W + x] === pass) x++
          g.rect(first * z, y * z, (x - first) * z, z + 0.15 / app.scale)
        }
      }
      g.fillStyle = pass ? '#fafaf5' : '#ffd09d'
      g.fill()
    }
    g.restore()
  }
  return { advance, paint, clear }
}
