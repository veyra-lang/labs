// Five kinds of lost spirit: a paper mask over a body of smoke. The mask looks
// at the guardian, so a spirit faces left, or up on a narrow screen.
const tau = Math.PI * 2
export const looks = [
  { name: 'Wisp', smoke: '#4fd6d0', mask: '#f6f1e2', size: 27 },
  { name: 'Fox', smoke: '#ff9a4f', mask: '#fff3e2', size: 25 },
  { name: 'Elder', smoke: '#a68bff', mask: '#eee6d2', size: 37 },
  { name: 'Veiled one', smoke: '#86a9cf', mask: '#dfe6ea', size: 30 },
  { name: 'The Drowned King', smoke: '#ff4f5e', mask: '#f7e9cf', size: 66 },
]
export function spirit(g, kind, x, y, t, { pale = 0, hurt = 0, hidden = false } = {}) {
  const look = looks[kind],
    s = look.size
  g.save()
  g.translate(x, y + Math.sin(t * 2.1 + kind) * s * 0.14)
  g.globalAlpha = 1 - pale
  g.save()
  g.globalCompositeOperation = 'lighter'
  const halo = g.createRadialGradient(0, 0, s * 0.2, 0, 0, s * 2.7)
  halo.addColorStop(0, look.smoke + (hurt > 0 ? 'cc' : '66'))
  halo.addColorStop(1, look.smoke + '00')
  g.fillStyle = halo
  g.fillRect(-s * 2.8, -s * 2.8, s * 5.6, s * 5.6)
  g.restore()
  // The body: three veils of smoke that wave behind the mask.
  for (let k = 0; k < 3; k++) {
    const long = s * (2.9 - k * 0.5) * (kind === 1 ? 1.35 : 1),
      wide = s * (0.95 - k * 0.18)
    const veil = g.createLinearGradient(0, 0, long, long * 0.5)
    veil.addColorStop(0, k === 2 ? '#0b1626ee' : look.smoke + 'c8')
    veil.addColorStop(0.5, k === 2 ? '#0b162688' : look.smoke + '66')
    veil.addColorStop(1, look.smoke + '00')
    g.fillStyle = veil
    g.beginPath()
    g.moveTo(-s * 0.2, -wide)
    for (let i = 1; i <= 6; i++) {
      const f = i / 6
      g.lineTo(
        f * long,
        -wide * (1 - f) + f * long * 0.32 + Math.sin(t * 3.4 - f * 5 + k) * s * 0.22 * f,
      )
    }
    for (let i = 6; i >= 0; i--) {
      const f = i / 6
      g.lineTo(
        f * long * 0.94,
        wide * (1 - f * 0.7) + f * long * 0.42 + Math.sin(t * 3.4 - f * 5 + k + 1.4) * s * 0.24 * f,
      )
    }
    g.fill()
  }
  if (kind === 2 || kind === 4) {
    g.strokeStyle = kind === 4 ? '#e9c27a' : '#cdbf9f'
    g.lineCap = 'round'
    for (const side of [-1, 1]) {
      g.lineWidth = s * 0.09
      g.beginPath()
      g.moveTo(side * s * 0.36, -s * 0.72)
      g.quadraticCurveTo(side * s * 0.75, -s * 1.15, side * s * 0.62, -s * 1.7)
      g.moveTo(side * s * 0.62, -s * 1.14)
      g.lineTo(side * s * 1.08, -s * 1.42)
      g.moveTo(side * s * 0.68, -s * 1.42)
      g.lineTo(side * s * 0.98, -s * 1.78)
      g.stroke()
      if (kind === 4) {
        g.fillStyle = '#ff7d5a'
        g.beginPath()
        g.ellipse(
          side * s * 1.08,
          -s * 1.42 + s * 0.25 + Math.sin(t * 2 + side) * 2,
          s * 0.13,
          s * 0.18,
          0,
          0,
          tau,
        )
        g.fill()
      }
    }
  }
  // The mask.
  const paper = g.createLinearGradient(-s, -s, s, s)
  paper.addColorStop(0, '#ffffff')
  paper.addColorStop(0.4, look.mask)
  paper.addColorStop(1, '#a99f92')
  g.fillStyle = hurt > 0.4 ? '#ffffff' : paper
  g.strokeStyle = '#1b2230'
  g.lineWidth = Math.max(1.4, s * 0.05)
  g.beginPath()
  if (kind === 1) {
    g.moveTo(-s * 0.72, -s * 1.18)
    g.quadraticCurveTo(-s * 0.28, -s * 0.9, -s * 0.2, -s * 0.66)
    g.quadraticCurveTo(0, -s * 0.72, s * 0.2, -s * 0.66)
    g.quadraticCurveTo(s * 0.3, -s * 0.9, s * 0.72, -s * 1.18)
    g.quadraticCurveTo(s * 0.9, -s * 0.2, s * 0.5, s * 0.22)
    g.quadraticCurveTo(s * 0.16, s * 0.5, 0, s * 0.86)
    g.quadraticCurveTo(-s * 0.16, s * 0.5, -s * 0.5, s * 0.22)
    g.quadraticCurveTo(-s * 0.9, -s * 0.2, -s * 0.72, -s * 1.18)
  } else if (kind === 2 || kind === 4) {
    g.moveTo(-s * 0.62, -s * 0.72)
    g.quadraticCurveTo(0, -s * 1.02, s * 0.62, -s * 0.72)
    g.quadraticCurveTo(s * 0.78, s * 0.1, s * 0.3, s * 0.84)
    g.quadraticCurveTo(0, s * 1.08, -s * 0.3, s * 0.84)
    g.quadraticCurveTo(-s * 0.78, s * 0.1, -s * 0.62, -s * 0.72)
  } else g.ellipse(0, 0, s * 0.68, s * 0.78, 0, 0, tau)
  g.closePath()
  g.fill()
  g.stroke()
  const paint = kind === 1 ? '#d8352b' : kind === 4 ? '#8c1420' : kind === 2 ? '#51439c' : '#1d6f78'
  if (hidden || kind === 3) {
    // A hat of straw and a veil. The veil opens when the sign shows.
    g.fillStyle = '#c9a767'
    g.beginPath()
    g.moveTo(-s * 1.12, -s * 0.34)
    g.quadraticCurveTo(0, -s * 1.5, s * 1.12, -s * 0.34)
    g.quadraticCurveTo(0, -s * 0.62, -s * 1.12, -s * 0.34)
    g.fill()
    g.stroke()
    if (hidden) {
      g.fillStyle = '#22344eee'
      g.beginPath()
      g.moveTo(-s * 0.92, -s * 0.42)
      g.quadraticCurveTo(0, -s * 0.66, s * 0.92, -s * 0.42)
      g.lineTo(s * 0.72, s * 0.9)
      g.quadraticCurveTo(0, s * 0.7, -s * 0.72, s * 0.9)
      g.fill()
    }
  }
  if (!hidden) {
    g.fillStyle = '#121826'
    for (const side of [-1, 1]) {
      g.save()
      g.translate(side * s * 0.27 - s * 0.05, -s * 0.12)
      g.rotate(side * (kind === 1 || kind === 4 ? -0.42 : 0.12))
      g.beginPath()
      g.ellipse(0, 0, s * 0.17, s * (kind === 0 ? 0.2 : 0.09), 0, 0, tau)
      g.fill()
      g.fillStyle = look.smoke
      g.beginPath()
      g.arc(-s * 0.03, 0, s * 0.055, 0, tau)
      g.fill()
      g.restore()
      g.fillStyle = '#121826'
    }
    g.strokeStyle = paint
    g.lineWidth = s * 0.08
    g.lineCap = 'round'
    for (const side of [-1, 1]) {
      g.beginPath()
      g.moveTo(side * s * 0.5, s * 0.14)
      g.lineTo(side * s * 0.24, s * 0.24)
      g.stroke()
    }
    g.fillStyle = paint
    g.beginPath()
    g.arc(0, -s * 0.5, s * 0.1, 0, tau)
    g.fill()
    g.beginPath()
    g.ellipse(
      0,
      s * 0.42,
      s * (kind === 4 ? 0.2 : 0.07),
      s * (kind === 4 ? 0.12 + 0.05 * Math.sin(t * 5) : 0.045),
      0,
      0,
      tau,
    )
    g.fill()
  }
  g.restore()
}
