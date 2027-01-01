// The circuits of the game: circuit(id) gives a built one and keeps it.
import { build, stamp } from './build.mjs'
import { COURSE_COUNT, FIRST_GP, distanceOf, regionOf } from './catalog.mjs'
import { compose } from './compose.mjs'
import { oldMelt } from './plans/hour.mjs'
import { PAR } from './par.mjs'
import { known, note, plan } from './plans.mjs'

export const MELT = 35
const savedAs = note => (stamp(note) % 999999937) + 1
export const MELT_SAVE = savedAs(oldMelt)
// A calendar event keeps the road it opened on, including midnight retries.
// For a lap without a date, only the verifier can opt into archive playback.
export function oldRoad({ track, day, legacyMelt, plan }) {
  return (
    track === MELT &&
    !plan &&
    (legacyMelt === true || (Number.isInteger(day) && day > 0 && day < 20820))
  )
}

let archive
export function archivedMelt() {
  // Do not substitute a user plan. Weather, rivals and pickups for a built-in
  // circuit have to match the exact original simulation.
  if (!archive) {
    const plan = compose({ id: MELT, region: regionOf(MELT), ...oldMelt })
    plan.fill = true
    archive = build(plan)
    archive.legacyMelt = true
  }
  return archive
}

// A local best predating the resurfacing has no version tag on its poses.
// An old line spends much of a lap below the new surface. Only move the
// translucent chase model, never the saved poses, progress or sector times.
// Full replay playback uses the archived road and the unchanged line.
export function meltChase(track, line, legacy) {
  if (!track.plan?.groomed || !Array.isArray(line) || !line.length) return line
  const y = track.nodes[0].y
  if (legacy === undefined) {
    let below = 0
    for (const point of line) if (point[1] < y - 0.4) below++
    legacy = below > line.length / 10
  }
  if (!legacy) return line
  return line.map(([x, , z, yaw, , , s]) => [x, y, z, yaw, 0, 0, s])
}

const kept = new Map()
export function circuit(id) {
  // A road also retains the ground grid, AI lines and weather. Worker isolates
  // have separate heaps. Retaining every track in each of them stalls the
  // socket thread under memory pressure, even in a single multiplayer room.
  const road = kept.get(id) ?? build(plan(id))
  kept.delete(id)
  if (kept.size >= 12) kept.delete(kept.keys().next().value)
  kept.set(id, road)
  return road
}

/** What the lists of the game know about a circuit. `old` is their entry of today. */
export function entry(id, old = {}) {
  if (!known(id)) return old
  const { name, theme, laps, idea, hint } = note(id)
  const distance = distanceOf(id)
  const par = PAR[id]?.[1] ?? old.par ?? Math.round((distance * laps) / 7.8)
  return {
    ...old,
    id,
    region: regionOf(id),
    name,
    theme,
    laps,
    par,
    idea,
    hint,
    ...(distance ? { distance } : {}),
  }
}
/** The version of a road, as a number that a save can keep. Best times belong to it. */
// The resurfacing keeps the distance, start and checkpoint line intact.
// Keep the same save key across clients. The actual simulation still gets
// its own road.rev and fingerprint.
export const version = id =>
  !known(id) ? 0 : id === MELT && note(id).groomed ? MELT_SAVE : savedAs(note(id))
export const extraCourses = Array.from({ length: COURSE_COUNT - FIRST_GP }, (_, i) =>
  entry(i + FIRST_GP),
)
export { known }
