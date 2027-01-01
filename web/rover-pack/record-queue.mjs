// Durable, per-device replay requests. A saved time is not evidence of a run.
// Only a reply from the verifier, followed by a board read, establishes a rank.
import { freshSlot } from './slots.mjs'
import { claimId } from './map-claims.mjs'

const keyOf = run =>
  (run.daily === undefined ? 'c' + run.track : 'd' + run.daily) + '@' + (run.p ?? '')
const published = run => run.daily === undefined && Number.isInteger(run.track) && run.track > 999
// Every community finish can pay, even a slower second lap on the same
// map. Never replace its unacknowledged commands with a faster lap.
const storageKey = run => keyOf(run) + (published(run) && claimId(run.claim) ? ':' + run.claim : '')
const same = (a, b) => !!a && a.v === b.v && a.time === b.time && a.inputs === b.inputs
const temporary = new Set(['offline', 'old', 'slow', 'busy', 'broken', 'timeout'])

/** Retry the original inputs with their original version. Missing commands
 * can never be recovered from ghost positions. A legacy entry without a tag
 * still belongs to its pinned driver slot. */
export function recordQueue({
  shelf,
  capacity,
  timers,
  ready,
  send,
  tell,
  player,
  kitPending = () => false,
}) {
  const flights = new Map()
  let wake = null
  let delay = 4000
  const owner = () => {
    const tag = shelf.tag ? shelf.tag() : ''
    const online = player()
    return tag === null || (tag && online && tag !== online) ? null : tag || online
  }
  const belongs = (run, tag) =>
    tag !== null && run.owner !== null && (!run.owner || run.owner === tag)
  const read = () => {
    try {
      const value = shelf.read()
      if (value && typeof value === 'object' && !Array.isArray(value)) return value
    } catch {
      /* The verifier still accepts online laps without local storage. */
    }
    return {}
  }
  function entries() {
    const tag = owner()
    return Object.values(read()).filter(
      run =>
        run &&
        belongs(run, tag) &&
        Number.isFinite(run.time) &&
        run.time > 0 &&
        typeof run.inputs === 'string' &&
        run.inputs.length > 0 &&
        Number.isInteger(run.track),
    )
  }
  async function persist(edit) {
    // A storage denial should never prevent an online verification. No
    // pending status is retained unless the queue can still read the lap.
    try {
      if (shelf.lock) await shelf.lock(edit)
      else edit()
    } catch {
      /* The badge comes from pendingRun, not the attempted write. */
    }
  }
  function keep(run) {
    const tag = owner()
    if (!belongs(run, tag)) return
    const kept = read()
    if (published(run)) {
      const prior = Object.values(kept).find(
        entry =>
          entry &&
          belongs(entry, tag) &&
          keyOf(entry) === keyOf(run) &&
          claimId(entry.claim) &&
          same(entry, run),
      )
      if (prior) run.claim = prior.claim
    }
    const key = storageKey(run)
    if (kept[key]?.v === run.v && kept[key].time <= run.time && belongs(kept[key], tag)) return
    delete kept[key]
    kept[key] = run
    for (const old of Object.keys(kept).slice(0, -capacity)) delete kept[old]
    shelf.write(kept)
  }
  function forget(run) {
    if (!belongs(run, owner())) return
    const key = storageKey(run)
    const kept = read()
    // A better lap or another account can appear while the server checks a run.
    if (same(kept[key], run) && belongs(kept[key], owner())) {
      delete kept[key]
      shelf.write(kept)
    }
  }
  function pendingRun({ daily, track }) {
    let best
    const consider = run => {
      if (
        daily !== undefined ? run.daily !== daily : run.daily !== undefined || track !== run.track
      )
        return
      if (!best || run.time < best.time) best = run
    }
    for (const run of entries()) consider(run)
    for (const { run } of flights.values()) if (belongs(run, owner())) consider(run)
    return best ? { time: best.time } : null
  }
  function schedule(ms) {
    if (wake !== null || !ready() || !entries().length) return
    wake = timers.setTimeout(() => {
      wake = null
      deliver()
    }, ms)
    wake?.unref?.()
  }
  function issue(run, retry) {
    const id = keyOf(run)
    const prior = flights.get(id)
    if (prior && same(prior.run, run) && belongs(prior.run, owner())) return prior.answer
    const note = (phase, why) =>
      tell({
        type: 'record',
        daily: run.daily,
        track: run.track,
        time: run.time,
        phase,
        why,
        retry,
      })
    const flight = { run }
    flights.set(id, flight)
    flight.answer = (async () => {
      let answer
      try {
        // Capture this lap before awaiting a reply. Closing the page with a
        // request in flight must leave the commands on the originating device.
        let stored = retry
        if (!retry)
          await persist(() => {
            keep(run)
            if (published(run)) stored = same(read()[storageKey(run)], run)
          })
        const driver = owner()
        if (!belongs(run, driver)) return (answer = { ok: false, why: 'gone' })
        const { owner: _, ...wire } = run
        answer = await send(wire)
        if (published(run) && answer?.mapFinish) {
          // One pinned driver and one queue entry own this reply. A
          // second tab may have consumed it while the verifier was busy.
          let active = false
          const apply = () => {
            const tag = owner()
            if (!player() || (driver && tag !== driver) || !belongs(run, tag)) return
            active = true
            if (stored) {
              const pending = read()[storageKey(run)]
              if (!same(pending, run) || !belongs(pending, tag)) return
            }
            tell({ type: 'map-finish', answer, retry })
            if (stored) forget(run)
          }
          if (stored) await persist(apply)
          else apply()
          // Do not return the original driver's award to a newly active
          // profile. The previous driver's pending entry stays pinned.
          if (!active) return (answer = { ok: false, why: 'offline' })
        }
        return answer
      } catch (error) {
        answer = { why: error.why ?? 'offline' }
        throw error
      } finally {
        if (flights.get(id) === flight) flights.delete(id)
        // A pending offline purchase may reach the garage after the lap.
        // Preserve the exact drive while that transaction finishes, plus
        // one retry for the case where its acknowledgement crossed ours.
        const crossing = answer?.why === 'garage' && (!retry || kitPending())
        const again = !answer?.ok && (crossing || temporary.has(answer?.why ?? 'offline'))
        if (!again && !answer?.mapFinish) await persist(() => forget(run))
        note(answer?.ok ? 'accepted' : again && pendingRun(run) ? 'pending' : 'local', answer?.why)
        if (again) {
          schedule(answer?.why === 'slow' ? 65000 : delay)
          delay = Math.min(60000, 2 * delay)
        } else {
          delay = 4000
          schedule(5500)
        }
      }
    })()
    note('pending')
    return flight.answer
  }
  function deliver() {
    if (!ready() || flights.size) return
    if (wake !== null) {
      timers.clearTimeout(wake)
      wake = null
    }
    // Day events close at midnight. Do not delay them behind ordinary laps.
    const waiting = entries()
    const run = waiting.reduce(
      (next, r) => (!next || (r.daily ?? 0) > (next.daily ?? 0) ? r : next),
      null,
    )
    if (run) void issue(run, true).catch(() => {}) // retained until the next connection
  }
  return {
    submit: run =>
      issue(
        {
          ...run,
          owner: owner(),
          ...(published(run) ? { claim: freshSlot() } : {}),
        },
        false,
      ),
    deliver,
    pendingRun,
  }
}
