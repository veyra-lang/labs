// Two independent solutions using public controls. No writes to game state.
export function route(vm, detour = false) {
  const e = vm.exports
  const actions = []
  function turn(x, z, kind = 1, dir = 0) {
    if (e.mirror.value && dir % 2 === 1) dir = 4 - dir
    const index = e.yardCell(x, z)
    if (!e.fit(index, kind, dir)) throw Error('Rejected part at ' + [x, z, kind, dir])
    actions.push({ index, kind, dir })
  }
  if (e.islandNo.value === 0) turn(3, 5)
  else if (e.islandNo.value === 1) {
    turn(5, 1, 1, 2)
    if (detour) {
      turn(5, 4, 1, 3)
      turn(4, 4, 1, 2)
      turn(4, 6, 1, 1)
    } else turn(5, 4, 3)
  } else if (detour) {
    // Put both machines in series and cross the intake without a junction.
    turn(5, 3)
    turn(5, 2, 3)
    turn(5, 0, 1, 3)
    turn(2, 0, 1, 2)
    turn(2, 6, 1, 1)
    turn(4, 6)
    turn(4, 3, 1, 3)
  } else {
    // Share flow across two forks.
    turn(4, 3, 2, 2)
    turn(4, 6, 1, 3)
    turn(3, 3, 2, 0)
  }
  if (!e.readyToFly()) throw Error('No current to launch pad')
  return actions
}
export function pilot(vm, slow = false) {
  const e = vm.exports
  const step = e.sampleIndex.value
  const next = step < 38 ? 0 : step < 72 ? 1 : step < 102 ? 2 : -1
  const axis = next >= 0 ? Math.sign(vm.arrays['petal.side'][next]) : 0
  e.steer(axis, slow && step > 55 && step < 70)
}
export function finishLeg(vm, slow = false) {
  for (let i = 0; i < 4096 && vm.exports.voyage.value === 2; i++) pilot(vm, slow)
  if (vm.exports.voyage.value !== 4)
    throw Error('Flight failed on leg ' + vm.exports.islandNo.value)
  return vm.exports.airTicks.value
}
