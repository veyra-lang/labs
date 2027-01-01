// Circuit IDs are part of saved times, shared ghosts and server records.
// Frost Fair keeps its own island even as more circuits follow it.
export const FIRST_GP = 51
export const FIRST_PASS = 61
export const COURSE_COUNT = 71

export function regionOf(id) {
  if (id < FIRST_GP) return Math.floor(id / 10)
  return id < FIRST_PASS ? 6 : 7
}

// The course list opens without building terrain or simulating any cars.
// The geometry tests compare each displayed distance with the measured lap.
const DISTANCES = [
  313, 418, 575, 611, 194, 882, 525, 524, 1073, 1318, 377, 676, 585, 876, 336, 617, 942, 534, 1159,
  1223,
]
export const distanceOf = id => DISTANCES[id - FIRST_GP]

// Keep long races comfortably within the six-minute simulation and replay
// window, even on a stock rover. Player-made roads have their own limits.
export const RACE_METRES = 1360
export function maxLaps(id) {
  const length = distanceOf(id)
  if (!length) return 9
  return Math.min(length < 250 ? 4 : 3, Math.floor(RACE_METRES / length))
}
export const rankedLaps = id => (maxLaps(id) <= 2 ? 1 : 2)
