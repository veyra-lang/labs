import { countryCode } from '../rover-pack/regions.mjs'

// Trust only the caller's local resolver. Neither headers nor a locale from a
// client are a source of automatic countries. Failure must not block a race.
export function connectionCountry(request, country) {
  try {
    return countryCode(country?.(request))
  } catch {
    return ''
  }
}

export function countries({ db, one, all, run, rules, now, hidden }) {
  // Additive metadata keeps the previous server usable during rollback.
  // In particular, no backfill: old times were set without a country.
  const columns = table => db.prepare('PRAGMA table_info(' + table + ')').all()
  const players = columns('players')
  if (!players.some(c => c.name === 'country'))
    db.exec('ALTER TABLE players ADD COLUMN country TEXT')
  if (!players.some(c => c.name === 'flag_mode'))
    db.exec("ALTER TABLE players ADD COLUMN flag_mode TEXT NOT NULL DEFAULT 'auto'")
  if (!columns('best').some(c => c.name === 'country'))
    db.exec('ALTER TABLE best ADD COLUMN country TEXT')

  // Both versions of the server insert bests and update only faster times.
  // The same transaction captures the public flag for every span, including
  // daily and race boards. Merely changing a profile never invokes this.
  for (const event of ['INSERT', 'UPDATE OF time']) {
    const action = event === 'INSERT' ? 'insert' : 'improve'
    db.exec(`CREATE TRIGGER IF NOT EXISTS flag_on_${action} AFTER ${event} ON best
      BEGIN
        UPDATE best SET country = (SELECT country FROM players WHERE id = NEW.player)
        WHERE track = NEW.track AND kind = NEW.kind AND rules = NEW.rules
          AND span = NEW.span AND player = NEW.player;
      END`)
  }

  const cache = new Map()
  function set(id, mode, value) {
    const code = mode === 'hidden' ? '' : countryCode(value)
    if (mode !== 'auto' && mode !== 'hidden' && !(mode === 'manual' && code)) return false
    const updated = run(
      'UPDATE players SET flag_mode=?, country=? WHERE id=?',
      mode,
      code || null,
      id,
    )
    if (updated.changes) cache.clear()
    return !!updated.changes
  }
  function attach(player, detected) {
    const code = countryCode(detected)
    if (!player || player.flag_mode !== 'auto' || (player.country || '') === code) return false
    if (!set(player.id, 'auto', code)) return false
    player.country = code || null
    return true
  }
  // Use the exact winner of the world lap board, even when the first driver
  // is anonymous, hides their flag or set the time before flags existed.
  // Do not pass a crown down to a slower driver. The (track,kind,rules,span,
  // time,made,player) index bounds the two probes for each eligible track.
  function table(count, community = false) {
    const seen = cache.get(community)
    if (seen && seen.count === count && now() >= seen.at && now() - seen.at < 5000) return seen.data
    const tracks = community
      ? `SELECT c.id FROM circuits c WHERE c.id>=1000 AND c.flags<? AND EXISTS (
          SELECT 1 FROM best v WHERE v.track=c.id AND v.kind='lap' AND v.rules=? AND v.span='a'
          LIMIT 1 OFFSET 1)`
      : 'SELECT 0 WHERE ?>0 UNION ALL SELECT id+1 FROM tracks WHERE id+1<?'
    const totals = all(
      `WITH RECURSIVE tracks(id) AS (${tracks}),
       winners AS (
         SELECT b.country, p.id, p.tag, p.name, b.made
         FROM tracks t CROSS JOIN best b ON b.track=t.id AND b.kind='lap' AND b.rules=? AND b.span='a'
           AND b.player=(SELECT v.player FROM best v
             WHERE v.track=t.id AND v.kind='lap' AND v.rules=? AND v.span='a'
             ORDER BY v.time,v.made,v.player LIMIT 1)
         JOIN players p ON p.id=b.player
         WHERE b.country IS NOT NULL AND p.flag_mode<>'hidden'
       ),
       holders AS (
         SELECT country,id,tag,name,count(*) wins,min(made) first FROM winners GROUP BY country,id
       ),
       leaders AS (
         SELECT country,tag,name,wins,sum(wins) OVER (PARTITION BY country) crowns,
           row_number() OVER (PARTITION BY country ORDER BY wins DESC,first,id) position
         FROM holders
       )
       SELECT country,tag,name,wins,crowns FROM leaders WHERE position=1 ORDER BY crowns DESC,country`,
      ...(community ? [hidden, rules] : [count, count]),
      rules,
      rules,
    )
    const rows = []
    let total = 0
    for (const row of totals) {
      if (!countryCode(row.country)) continue
      const previous = rows.at(-1)
      total += row.crowns
      rows.push({ ...row, rank: previous?.crowns === row.crowns ? previous.rank : rows.length + 1 })
    }
    const data = { rows, total }
    cache.set(community, { at: now(), count, data })
    return data
  }
  return { attach, set, table, invalidate: () => cache.clear() }
}
