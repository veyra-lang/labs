// Read-only compatibility for a verified record. These attempts are never
// offered by submit(), room settings or a driver's career proof.
import { MELT, oldRoad } from '../rover-pack/course/index.mjs'

export const matchesRecording = (result, time) =>
  Number.isFinite(result?.time) && Math.abs(result.time - time) <= 0.0006

export function* playback(run, earlier) {
  // Dated challenges always keep the road they opened on. A newly verified
  // January 1 retry can have today's fingerprint and yesterday's road.
  if (oldRoad(run)) {
    yield { ...run, legacyMelt: true, legacyCoins: true }
    return
  }
  yield run
  if (!earlier) return
  // One bounded second attempt if the current simulation didn't reproduce
  // the exact finish. Old ordinary laps have no event date in the database.
  yield {
    ...run,
    legacyCoins: true,
    ...(run.track === MELT && !run.plan ? { legacyMelt: true } : {}),
  }
}
