// Divers of different skill for the night descent. Tests use them to set the
// medals and to check that a newcomer fills the first orders.
export const divers = {
  // read: seconds to take in a new order. think: steps between two decisions. speed: turn per step. shake: how far
  // the hand is off. wary: alarm at which the lamp goes off. brave: how often
  // the Watcher is photographed. waste: chance to press too early.
  newcomer: {
    read: 3.6,
    think: 40,
    speed: 0.009,
    shake: 0.13,
    wary: 0.97,
    brave: 0.1,
    waste: 0.05,
  },
  regular: {
    read: 1.7,
    think: 20,
    speed: 0.016,
    shake: 0.07,
    wary: 0.86,
    brave: 0.5,
    waste: 0.015,
  },
  skilled: { read: 0.7, think: 8, speed: 0.026, shake: 0.025, wary: 2, brave: 0.95, waste: 0 },
}
const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
export function dive(
  vm,
  skill,
  { seed = 1, aspect = 1.6, focal = 1.96, stop = 60 * 60 * 15, until } = {},
) {
  const { e, a, get } = vm
  let r = seed >>> 0 || 1,
    steps = 0,
    yaw = 0,
    pitch = 0,
    zoom = 1,
    hold = false,
    brave = false,
    offX = 0,
    offY = 0,
    still = 0,
    rung = -1
  const random = () => {
    r ^= r << 13
    r ^= r >>> 17
    r ^= r << 5
    return (r >>> 0) / 4294967296
  }
  // A hand stays where it stopped until the picture is clearly wrong.
  const off = () => {
    if (rung === get('rung') && still++ < 60 / skill.think + 3) return
    rung = get('rung')
    still = 0
    offX = (random() + random() - 1) * skill.shake
    offY = (random() + random() - 1) * skill.shake
  }
  const place = i => [
    Math.atan2(a['bell.x'][i], -a['bell.z'][i]),
    Math.atan2(a['bell.y'][i], Math.hypot(a['bell.x'][i], a['bell.z'][i])),
    Math.hypot(a['bell.x'][i], a['bell.y'][i], a['bell.z'][i]),
  ]
  // The view that holds the most animals of one kind, or of every kind.
  function crowd(kind) {
    let best = [0, 0, 0]
    for (let y = -1; y <= 1.01; y += 0.2)
      for (let p = -0.4; p <= 0.41; p += 0.2) {
        let n = 0
        for (let i = 0; i < 9; i++) {
          if (kind >= 0 && i % 3 !== kind) continue
          if (kind < 0 && (i % 3 === 2) === !!get('lamp')) continue
          const [h, v] = place(i)
          if (Math.abs(h - y) < Math.atan(aspect / focal) * 0.8 && Math.abs(v - p) < 0.36) n++
        }
        if (n > best[0]) best = [n, y, p]
      }
    return best
  }
  function decide() {
    if (get('orderAge') < skill.read) return
    off()
    const kind = get('orderKind'),
      species = get('orderSpecies')
    const near = get('watcher') === 1 || get('watcher') === 3
    if (near && get('watcherAge') < 0.3) brave = random() < skill.brave
    const dark = kind === 2 || ((kind === 0 || kind === 1 || kind === 3) && species === 2)
    if (get('alarm') > skill.wary) hold = true
    if (get('alarm') < 0.45 && !near) hold = false
    const lamp = !dark && !hold && !near
    if (lamp !== !!get('lamp')) e.switchLight()
    if (near && brave && !get('watcherShot')) {
      yaw = e.watcherAngle() + offX
      pitch = 0
      zoom = 1
      return
    }
    if (kind === 0 || kind === 3) {
      let best = -1,
        value = -1e9
      for (let i = species; i < 9; i += 3) {
        const [h, v, d] = place(i)
        if (Math.abs(h) > 1.25 || Math.abs(v) > 0.66) continue
        const worth =
          (a['bell.radius'][i] / d) * (kind === 3 ? 12 : 8) - Math.abs(h - get('yaw')) * 0.3
        if (worth > value) [best, value] = [i, worth]
      }
      if (best < 0) return
      const [h, v, d] = place(best)
      yaw = h + offX
      pitch = v + offY
      zoom = clamp(((kind === 3 ? 0.95 : 0.42) * d) / focal / a['bell.radius'][best], 1, 3)
      return
    }
    if (kind === 1) {
      let best = null
      for (let i = species; i < 9; i += 3)
        for (let j = i + 3; j < 9; j += 3) {
          const p = place(i),
            q = place(j),
            gap = Math.hypot(p[0] - q[0], p[1] - q[1])
          if (!best || gap < best.gap)
            best = {
              gap,
              at: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2],
              far: Math.max(i < 3 ? 0 : p[2], q[2]),
            }
        }
      yaw = clamp(best.at[0] + offX, -1.2, 1.2)
      pitch = clamp(best.at[1] + offY, -0.6, 0.66)
      zoom = clamp((0.17 * (aspect < 1 ? 0.56 : 1) * best.far) / focal / 0.68, 1, 3)
      return
    }
    const wave = get('wave') >= 0
    const [, y, p] = crowd(kind === 2 ? 2 : -1)
    yaw = y + offX
    pitch = p + offY
    zoom = 1
    if (kind === 2 && !wave && get('dark') > 0.81 && get('selected') >= 0) e.strobe(0.1)
  }
  while (get('descent') !== 2 && steps < stop && !until?.()) {
    if (get('descent') === 3) {
      e.takeGear(Math.floor(random() * 3))
      continue
    }
    if (steps % skill.think === 0) decide()
    const v = skill.speed
    const dx = yaw - get('yaw'),
      dy = pitch - get('pitch')
    if (Math.hypot(dx, dy) * get('zoom') > 0.045)
      e.aim(clamp(dx, -v, v) * get('zoom'), clamp(dy, -v, v) * get('zoom'))
    e.lens(get('zoom') + clamp(zoom - get('zoom'), -0.03, 0.03))
    e.descentStep(1 / 60, aspect, focal)
    steps++
    if (steps % Math.ceil(skill.think / 2) || get('cooldown') > 0) continue
    if (e.watcherInFrame() && brave && !get('watcherShot')) e.takePicture()
    else if (get('orderAge') < skill.read) continue
    else if (e.reading() >= get('orderNeed') || random() < skill.waste * 0.2) e.takePicture()
  }
  return {
    orders: get('rung'),
    score: get('fame'),
    steps,
    watched: get('watched'),
    goldens: get('goldens'),
  }
}
