// Small, reusable list for visual effects. References are always race
// indices, never the rank in this list or the visible order of the cars.
export function nearest(limit, radius = Infinity) {
  const picks = []
  const scores = new Float64Array(limit)
  return (cars, me, eye, seconds = 0) => {
    picks.length = 0
    if (!limit || !eye || !cars[me]) return picks
    picks.push(me)
    if (limit === 1) return picks
    scores[0] = -1
    let edge = radius * radius
    for (let i = 0; i < cars.length; ++i) {
      if (i === me) continue
      const car = cars[i]
      if (cars.length > 31 && i > 0 && car.finished > 0 && seconds >= car.finished + 4) continue
      const x = car.x - eye.x,
        z = car.z - eye.z
      const gap = x * x + z * z
      if (gap >= edge) continue
      let slot = Math.min(picks.length, limit - 1)
      while (slot > 1 && scores[slot - 1] > gap) {
        scores[slot] = scores[slot - 1]
        picks[slot] = picks[slot - 1]
        slot--
      }
      scores[slot] = gap
      picks[slot] = i
      if (picks.length === limit) edge = scores[limit - 1]
    }
    return picks
  }
}
