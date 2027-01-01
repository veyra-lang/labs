// A new nonce identifies a request. The replay itself identifies a drive,
// including when two tabs happen to give it different nonces.
import { DAILY_GRID } from '../calendar.mjs'
import { COURSE_COUNT } from '../course/catalog.mjs'
import { HZ, LIMIT, putDrive, toText } from '../wire.mjs'
import { tidy as marks } from '../wreck.mjs'
import { copy } from './model.mjs'

export function raceProof(race, id) {
  if (
    !race ||
    race.net ||
    race.watch ||
    race.me !== 0 ||
    !['trial', 'daily', 'bots'].includes(race.mode)
  )
    return null
  const row = race.results?.find(r => r.index === race.me)
  const track = race.track?.id
  const { actual, inputs } = race.local ?? {}
  if (
    !row ||
    row.helped ||
    (!row.finished && !row.out) ||
    !Number.isInteger(track) ||
    track < 0 ||
    track >= COURSE_COUNT ||
    !actual ||
    !inputs ||
    !id
  )
    return null
  // A race can run on after the player's finish or retirement. Don't upload
  // spectator frames or the extra simulation used to classify trailing bots.
  const time = row.finished || 0
  const end = time ? Math.ceil(time * HZ) + 2 : actual.survival?.outAt(race.me) || LIMIT
  const length = Math.min(race.replay?.shown ?? actual.tick, inputs.length, LIMIT, end)
  if (!(length > 0) || !Number.isFinite(time) || time < 0 || time > LIMIT / HZ) return null

  const { mode, plan } = race
  const day = mode === 'daily' ? plan.course.day : 0
  // Before standard event tuning, Endless could add a cosmetic turbine
  // to the shown rover while the simulation kept its actual garage build.
  const driver =
    day && day < DAILY_GRID && plan.dailyRide ? plan.dailyRide : race.players[race.me].loadout
  const { kind, skin, build } = driver
  const damage = mode === 'bots' ? marks(driver.damage) : null
  const proof = {
    type: 'finish',
    id,
    track,
    mode,
    kit: copy({ kind, skin, build, ...(damage ? { damage } : {}) }),
    time,
    data: toText(putDrive(inputs.subarray(0, length))),
  }
  // Choose a trusted comparison by id only. In particular, never accept
  // times or sector gaps from the device or a shared link as proof.
  if (mode === 'trial' && race.chase?.splits?.length) {
    const { id, ghost } = race.chase
    if (id === 'best' || id === 'author') proof.chase = id
    else if (['next', 'record', 'rival'].includes(id) && Number.isSafeInteger(ghost))
      proof.chase = ghost
  }
  if (day) proof.day = day
  if (mode === 'bots')
    Object.assign(proof, {
      count: race.players.length,
      rule: plan.rule ?? null,
      skill: race.skill,
      seed: race.seed,
      laps: race.laps,
      weatherSeed: plan.weather?.seed ?? 0,
      sky: plan.sky ?? null,
    })
  return proof
}
