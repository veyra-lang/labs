// Candle light, dust and the sound of wood above the engraved board. The
// board itself is painted only when it changes. This sheet moves all the time.
import { sheet, calm } from '../juice.mjs'
import { tones, pitch } from '../tones.mjs'

export function candle(app) {
  const air = sheet(app)
  const get = name => app.e[name]?.value ?? 0
  const still = calm()
  const motes = Array.from({ length: 34 }, (_, i) => ({
    u: (i * 0.61803) % 1,
    v: (i * 0.3813) % 1,
    r: 0.7 + ((i * 0.27) % 1) * 1.5,
    s: 0.35 + ((i * 0.43) % 1) * 0.8,
  }))
  let pieces = 0,
    last = 0
  const count = () => app.a.board.reduce((n, v) => n + (v ? 1 : 0), 0)
  // at gives the page position of a square. u is the width of a square.
  function play(m, at, u) {
    const now = count(),
      taken = now < pieces,
      mate = get('result') === 1,
      check = get('checked') >= 0
    pieces = now
    const [x, y] = at(m.to)
    tones.note(taken ? 210 : 270, {
      type: 'triangle',
      dur: 0.09,
      gain: 0.3,
      to: taken ? 90 : 170,
      after: 0.13,
      wet: 0.25,
    })
    tones.noise({ dur: 0.05, gain: taken ? 0.17 : 0.1, from: 1500, to: 600, after: 0.13, wet: 0.2 })
    setTimeout(() => {
      air.sparks.burst(x, y + u * 0.36, {
        n: taken ? 20 : 7,
        speed: taken ? 150 : 60,
        life: 0.5,
        size: taken ? 3 : 2,
        colors: ['#ffe9bd', '#cda66b', '#8a6a3e'],
        gravity: 210,
        spread: 3.4,
      })
      if (mate) {
        const king = get('side') === 1 ? get('whiteKing') : get('blackKing')
        const [kx, ky] = at(king)
        air.sparks.burst(kx, ky, {
          n: 40,
          speed: 260,
          life: 0.95,
          size: 3.2,
          colors: ['#ffda8b', '#fff3d4', '#f0a94a'],
          kind: 'glow',
          gravity: 160,
        })
      } else if (check)
        air.sparks.burst(x, y, { n: 10, speed: 120, life: 0.4, colors: ['#ff9a6b', '#ffcb88'] })
    }, 140)
    if (check && !mate) {
      tones.note(pitch(7, 64), { dur: 0.5, gain: 0.12, after: 0.17, wet: 0.9 })
      tones.note(pitch(7, 64) * 2.01, { dur: 0.2, gain: 0.05, after: 0.17, wet: 0.9 })
    }
  }
  return {
    air,
    play,
    learn() {
      pieces = count()
    },
    draw(t, board) {
      const dt = Math.min(0.05, Math.max(0, t - last))
      last = t
      const { x, y, size } = board
      air.frame(
        dt,
        still
          ? null
          : g => {
              const flame =
                  0.5 +
                  0.2 * Math.sin(t * 2.3) +
                  0.12 * Math.sin(t * 7.1) +
                  0.06 * Math.sin(t * 13.7),
                cx = x + size * 0.12,
                cy = y - size * 0.02,
                r = Math.max(app.px, app.py) * 0.62
              g.save()
              g.globalCompositeOperation = 'lighter'
              const glow = g.createRadialGradient(cx, cy, 0, cx, cy, r)
              glow.addColorStop(0, '#ffc46a26')
              glow.addColorStop(0.45, '#ff9a3c10')
              glow.addColorStop(1, '#0000')
              g.globalAlpha = 0.55 + 0.45 * flame
              g.fillStyle = glow
              g.fillRect(0, 0, app.px, app.py)
              g.fillStyle = '#ffe2a8'
              for (const [i, m] of motes.entries()) {
                const px =
                    ((m.u + t * 0.006 * m.s + 0.02 * Math.sin(t * 0.5 * m.s + i)) % 1) * app.px,
                  py = ((((m.v - t * 0.011 * m.s) % 1) + 1) % 1) * app.py
                g.globalAlpha =
                  (0.1 + 0.34 * Math.max(0, Math.sin(t * m.s + i * 1.7))) * flame * 1.5
                g.beginPath()
                g.arc(px, py, m.r, 0, 7)
                g.fill()
              }
              g.restore()
            },
      )
    },
  }
}
