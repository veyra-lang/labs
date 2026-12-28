import { decodeAsset } from '../assets/index.mjs'
import { caption, clamp, dimensions, finite, tau, vertices } from './geometry.mjs'
import { layer, mix } from './surface.mjs'
import { stone, surf } from './stone.mjs'

const disc = (g, x, y, r) => {
  g.beginPath()
  g.arc(x, y, r, 0, tau)
}
function shape(g, s, w, h, r) {
  g.beginPath()
  if (s.kind === 'disc' || s.kind === 'ring') g.arc(0, 0, r, 0, tau)
  else if (s.kind === 'rect') g.roundRect(-w * 0.5, -h * 0.5, w, h, r)
  else {
    const points = vertices(s)
    for (let i = 0; i < points.length; i += 2)
      g.lineTo(points[i] * w * 0.5, points[i + 1] * h * 0.5)
    g.closePath()
  }
}
function coat(g, c, w, h, finish) {
  const gloss = g.createLinearGradient(-w * 0.14, -h * 0.51, w * 0.14, h * 0.51)
  const stops =
    finish === 'metal'
      ? [
          [0, 0.5],
          [0.09, 0.17],
          [0.24, -0.08],
          [0.43, 0.44],
          [0.48, 0.57],
          [0.52, 0.23],
          [0.76, -0.19],
          [0.94, -0.46],
          [1, 0.26],
        ]
      : finish === 'glass'
        ? [
            [0, 0.46],
            [0.18, 0.13],
            [0.45, -0.08],
            [0.7, -0.48],
            [0.94, 0.04],
            [1, 0.46],
          ]
        : [
            [0, 0.33],
            [0.22, 0.11],
            [0.48, 0.015],
            [0.79, -0.08],
            [0.94, -0.34],
            [1, -0.28],
          ]
  for (const [p, d] of stops) gloss.addColorStop(p, mix(c, d))
  return gloss
}

function pathLine(g, s) {
  if (!(s.width > 0)) return
  const w = s.width,
    color = s.color
  g.save()
  g.beginPath()
  g.moveTo(s.x, s.y)
  g.lineTo(s.x2, s.y2)
  g.lineCap = 'round'
  const draw = (weight, tint, alpha) => {
    g.globalAlpha = s.alpha * alpha
    g.strokeStyle = tint
    g.lineWidth = weight
    g.stroke()
  }
  if (s.glow > 0) {
    for (const [mul, alpha] of [
      [3.3, 0.048],
      [2.25, 0.075],
      [1.27, 0.14],
      [0.48, 0.26],
    ])
      draw(w + s.glow * mul, color, alpha)
  }
  if (s.stroke && s.strokeWidth > 0) draw(w + 2 * s.strokeWidth, s.stroke, 1)
  draw(w, color, 1)
  if (s.finish === 'glow') draw(w * 0.36, mix(color, 0.75), 0.99)
  else if (s.finish !== 'flat') draw(w * 0.32, mix(color, 0.55), 0.68)
  g.restore()
}

function material(g, s, w, h, r, scale) {
  const ring = s.kind === 'ring'
  if (ring && s.strokeWidth <= 0) return
  const c = s.color,
    finish = s.finish
  shape(g, s, w, h, r)
  g.lineJoin = 'round'
  if (s.glow > 0) {
    g.save()
    g.shadowColor = c
    g.shadowBlur = Math.min(128, s.glow * scale)
    if (ring) {
      g.strokeStyle = c
      g.lineWidth = s.strokeWidth
      g.stroke()
    } else {
      g.fillStyle = c
      g.fill('evenodd')
    }
    g.restore()
  }
  if (ring) {
    g.strokeStyle = ['metal', 'glass', 'enamel'].includes(finish) ? coat(g, c, w, h, finish) : c
    g.lineWidth = s.strokeWidth
    g.stroke()
    if (s.stroke) {
      g.strokeStyle = s.stroke
      g.lineWidth = Math.min(s.strokeWidth * 0.25, 1.25)
      g.stroke()
    }
    return
  }
  const dressed = ['glass', 'metal', 'enamel'].includes(finish)
  g.fillStyle = dressed ? coat(g, c, w, h, finish) : c
  g.fill('evenodd')
  const side = Math.min(w, h)
  if (finish === 'stone' && side > 3) {
    stone(g, s, w, h)
    shape(g, s, w, h, r)
  }
  if (dressed && side > 2) {
    g.save()
    g.clip('evenodd')
    g.lineWidth = clamp(side * 0.11, 0.6, 3)
    g.strokeStyle = '#ffffff63'
    g.stroke()
    if (finish === 'glass') {
      const light = g.createRadialGradient(
        w * 0.07,
        h * 0.24,
        0,
        w * 0.07,
        h * 0.24,
        Math.max(w, h) * 0.47,
      )
      light.addColorStop(0, mix(c, 0.53))
      light.addColorStop(0.36, c)
      light.addColorStop(1, c + '00')
      g.globalAlpha *= 0.7
      g.fillStyle = light
      g.fillRect(-w * 0.5, -h * 0.5, w, h)
      g.beginPath()
      g.ellipse(-w * 0.12, -h * 0.23, w * 0.32, h * 0.12, -0.22, 0, tau)
      g.fillStyle = '#ffffff96'
      g.fill()
      disc(g, -w * 0.31, -h * 0.15, side * 0.048)
      g.fillStyle = '#fffffff0'
      g.fill()
      g.beginPath()
      g.moveTo(-w * 0.55, h * 0.09)
      g.lineTo(w * 0.44, -h * 0.53)
      g.lineTo(w * 0.58, -h * 0.53)
      g.lineTo(-w * 0.47, h * 0.13)
      g.fillStyle = '#ffffff67'
      g.fill()
    } else if (finish === 'enamel') {
      g.beginPath()
      g.moveTo(-w * 0.5, -h * 0.46)
      g.lineTo(w * 0.5, -h * 0.46)
      g.lineTo(w * 0.5, h * 0.02)
      g.lineTo(-w * 0.5, -h * 0.07)
      g.fillStyle = '#ffffff30'
      g.fill()
      g.fillStyle = '#152a3a20'
      g.beginPath()
      g.moveTo(-w * 0.5, h * 0.5)
      g.lineTo(w * 0.45, 0)
      g.lineTo(w * 0.5, h * 0.5)
      g.fill()
    } else if (side > 12) {
      g.strokeStyle = '#f8fcff7d'
      g.lineWidth = 0.85
      g.beginPath()
      g.moveTo(-w * 0.48, -h * 0.05)
      g.lineTo(w * 0.48, -h * 0.35)
      g.stroke()
    }
    g.restore()
    shape(g, s, w, h, r)
  }
  if (s.stroke && s.strokeWidth > 0) {
    g.lineJoin = 'round'
    g.strokeStyle = s.stroke
    g.lineWidth = s.strokeWidth
    g.stroke()
  }
  if (finish === 'glow' && s.kind === 'disc') {
    disc(g, 0, 0, r * 0.48)
    g.fillStyle = mix(c, 0.56)
    g.fill()
  }
}

function atlas(canvas) {
  const cache = new Map()
  let pixels = 0
  function key(s, w, h, r, dpr) {
    return [
      s.kind,
      s.sides,
      w,
      h,
      r,
      s.stroke,
      s.strokeWidth,
      s.color,
      s.glow,
      s.finish,
      dpr,
      s.points?.join(','),
    ].join('/')
  }
  function forget(item) {
    pixels -= item.sheet.width * item.sheet.height
    item.sheet.width = item.sheet.height = 0
  }
  function lookup(s, w, h, r, scale) {
    const dpr = clamp(Math.ceil(scale * 2) * 0.5, 1, 6)
    const pad = Math.ceil(s.strokeWidth * 0.5 + s.glow * 2.15 + 1)
    if (scale > 6 || s.strokeWidth > 56 || (w + pad * 2) * (h + pad * 2) * dpr * dpr > 460000)
      return
    const id = key(s, w, h, r, dpr)
    let entry = cache.get(id)
    if (entry) {
      // A pulsing radius creates new keys every tick. Keep static art that
      // is still in use near the tail of the bounded eviction queue.
      cache.delete(id)
      cache.set(id, entry)
    } else {
      const sheet = layer(canvas, (w + 2 * pad) * dpr, (h + 2 * pad) * dpr)
      const g = sheet.getContext('2d')
      g.translate(sheet.width * 0.5, sheet.height * 0.5)
      g.scale(dpr, dpr)
      material(g, s, w, h, r, dpr)
      entry = { sheet, w: sheet.width / dpr, h: sheet.height / dpr }
      pixels += sheet.width * sheet.height
      cache.set(id, entry)
      while (cache.size > 160 || pixels > 6291456) {
        const [first, old] = cache.entries().next().value
        forget(old)
        cache.delete(first)
      }
    }
    return entry
  }
  return {
    lookup,
    dispose() {
      for (const entry of cache.values()) forget(entry)
      cache.clear()
    },
  }
}

export function painting(canvas) {
  const materials = atlas(canvas)
  const sprites = new Map()
  let project,
    built = 0,
    water = false,
    time = 0
  function setProject(next) {
    const used = new Map((next.assets ?? []).map(asset => [asset.id, asset]))
    for (const [id, entry] of sprites) {
      if (used.get(id)?.data === entry.data) continue
      entry.sheet.width = entry.sheet.height = 0
      sprites.delete(id)
    }
    project = next
  }
  function sprite(id) {
    if (!id) return null
    if (sprites.has(id)) return sprites.get(id)
    const asset = project.assets?.find(item => item.id === id)
    if (asset?.kind !== 'png') return null
    const { width, height, pixels } = decodeAsset(asset)
    const sheet = layer(canvas, width, height)
    const g = sheet.getContext('2d')
    const data = g.createImageData(width, height)
    data.data.set(pixels)
    g.putImageData(data, 0, 0)
    const entry = { data: asset.data, sheet, pixels }
    sprites.set(id, entry)
    return entry
  }
  function sample(s, x, y) {
    const info = sprite(s.asset)
    if (!info || x < 0 || y < 0 || x >= 1 || y >= 1) return false
    const { width, height } = info.sheet
    return info.pixels[(Math.floor(x * width) + width * Math.floor(y * height)) * 4 + 3] > 0
  }
  function draw(g, s, unit, language) {
    if (s.alpha <= 0 || (s.kind === 'ring' && !(s.strokeWidth > 0))) return
    if (s.kind === 'line') return pathLine(g, s)
    const { w, h, r } = dimensions(s)
    if (!w || !h) return
    g.save()
    g.translate(s.x, s.y)
    g.globalAlpha = clamp(finite(s.alpha, 1), 0, 1)
    if (s.shadow > 0 && s.kind !== 'text' && s.kind !== 'sprite') {
      g.save()
      g.translate(s.shadow * 0.28, s.shadow)
      if (s.angle) g.rotate(s.angle)
      shape(g, s, w, h, r)
      if (s.kind === 'ring') {
        g.strokeStyle = '#06282c55'
        g.lineWidth = s.strokeWidth
        g.stroke()
      } else {
        g.fillStyle = '#03181f61'
        g.fill('evenodd')
      }
      g.restore()
    }
    if (s.angle) g.rotate(s.angle)
    if (s.kind === 'text') {
      const text = caption(s.text, language, s.value)
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.font = '700 ' + h + 'px system-ui, sans-serif'
      if (s.shadow || s.glow) {
        g.shadowColor = s.glow ? s.color : '#0d141a77'
        g.shadowBlur = Math.min(128, unit * (s.glow || s.shadow))
        g.shadowOffsetY = s.shadow * unit
      }
      if (s.stroke && s.strokeWidth > 0) {
        g.strokeStyle = s.stroke
        g.lineWidth = s.strokeWidth
        g.strokeText(text, 0, 0, w)
      }
      g.fillStyle = s.color
      g.fillText(text, 0, 0, w)
    } else if (s.kind === 'sprite') {
      const image = sprite(s.asset)?.sheet
      if (image) {
        if (s.shadow || s.glow) {
          g.shadowColor = s.glow ? s.color : '#09282e73'
          g.shadowBlur = Math.min(128, unit * (s.glow || s.shadow))
          g.shadowOffsetY = s.shadow * unit
        }
        g.drawImage(image, -w * 0.5, -h * 0.5, w, h)
      }
    } else {
      if (s.finish === 'stone' && water && s.kind !== 'ring') {
        shape(g, s, w, h, r)
        surf(g, time, s.index, Math.min(w, h))
      }
      const cached =
        (s.finish !== 'flat' || s.glow > 0) && built++ < 1024 && materials.lookup(s, w, h, r, unit)
      if (cached) g.drawImage(cached.sheet, -cached.w * 0.5, -cached.h * 0.5, cached.w, cached.h)
      else material(g, s, w, h, r, unit)
    }
    g.restore()
  }
  function dispose() {
    for (const entry of sprites.values()) entry.sheet.width = entry.sheet.height = 0
    sprites.clear()
    materials.dispose()
    project = null
  }
  return {
    setProject,
    dispose,
    draw,
    sample,
    begin(frame, reduced) {
      built = 0
      water = frame.surface === 'water'
      time = reduced ? 0 : frame.time
    },
  }
}
