// Work on the pixels of a sticker: cutting out, the white edge, trimming.

export function sheetOf(w, h = w) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}
export function copyOf(canvas) {
  const c = sheetOf(canvas.width, canvas.height)
  c.getContext('2d').drawImage(canvas, 0, 0)
  return c
}

/**
 * Clears everything that looks like the places in `seeds` and hangs together
 * with them. Works on the pixels of an ImageData; `reach` 0..1 is how
 * different a colour may be. Returns how many pixels went.
 */
export function clearLike({ data, width, height }, seeds, reach) {
  const gone = new Uint8Array(width * height)
  const most = (reach * 442) ** 2 // 442 lies between black and white
  let count = 0
  for (const [sx, sy] of seeds) {
    const [x0, y0] = [Math.floor(sx), Math.floor(sy)]
    if (x0 < 0 || y0 < 0 || x0 >= width || y0 >= height) continue
    const first = y0 * width + x0
    if (gone[first] || data[first * 4 + 3] < 8) continue
    const [r, g, b] = [data[first * 4], data[first * 4 + 1], data[first * 4 + 2]]
    const like = i => {
      if (gone[i]) return false
      const k = i * 4
      if (data[k + 3] < 8) return true
      const [dr, dg, db] = [data[k] - r, data[k + 1] - g, data[k + 2] - b]
      return dr * dr * 0.8 + dg * dg * 1.4 + db * db * 0.8 <= most
    }
    const todo = [first]
    gone[first] = 1
    while (todo.length) {
      const i = todo.pop()
      count++
      const x = i % width
      const next = [x > 0 && i - 1, x < width - 1 && i + 1, i >= width && i - width, i + width]
      for (const n of next)
        if (n !== false && n < gone.length && like(n)) {
          gone[n] = 1
          todo.push(n)
        }
    }
  }
  // The pixels at the edge of the cut fade, so that no steps are seen.
  for (let i = 0; i < gone.length; i++) {
    if (gone[i]) {
      data[i * 4 + 3] = 0
      continue
    }
    const x = i % width
    let near = 0
    if (x > 0 && gone[i - 1]) near++
    if (x < width - 1 && gone[i + 1]) near++
    if (gone[i - width]) near++
    if (gone[i + width]) near++
    if (near) data[i * 4 + 3] *= 1 - near * 0.2
  }
  return count
}

/** The smallest box that holds everything visible: [x, y, w, h], or null. */
export function visible({ data, width, height }, least = 6) {
  let [x0, y0, x1, y1] = [width, height, -1, -1]
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (data[(y * width + x) * 4 + 3] > least) {
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        if (y > y1) y1 = y
      }
  return x1 < 0 ? null : [x0, y0, x1 - x0 + 1, y1 - y0 + 1]
}
export const pixels = canvas =>
  canvas
    .getContext('2d', { willReadFrequently: true })
    .getImageData(0, 0, canvas.width, canvas.height)

// A round edge in three small steps of eight copies each: smooth at sharp corners as well.
const STEPS = [0.5, 0.31, 0.19]
/** The picture with an edge around it, like a sticker cut from a sheet. */
export function edged(canvas, width, colour) {
  if (!width) return canvas
  const [w, h] = [canvas.width + width * 2, canvas.height + width * 2]
  let flat = sheetOf(w, h)
  let ctx = flat.getContext('2d')
  ctx.drawImage(canvas, width, width)
  ctx.globalCompositeOperation = 'source-in'
  ctx.fillStyle = colour
  ctx.fillRect(0, 0, w, h)
  STEPS.forEach((part, k) => {
    const next = sheetOf(w, h)
    ctx = next.getContext('2d')
    ctx.drawImage(flat, 0, 0)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8 + k / 24) * Math.PI * 2
      ctx.drawImage(flat, Math.cos(a) * width * part, Math.sin(a) * width * part)
    }
    flat = next
  })
  ctx.drawImage(canvas, width, width)
  return flat
}

/** Cut to what is visible, or null when there is nothing. */
export function trimmed(canvas, room = 2) {
  const box = visible(pixels(canvas))
  if (!box) return null
  const [x, y, w, h] = box
  const c = sheetOf(w + room * 2, h + room * 2)
  c.getContext('2d').drawImage(canvas, room - x, room - y)
  return c
}

const star = (n, inner, turn = -Math.PI / 2) => {
  const p = []
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? inner : 1
    const a = turn + (i * Math.PI) / n
    p.push(`${(Math.cos(a) * r).toFixed(3)} ${(Math.sin(a) * r).toFixed(3)}`)
  }
  return 'M' + p.join('L') + 'Z'
}
/** Shapes to draw and to cut with, all in a box from -1 to 1. */
export const SHAPES = {
  circle: ['Circle', 'M-1 0A1 1 0 0 1 1 0A1 1 0 0 1-1 0Z'],
  square: [
    'Square',
    'M-.72-.92H.72Q.92-.92.92-.72V.72Q.92.92.72.92H-.72Q-.92.92-.92.72V-.72Q-.92-.92-.72-.92Z',
  ],
  bar: ['Slanted bar', 'M-.76-.3H1L.76.3H-1Z'],
  triangle: ['Triangle', 'M0-.94L1 .8H-1Z'],
  star: ['Star', star(5, 0.46)],
  burst: ['Burst', star(12, 0.76)],
  heart: [
    'Heart',
    'M0 .92C-.5.5-1 .1-1-.35C-1-.72-.72-.9-.48-.9C-.25-.9-.08-.76 0-.56C.08-.76.25-.9.48-.9C.72-.9 1-.72 1-.35C1 .1.5.5 0 .92Z',
  ],
  bolt: ['Bolt', 'M.18-1L-.66.16H-.06L-.24 1L.66-.24H.06L.5-1Z'],
  arrow: ['Arrow', 'M-1-.28H.14V-.8L1 0L.14.8V.28H-1Z'],
  chevron: ['Chevron', 'M-.9-.9H-.1L.9 0L-.1.9H-.9L.1 0Z'],
  shield: ['Shield', 'M0-1Q.45-.74.84-.74V0Q.84.66 0 1Q-.84.66-.84 0V-.74Q-.45-.74 0-1Z'],
  drop: ['Drop', 'M0-1C.4-.4.7 0 .7.34A.7.66 0 0 1-.7.34C-.7 0-.4-.4 0-1Z'],
  bubble: [
    'Bubble',
    'M-.7-.8H.7Q1-.8 1-.5V.2Q1 .5.7.5H-.1L-.6.95V.5H-.7Q-1 .5-1 .2V-.5Q-1-.8-.7-.8Z',
  ],
  flame: [
    'Flame',
    'M.05-1C.2-.55.72-.3.72.28A.72.7 0 0 1-.72.3C-.72-.02-.5-.2-.4-.5C-.24-.36-.16-.24-.14-.1C.06-.34.12-.66.05-1Z',
  ],
}
export const shapePath = id => new Path2D(SHAPES[id][1])
