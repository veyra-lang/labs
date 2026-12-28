// Generic Canvas commands emitted by pilot-art.vey. Keep the two island
// strips in a small raster cache. The moving marks are always vector paths.
import { instantiate } from '../../src/index.mjs'

const colours = new Map()
function paint(code) {
  if (!colours.has(code)) colours.set(code, '#' + code.toString(16).padStart(6, '0'))
  return colours.get(code)
}

export function paperArt(bytes) {
  const { exports: art, arrays } = instantiate(bytes)
  const column = key => arrays['ink.' + key]
  const kind = column('kind'),
    inside = column('inside'),
    edge = column('edge'),
    weight = column('weight')
  const ax = column('ax'),
    ay = column('ay'),
    bx = column('bx'),
    by = column('by')
  const cx = column('cx'),
    cy = column('cy'),
    dx = column('dx'),
    dy = column('dy')
  const strips = []
  function draw(g, total) {
    if (art.clipped.value) throw Error('The flight scene exceeded its drawing budget.')
    g.save()
    g.lineJoin = g.lineCap = 'round'
    for (let i = 0; i < total; i++) {
      const k = kind[i]
      if (k === 5) {
        g.font = '800 ' + bx[i] + 'px Manrope, sans-serif'
        g.textAlign = 'center'
        g.textBaseline = 'middle'
        g.fillStyle = paint(inside[i])
        g.fillText(String(by[i]), ax[i], ay[i])
        continue
      }
      if (k === 6) {
        g.drawImage(strips[inside[i]], ax[i], ay[i], bx[i], by[i])
        continue
      }
      if (k === 7) {
        g.beginPath()
        g.moveTo(ax[i], ay[i])
        g.lineWidth = weight[i]
        g.strokeStyle = paint(edge[i])
        if (bx[i]) g.setLineDash([bx[i], bx[i]])
        continue
      }
      if (k === 8) {
        g.lineTo(ax[i], ay[i])
        continue
      }
      if (k === 9) {
        g.stroke()
        g.setLineDash([])
        continue
      }
      g.beginPath()
      if (k === 4) g.ellipse(ax[i], ay[i], bx[i], by[i], 0, cx[i], cy[i])
      else {
        g.moveTo(ax[i], ay[i])
        g.lineTo(bx[i], by[i])
        if (k > 1) {
          g.lineTo(cx[i], cy[i])
          if (k === 3) g.lineTo(dx[i], dy[i])
          g.closePath()
        }
      }
      if (inside[i]) {
        g.fillStyle = paint(inside[i])
        g.fill()
      }
      if (edge[i]) {
        g.strokeStyle = paint(edge[i])
        g.lineWidth = weight[i]
        g.stroke()
      }
    }
    g.restore()
  }

  const height = art.pageHeight.value
  const scene = document.getElementById('pilot-view')
  const g = scene.getContext('2d')
  let width = 0,
    cacheKey = '',
    density = 1
  function cache(route) {
    const raster = Math.min(1.75, Math.max(1, density))
    const key = route + '-' + raster
    if (cacheKey === key) return
    const h = height - art.stripTop.value
    for (let i = 0; i < 2; i++) {
      const sheet = (strips[i] ??= document.createElement('canvas'))
      sheet.width = Math.ceil(art.stripWidth.value * raster)
      sheet.height = Math.ceil(h * raster)
      const context = sheet.getContext('2d')
      context.scale(sheet.width / art.stripWidth.value, sheet.height / h)
      context.translate(0, -art.stripTop.value)
      draw(context, art.landscape(route, i))
    }
    cacheKey = key
  }

  const inputs = Object.keys(arrays).filter(k => k.startsWith('gate.') || k.startsWith('flight.'))
  return {
    banner(g, t) {
      draw(g, art.banner(t))
    },
    resize() {
      if (!scene.clientWidth || !scene.clientHeight) return
      const ratio = Math.min(2.5, Math.max(scene.clientWidth < 520 ? 2 : 1, devicePixelRatio))
      scene.width = Math.round(scene.clientWidth * ratio)
      scene.height = Math.round(scene.clientHeight * ratio)
      density = scene.height / height
      width = scene.width / density
      g.setTransform(density, 0, 0, density, 0, 0)
    },
    frame(vm, still) {
      if (!width) return
      const e = vm.exports
      cache(e.course.value)
      for (const field of inputs) arrays[field].set(vm.arrays[field])
      g.clearRect(0, 0, width, height)
      draw(
        g,
        art.paint(
          width,
          e.phase.value,
          e.progress.value,
          e.elapsed.value,
          e.wind.value,
          still,
          e.racing.value,
          scene.clientWidth,
        ),
      )
    },
    release() {
      for (const strip of strips) strip.width = strip.height = 0
      cacheKey = ''
    },
  }
}
