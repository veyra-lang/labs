// Draw a clean copy of the just-rendered 3D frame and optional broadcast
// graphics. No DOM screenshot, other browser tabs, chat or private photos.
import { HZ } from '../wire.mjs'
import { duration, gapAt, kmh } from './presentation.mjs'

export function overlay(canvas, source, session, frame, hud) {
  const ctx = canvas.getContext('2d', { alpha: false })
  const { width: w, height: h } = canvas
  ctx.drawImage(source, 0, 0, w, h)
  const { cars, focus, at } = frame
  const { clock, race } = session
  const car = cars[focus],
    player = race.players[focus]
  if (hud !== 'clean') {
    const scale = Math.min(w / 540, h / 455)
    const width = w / scale,
      height = h / scale
    ctx.save()
    ctx.scale(scale, scale)
    const dark = 'rgba(11,16,20,.92)',
      light = '#fffdf3',
      acid = '#ebff00'
    function panel(x, y, w, h, fill = dark) {
      ctx.fillStyle = fill
      ctx.beginPath()
      ctx.moveTo(x + 6, y)
      ctx.lineTo(x + w, y)
      ctx.lineTo(x + w - 6, y + h)
      ctx.lineTo(x, y + h)
      ctx.closePath()
      ctx.fill()
    }
    function text(label, x, y, size, bold = true, tint = light, max, align = 'left') {
      ctx.fillStyle = tint
      ctx.textAlign = align
      ctx.textBaseline = 'middle'
      ctx.font = bold
        ? 'italic 800 ' + size + 'px Sprint,Impact,sans-serif'
        : '700 ' + size + 'px Barlow,sans-serif'
      const s = bold ? String(label).toUpperCase() : String(label)
      ctx.fillText(s, x, y, max ?? width)
    }
    const pad = 20,
      base = height - pad - 54
    const line = width - 2 * pad
    const n = cars.length
    const gap = gapAt(clock, focus, at)
    const metric = car.out
      ? 'OUT'
      : car.finished
        ? 'FINISH'
        : gap[1] && n > 1
          ? gap[1] + '  ' + gap[0]
          : ''
    const lap = 'Lap ' + Math.min((car.lap ?? 0) + 1, race.laps) + ' / ' + race.laps
    const name = player.name || 'Driver ' + (focus + 1)
    panel(pad, base, 290, 50)
    panel(pad, base, 64, 50, acid)
    text(n > 1 ? 'P' + car.place : 'TT', pad + 31, base + 26, 30, true, dark, 50, 'center')
    text(name, pad + 73, base + 15, 24, true, light, 193)
    text(lap + (metric ? '    ' + metric : ''), pad + 73, base + 36, 14, false, '#d2dce0', 191)
    if (frame.nitro) {
      panel(width - pad - 158, base - 30, 158, 30, '#51edff')
      text('NITRO', width - pad - 78, base - 14, 22, true, '#051820', 125, 'center')
    }
    panel(width - pad - 158, base, 158, 50)
    text(kmh(car), width - pad - 74, base + 26, 29, true, acid, 76, 'right')
    text('km/h', width - pad - 61, base + 26, 17, false, light, 52)
    ctx.fillStyle = '#10191c'
    ctx.fillRect(pad, height - pad, line, 3)
    ctx.fillStyle = acid
    ctx.fillRect(pad, height - pad, line * Math.min(1, at / Math.max(1, race.replay.tick)), 3)
    if (hud === 'full') {
      panel(pad, pad, 259, 36)
      text(race.track.name, pad + 14, pad + 19, 22, true, light, 227)
      panel(width - pad - 164, pad, 164, 36)
      text(duration(at / HZ), width - pad - 14, pad + 19, 22, true, light, 86, 'right')
      text('REPLAY', width - pad - 151, pad + 19, 18, true, acid, 62)
      if (n > 1 && height >= 430) {
        const leaders = []
        for (let i = 0; i < n; i++) if (cars[i].place <= 3) leaders[cars[i].place - 1] = i
        if (!leaders.includes(focus)) leaders.push(focus)
        leaders.forEach((i, k) => {
          const y = pad + 41 + k * 27
          panel(pad, y, 210, 25, i === focus ? acid : dark)
          const color = i === focus ? dark : light
          text(cars[i].place, pad + 10, y + 13, 16, true, color, 26)
          text(race.players[i].name, pad + 41, y + 13, 14, false, color, 90)
          text(gapAt(clock, i, at)[0], pad + 198, y + 13, 13, false, color, 64, 'right')
        })
      }
    }
    ctx.restore()
  }
  return { focus, car, engine: player.loadout?.build?.engine ?? 'electric' }
}
