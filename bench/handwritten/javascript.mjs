// The same rule in JavaScript, twice. Most browser code starts with one object
// per grain. Typed arrays take more care.
export function objects(n) {
  const grains = Array.from({ length: n }, () => ({ x: 0, y: 0, vx: 0, vy: 0, hx: 0, hy: 0 }))
  return {
    set: (i, x, y, hx, hy) => Object.assign(grains[i], { x, y, hx, hy }),
    get: i => grains[i].x,
    step(mx, my, gust) {
      for (const g of grains) {
        const dx = g.x - mx
        const dy = g.y - my
        const blow = gust / (dx * dx + dy * dy + 0.004)
        g.vx = (g.vx + (g.hx - g.x) * 0.05 + (dx - dy * 0.9) * blow) * 0.88
        g.vy = (g.vy + (g.hy - g.y) * 0.05 + (dy + dx * 0.9) * blow) * 0.88
        g.x += g.vx
        g.y += g.vy
      }
    },
  }
}

export function arrays(n) {
  const [x, y, vx, vy, hx, hy] = Array.from({ length: 6 }, () => new Float32Array(n))
  return {
    set(i, a, b, c, d) {
      x[i] = a
      y[i] = b
      hx[i] = c
      hy[i] = d
    },
    get: i => x[i],
    // Math.fround on every operation made this loop three times slower in Node 22.
    step(mx, my, gust) {
      for (let i = 0; i < n; i++) {
        const px = x[i]
        const py = y[i]
        const dx = px - mx
        const dy = py - my
        const blow = gust / (dx * dx + dy * dy + 0.004)
        const nx = (vx[i] + (hx[i] - px) * 0.05 + (dx - dy * 0.9) * blow) * 0.88
        const ny = (vy[i] + (hy[i] - py) * 0.05 + (dy + dx * 0.9) * blow) * 0.88
        vx[i] = nx
        vy[i] = ny
        x[i] = px + nx
        y[i] = py + ny
      }
    },
  }
}

/** Runs every version in turn and returns the median time of one step. */
export function race(versions, rounds = 60) {
  const times = Object.fromEntries(Object.keys(versions).map(k => [k, []]))
  for (let r = 0; r < rounds; r++)
    for (const [name, step] of Object.entries(versions)) {
      const t = performance.now()
      // Several steps in one reading, because browsers round their clocks.
      for (let i = 0; i < 4; i++) step(Math.sin(r * 0.1) * 0.5 + 0.5, 0.5, 0.0004)
      times[name].push((performance.now() - t) / 4)
    }
  return Object.fromEntries(
    Object.entries(times).map(([k, v]) => [k, v.sort((a, b) => a - b)[v.length >> 1]]),
  )
}
