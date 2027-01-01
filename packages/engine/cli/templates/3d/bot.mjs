// Plays the game without a screen. It is called once per tick and returns
// the buttons to hold. `random` repeats for the same --seed.
const route = [
  ['north', 0, 1],
  ['east', -2.6, 0],
  ['lamp1', -0.6, 0],
  ['corner', 0, 2.4],
  ['lamp2', -0.7, 0.4],
  ['ridge', 2.6, 0],
  ['ridge', -3, 0],
  ['summit', 1.6, 0],
  ['lamp3', 0.6, 0.5],
  ['summit', -1, 2.4],
  ['west', 0, -2],
  ['lamp4', 0.6, 0],
  ['west', 0, 2.4],
  ['dock', 0, -1.6],
  ['lamp5', 0.6, 0],
]
export default function createBot({ project, random, input }) {
  const spot = ([id, dx, dz]) => {
    const o = project.objects.find(o => o.id === id)
    return { x: o.x + dx, z: o.y + dz }
  }
  const stones = project.objects.filter(o => o.tag === 1)
  const over = (x, z, m = 0) =>
    stones.some(s => Math.abs(x - s.x) < s.width / 2 - m && Math.abs(z - s.y) < s.height / 2 - m)
  const care = 0.24 + random() * 0.1
  let goal = 0,
    falls = 0,
    last = 0
  return ({ state, vm, tick }) => {
    const { x, z } = state
    if (state.falls > falls) {
      // Continue from the closest point of the route after a fall.
      falls = state.falls
      let best = Infinity
      route.forEach((r, i) => {
        const p = spot(r),
          d = Math.hypot(p.x - x, p.z - z)
        if (d < best) [best, goal] = [d, i]
      })
    }
    let to = spot(route[goal])
    const lamp = project.objects.findIndex(o => o.id === route[goal][0] && o.tag === 2)
    const done = lamp < 0 ? Math.hypot(to.x - x, to.z - z) < 0.9 : vm.arrays['thing.on'][lamp]
    if (done && goal < route.length - 1) to = spot(route[++goal])
    const vx = vm.exports.speedX.value,
      vz = vm.exports.speedZ.value
    const dx = to.x - x - vx * care,
      dz = to.z - z - vz * care
    // Hop when the next stretch of the way has no stone below.
    const gap = over(x, z) && !over(x + vx * 0.09, z + vz * 0.09, 0.1)
    const jump = gap && tick - last > 20 && Math.hypot(vx, vz) > 2
    if (jump) last = tick
    return input(
      dx < -0.25 && 'left',
      dx > 0.25 && 'right',
      dz < -0.25 && 'up',
      dz > 0.25 && 'down',
      jump && 'jump',
    )
  }
}
