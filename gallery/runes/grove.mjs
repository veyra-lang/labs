// The painted grove, alive: breath, mist, falling lily petals, a moon that
// fills and eyes that answer a spell. Places are pixels of guardian.png.
import { calm, random } from '../juice.mjs'

const wide = 1672,
  tall = 941
export const eyes = [
  [353, 390],
  [514, 389],
]
export const moon = [324, 61, 55]
export const mouth = [440, 555]

function cloud(seed) {
  const c = document.createElement('canvas')
  // Two copies side by side, so one picture covers a whole turn.
  c.width = 1024
  c.height = 160
  const g = c.getContext('2d'),
    r = random(seed)
  for (let i = 0; i < 46; i++) {
    const x = r() * 512,
      y = 62 + r() * 36,
      size = 26 + r() * 34
    for (const dx of [-512, 0, 512, 1024]) {
      const puff = g.createRadialGradient(x + dx, y, 0, x + dx, y, size)
      puff.addColorStop(0, 'rgba(170,214,224,.15)')
      puff.addColorStop(1, 'rgba(190,226,232,0)')
      g.fillStyle = puff
      g.fillRect(x + dx - size, y - size, size * 2, size * 2)
    }
  }
  return c
}
export function grove(app, image) {
  const { g } = app
  const mist = [cloud(3), cloud(8)]
  const r = random(21)
  const petals = Array.from({ length: 34 }, () => [r(), r(), 0.5 + r(), r() * 6.3])
  const flies = Array.from({ length: 30 }, () => [r(), r(), r()])
  let zoom = 1,
    ox = 0,
    oy = 0,
    pan = 0
  // A place on the painting in scene units.
  const at = ([x, y]) => [ox + x * zoom + pan, oy + y * zoom]
  return {
    at,
    get zoom() {
      return zoom
    },
    // glare lights the eyes, full fills the moon and dusk darkens the wood.
    draw(t, { glare = 0, full = 0, dusk = 0, imgH = 0, lean = 0 } = {}) {
      const { w, h, phone } = app,
        still = calm()
      const breath = still ? 0 : Math.sin(t * 0.9)
      pan = pan + (lean - pan) * 0.05
      if (phone) {
        g.fillStyle = '#092433'
        g.fillRect(0, 0, w, h)
        zoom = (w / 941) * (1.035 + breath * 0.006)
        ox = -w * 0.017
        oy = -12 - breath * 2
        g.drawImage(image, 0, 0, 941, 941, ox + pan, oy, 941 * zoom, 941 * zoom * (imgH / w))
        // Below the guardian lies the quiet side of the same painting.
        const low = imgH * 0.86,
          room = h - low,
          crop = Math.min(720, (600 * w) / room)
        g.drawImage(image, 1650 - crop, 330, crop, 600, 0, low, w, room)
        const fade = g.createLinearGradient(0, imgH * 0.55, 0, h)
        const join = (low - imgH * 0.55) / (h - imgH * 0.55)
        fade.addColorStop(0, '#0f334600')
        fade.addColorStop(join * 0.98, '#0f3346')
        fade.addColorStop(Math.min(0.9, join * 1.5), '#0f334640')
        fade.addColorStop(1, '#09243360')
        g.fillStyle = fade
        g.fillRect(0, imgH * 0.55, w, h - imgH * 0.55)
      } else {
        zoom = Math.max(h / tall, w / wide) * (1.022 + breath * 0.005)
        ox = -w * 0.009 - breath * 1.4
        oy = (h - tall * zoom) / 2 - breath
        g.drawImage(image, ox + pan, oy, wide * zoom, tall * zoom)
      }
      if (dusk) {
        g.fillStyle = 'rgba(4,12,26,' + dusk + ')'
        g.fillRect(0, 0, w, h)
      }
      g.save()
      g.globalCompositeOperation = 'lighter'
      const [mx, my] = at(moon),
        mr = moon[2] * zoom
      const halo = g.createRadialGradient(mx, my, mr * 0.6, mx, my, mr * (3 + full * 2.4))
      halo.addColorStop(
        0,
        'rgba(255,240,196,' + (0.26 + full * 0.34 + 0.05 * Math.sin(t * 1.4)) + ')',
      )
      halo.addColorStop(1, 'rgba(255,240,196,0)')
      g.fillStyle = halo
      g.fillRect(mx - mr * 6, my - mr * 6, mr * 12, mr * 12)
      for (const eye of eyes) {
        const [x, y] = at(eye),
          size = (26 + glare * 60) * zoom
        const lamp = g.createRadialGradient(x, y, 1, x, y, size * 1.8)
        const power = 0.34 + 0.16 * Math.sin(t * 1.9) + glare * 0.6
        lamp.addColorStop(0, 'rgba(255,214,96,' + Math.min(1, power) + ')')
        lamp.addColorStop(0.4, 'rgba(255,176,60,' + power * 0.4 + ')')
        lamp.addColorStop(1, 'rgba(255,150,40,0)')
        g.fillStyle = lamp
        g.fillRect(x - size * 2, y - size * 2, size * 4, size * 4)
      }
      g.restore()
      g.save()
      g.globalCompositeOperation = 'screen'
      for (const [k, layer] of mist.entries()) {
        const long = Math.max(w, 900) * (k ? 1.25 : 1),
          high = h * (k ? 0.36 : 0.3)
        const shift = still ? 0 : (t * (k ? 13 : 24)) % long
        const y = phone ? imgH * (k ? 0.62 : 0.76) : h * (k ? 0.52 : 0.7)
        g.globalAlpha = 0.6
        g.drawImage(layer, -shift, y, long * 2, high)
      }
      g.restore()
      if (!still)
        for (const [px, py, near, phase] of petals) {
          const y = ((py + t * 0.034 * near) % 1.08) * h - 12,
            x = (((px - t * 0.016 * near + 0.03 * Math.sin(t * 0.8 + phase)) % 1) + 1) % 1
          g.save()
          g.translate(x * w, y)
          g.rotate(Math.sin(t * 1.3 + phase) * 1.4 + phase)
          g.scale(1, 0.35 + 0.65 * Math.abs(Math.sin(t * 1.1 + phase)))
          g.globalAlpha = 0.85
          g.fillStyle = near > 1 ? '#e2412f' : '#b02a26'
          g.beginPath()
          g.ellipse(0, 0, 5.2 * near, 2.1 * near, 0, 0, 7)
          g.fill()
          g.restore()
        }
      g.save()
      g.globalCompositeOperation = 'lighter'
      for (const [fx, fy, v] of flies) {
        const x = fx * w + 26 * Math.cos(t * (0.3 + v * 0.5) + fy * 40),
          y =
            (phone ? imgH * 0.5 : h * 0.45) + fy * h * 0.5 + 18 * Math.sin(t * (0.4 + v) + fx * 30)
        const shine = Math.max(0, Math.sin(t * (1 + v) + v * 50))
        g.fillStyle = '#ffd97a'
        g.globalAlpha = shine * 0.16
        g.beginPath()
        g.arc(x, y, 9, 0, 7)
        g.fill()
        g.globalAlpha = shine
        g.beginPath()
        g.arc(x, y, 1.7, 0, 7)
        g.fill()
      }
      g.restore()
    },
  }
}
