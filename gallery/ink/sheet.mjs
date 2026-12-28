import { download, surface } from '../paint.mjs'

const paper = '#fffdf5'
const travelInk = '#c93623'
const previewInk = '#0e6575'

// A single ordered list feeds the pen animation, guide overlay and SVG.
// Distance samples have alternating pen-up and pen-down intervals.
export function sheet(a, get, order, count) {
  const paths = [new Path2D(), new Path2D()]
  const journeys = new Path2D()
  const points = new Int16Array(4 * count)
  const colour = new Uint8Array(count)
  for (let i = 0; i < count; i++) {
    const code = a[order][i]
    const j = Math.abs(code) - 1
    const f = 4 * i
    const x = (points[f] = a[code < 0 ? 'pen.u' : 'pen.x'][j])
    const y = (points[f + 1] = a[code < 0 ? 'pen.v' : 'pen.y'][j])
    const u = (points[f + 2] = a[code < 0 ? 'pen.x' : 'pen.u'][j])
    const v = (points[f + 3] = a[code < 0 ? 'pen.y' : 'pen.v'][j])
    const ink = (colour[i] = a['pen.spot'][j] - 1)
    paths[ink].moveTo(x, y)
    paths[ink].lineTo(u, v)
    if (i > 0) {
      const lastX = points[f - 2],
        lastY = points[f - 1]
      if (lastX !== x || lastY !== y) {
        journeys.moveTo(lastX, lastY)
        journeys.lineTo(x, y)
      }
    }
  }

  function save(palette, width) {
    const layers = [[], []]
    for (let i = 0; i < count; i++) {
      const j = 4 * i
      layers[colour[i]].push(
        'M' + points[j] + ' ' + points[j + 1] + 'L' + points[j + 2] + ' ' + points[j + 3],
      )
    }
    const body = layers
      .map((layer, i) =>
        layer.length ? '<path stroke="' + palette[i] + '" d="' + layer.join('') + '"/>' : '',
      )
      .join('')
    const xml =
      '<svg xmlns="http://www.w3.org/2000/svg" width="150mm" height="150mm" viewBox="0 0 600 600" fill="none" stroke-width="' +
      width +
      '" stroke-linecap="round">' +
      body +
      '</svg>'
    download(xml, 'ink-engine-' + order + '.svg', 'image/svg+xml')
  }

  function faint(g) {
    g.save()
    g.strokeStyle = '#4a4b436b'
    g.lineWidth = 1.5
    for (const path of paths) g.stroke(path)
    g.restore()
  }

  function inspect(g) {
    faint(g)
    g.save()
    g.globalAlpha = 0.7
    g.strokeStyle = order === 'initial' ? travelInk : previewInk
    g.lineWidth = Math.max(1, 670 / g.canvas.width)
    g.stroke(journeys)
    g.restore()
  }

  function ready(g, palette, width) {
    g.lineWidth = width
    g.lineCap = 'round'
    for (const [i, path] of paths.entries()) {
      g.strokeStyle = palette[i]
      g.stroke(path)
    }
  }

  // Keep the completed lines separate from the current, partial movement.
  // Seeking backwards clears this cache, so no future stroke can leak in.
  let inkLayer,
    guideLayer,
    cursor = 0
  function reset() {
    cursor = 0
    inkLayer = guideLayer = null
  }

  function preview(g, palette, width, showTravel, scale) {
    const index = get('current')
    if (index >= count) return { done: count, up: false }
    const up = !!get('lifted')
    const h = 4 * index + (up ? -2 : 0)
    const x = get('tipX'),
      y = get('tipY')
    if (index < cursor || !inkLayer) {
      const size = g.canvas.width
      inkLayer = surface(size, size)
      inkLayer.scale(size / 600, size / 600)
      inkLayer.lineCap = 'round'
      inkLayer.lineWidth = width
      cursor = 0
    }
    for (; cursor < index; cursor++) {
      const j = cursor * 4
      inkLayer.strokeStyle = palette[colour[cursor]]
      inkLayer.beginPath()
      inkLayer.moveTo(points[j], points[j + 1])
      inkLayer.lineTo(points[j + 2], points[j + 3])
      inkLayer.stroke()
    }
    if (showTravel) {
      if (!guideLayer) {
        const size = g.canvas.width
        guideLayer = surface(size, size)
        guideLayer.scale(size / 600, size / 600)
        inspect(guideLayer)
      }
      g.drawImage(guideLayer.canvas, 0, 0, 600, 600)
    }
    g.drawImage(inkLayer.canvas, 0, 0, 600, 600)
    g.save()
    g.lineWidth = up ? 2.3 : width
    g.strokeStyle = up ? travelInk : palette[colour[index]]
    if (up) g.setLineDash([6, 4])
    g.beginPath()
    g.moveTo(points[h], points[h + 1])
    g.lineTo(x, y)
    g.stroke()
    g.setLineDash([])
    const r = 6 / scale
    g.strokeStyle = up ? travelInk : previewInk
    g.lineWidth = 1.7 / scale
    g.fillStyle = paper
    g.beginPath()
    g.arc(x, y, r, 0, Math.PI * 2)
    g.fill()
    g.stroke()
    if (!up) {
      g.fillStyle = palette[colour[index]]
      g.beginPath()
      g.arc(x, y, r * 0.54, 0, Math.PI * 2)
      g.fill()
    }
    g.restore()
    return { done: index, up }
  }

  return { save, reset, ready, inspect, preview, count }
}
