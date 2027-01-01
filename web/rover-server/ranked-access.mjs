// An embargo applies only to entering another Ranked race. A temporary
// loss of the socket never writes one. Wall time belongs to the database;
// the actual start and finish use the simulation's monotonic clock.
export const PENALTY = 180000

export function limits({ db, one, run, now }) {
  db.exec(`CREATE TABLE IF NOT EXISTS ranked_limits(
   player INTEGER PRIMARY KEY REFERENCES players ON DELETE CASCADE,
   expires INTEGER NOT NULL, race TEXT NOT NULL);
   CREATE INDEX IF NOT EXISTS ranked_limit_expiry ON ranked_limits(expires);`)
  let checked = -Infinity
  function sweep() {
    const at = now()
    if (at >= checked && at - checked < 10000) return
    run('DELETE FROM ranked_limits WHERE expires<=?', at)
    checked = at
  }
  sweep()
  return {
    sweep,
    left(id) {
      const expiry = one('SELECT expires FROM ranked_limits WHERE player=?', id)?.expires ?? 0
      return Math.max(0, Math.min(PENALTY, expiry - now()))
    },
    record(id, race) {
      // A duplicate finish cannot extend a voluntary exit's original clock.
      run(
        `INSERT INTO ranked_limits(player,expires,race)
        SELECT id,?,? FROM players WHERE id=?
        ON CONFLICT(player) DO UPDATE SET expires=excluded.expires,race=excluded.race
        WHERE ranked_limits.race<>excluded.race`,
        now() + PENALTY,
        race,
        id,
      )
    },
    clear(id, race) {
      run('DELETE FROM ranked_limits WHERE player=? AND race=?', id, race)
    },
  }
}

export function rankedAccess({ store, now, people, say }) {
  const racing = new Map()
  const db = store?.rankedLimits
  const live = (room, seat) =>
    room?.ranked && room.status === 'racing' && !!seat && room.field.includes(seat)
  const active = room => !!room.goAt && now() >= room.goAt
  const left = id => (id && db ? db.left(id) : 0)
  function available(c) {
    const id = c.player?.id
    const entry = id && racing.get(id)
    if (!entry || !c.same || !c.key || c.seat) return null
    const { room, seat } = entry
    if (!live(room, seat) || seat.line || seat.left || seat.completed) return null
    if (!seat.identity?.equals(c.key) && !store.progress?.allowed(id, c.key)) return null
    return entry
  }
  function status(c, opening = false) {
    const id = c.player?.id
    if (!c.open || !id || !c.same) return
    const remaining = left(id)
    const recoverable = !!available(c)
    say(c, {
      op: 'event',
      event: {
        type: 'rankAccess',
        remaining,
        recoverable,
        ...(opening && recoverable ? { opening: true } : {}),
      },
    })
  }
  function update(id) {
    for (const c of people.get(id) ?? []) status(c)
  }
  function forget(room, seat) {
    if (racing.get(seat.player)?.room === room) racing.delete(seat.player)
  }
  function revoke(room, seat) {
    if (seat.forfeit) {
      db?.clear(seat.player, room.receipt)
      seat.forfeit = false
    }
  }
  function forfeit(room, seat) {
    if (seat.completed || seat.forfeit) return
    db?.record(seat.player, room.receipt)
    seat.forfeit = true
  }
  function track(room) {
    if (!room.ranked) return
    for (const seat of room.field) racing.set(seat.player, { room, seat })
  }
  // Relay of the server worker's finish crossing. A connection lost while
  // waiting for the rest of the field must not forfeit an earned result.
  function reached(room, index, seconds) {
    const seat = room.field[index]
    if (!live(room, seat) || seat.completed || !(seconds > 0)) return
    if (seat.quitAt !== undefined && room.goAt + seconds * 1000 > seat.quitAt) return
    const notify = seat.interrupted || seat.forfeit
    seat.completed = true
    revoke(room, seat)
    forget(room, seat)
    if (notify) update(seat.player)
  }
  function away(room, seat) {
    if (!live(room, seat) || seat.completed) return
    // Disconnecting on the grid cannot create a ranked walkover.
    if (!active(room)) seat.beforeGo = true
    else seat.interrupted = true
    update(seat.player)
  }
  function returned(room, seat) {
    if (!live(room, seat) || (!seat.beforeGo && !seat.interrupted)) return
    delete seat.beforeGo
    delete seat.interrupted
    update(seat.player)
  }
  function quit(room, seat) {
    if (!live(room, seat)) return
    forget(room, seat)
    if (!active(room) || seat.beforeGo) return
    seat.quitAt = now()
    forfeit(room, seat)
    update(seat.player)
  }
  function finish(room, results) {
    if (!room.ranked) return
    for (let index = 0; index < room.field.length; index++) {
      const seat = room.field[index]
      const result = results.find(r => r.index === index)
      if (result?.finished > 0 && !result.helped) reached(room, index, result.finished)
      if (seat.interrupted && !seat.beforeGo) forfeit(room, seat)
      forget(room, seat)
      if (!seat.line || seat.forfeit) update(seat.player)
    }
  }
  function cancel(room) {
    if (!room.ranked || room.status !== 'racing') return
    for (const seat of room.field) {
      forget(room, seat)
      revoke(room, seat)
      update(seat.player)
    }
  }
  return {
    track,
    available,
    status,
    left,
    reached,
    away,
    returned,
    quit,
    finish,
    cancel,
    active,
    sweep: () => db?.sweep(),
    pending: room => room.ranked && room.goAt && room.field.some(s => s.interrupted || s.completed),
  }
}
