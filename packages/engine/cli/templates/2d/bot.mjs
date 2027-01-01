// Plays the game without a screen. It is called once per tick and returns
// the buttons to hold. `random` repeats for the same --seed.
export default function createBot({ project, random, input }) {
  const care = 0.8 + random() * 0.5
  return ({ state, vm }) => {
    const { mothX, mothY } = state
    const lane = name => vm.arrays[name]
    // Fly towards the closest flower ...
    let x = 0,
      y = 0,
      best = Infinity
    for (let i = 0; i < lane('mote.x').length; i++) {
      const dx = lane('mote.x')[i] - mothX,
        dy = lane('mote.y')[i] - mothY,
        d = Math.hypot(dx, dy)
      if (d < best) [best, x, y] = [d, dx / d, dy / d]
    }
    // ... around bushes and away from bats.
    for (const o of project.objects) {
      const dx = mothX - o.x,
        dy = mothY - o.y,
        d = Math.hypot(dx, dy),
        near = o.radius + 46 - d
      if (near <= 0 || dx * x + dy * y > 0) continue
      const side = dx * y - dy * x > 0 ? -1 : 1
      x += ((dy / d) * side * near) / 24
      y -= ((dx / d) * side * near) / 24
    }
    let danger = false
    for (let i = 0; i < lane('bat.x').length; i++) {
      const dx = mothX - lane('bat.x')[i],
        dy = mothY - lane('bat.y')[i],
        d = Math.hypot(dx, dy) || 1
      if (d < 130 * care) {
        x += (dx / d) * (130 / d) * care
        y += (dy / d) * (130 / d) * care
      }
      danger ||= d < 58
    }
    return input(
      x < -0.3 && 'left',
      x > 0.3 && 'right',
      y < -0.3 && 'up',
      y > 0.3 && 'down',
      danger && 'flutter',
    )
  }
}
