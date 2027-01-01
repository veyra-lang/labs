// What the server remembers: players, records, circuits, friends. One SQLite
// file through node:sqlite. Every change is one transaction in a write-ahead
// log, so a crash in the middle loses that change and nothing else.
//
// No e-mail, no address, no key of a player is in here: only the SHA-256 of a
// key that the browser made up. `erase` removes a player and all that is theirs.
import { miniAccounts } from './telegram.mjs'
import { randomInt } from 'node:crypto'
import { packBytes, readBytes } from './archive.mjs'
import { DatabaseSync } from 'node:sqlite'
import { look } from './names.mjs'
import { visibleKit, standardCode } from '../rover-pack/public-rover.mjs'
import { history } from './rematches.mjs'
import { limits } from './ranked-access.mjs'
import { communityStore } from './community.mjs'
import { mapClaims } from './map-claims.mjs'
import { countries } from './countries.mjs'
import { progressStore, PROGRESS_SCHEMA } from './progress/store.mjs'

const DAY = 864e5
export const dayOf = now => Math.floor(now / DAY)
export const weekOf = day => Math.floor((day + 3) / 7) // weeks start on Monday
const RENAME = 7 * DAY
const START = 1000
const KNOWN = 30 // races after which nobody else may take a name that looks the same

const SCHEMA = `
CREATE TABLE players(
  id INTEGER PRIMARY KEY AUTOINCREMENT, tag TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
  look TEXT NOT NULL, skin INTEGER NOT NULL DEFAULT 0, rating REAL NOT NULL DEFAULT ${START},
  races INTEGER NOT NULL DEFAULT 0, rated INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0,
  podiums INTEGER NOT NULL DEFAULT 0, since INTEGER NOT NULL, named INTEGER NOT NULL DEFAULT 0,
  recovery BLOB);
CREATE INDEX player_look ON players(look);
CREATE UNIQUE INDEX player_recovery ON players(recovery) WHERE recovery IS NOT NULL;
CREATE TABLE keys(hash BLOB PRIMARY KEY, player INTEGER NOT NULL REFERENCES players ON DELETE CASCADE) WITHOUT ROWID;
CREATE INDEX key_player ON keys(player);
CREATE TABLE runs(
  id INTEGER PRIMARY KEY AUTOINCREMENT, player INTEGER NOT NULL REFERENCES players ON DELETE CASCADE,
  track INTEGER NOT NULL, laps INTEGER NOT NULL, rule TEXT, rules INTEGER NOT NULL, time REAL NOT NULL,
  loadout TEXT NOT NULL, inputs BLOB NOT NULL, made INTEGER NOT NULL, how TEXT);
CREATE INDEX run_player ON runs(player);
CREATE TABLE best(
  track INTEGER NOT NULL, kind TEXT NOT NULL, rules INTEGER NOT NULL, span TEXT NOT NULL,
  player INTEGER NOT NULL REFERENCES players ON DELETE CASCADE, time REAL NOT NULL, made INTEGER NOT NULL,
  run INTEGER, rover TEXT, PRIMARY KEY(track, kind, rules, span, player)) WITHOUT ROWID;
CREATE INDEX best_time ON best(track, kind, rules, span, time, made, player);
CREATE INDEX best_player ON best(player);
CREATE INDEX best_run ON best(run);
CREATE TABLE drives(
  player INTEGER NOT NULL REFERENCES players ON DELETE CASCADE, track INTEGER NOT NULL,
  count INTEGER NOT NULL, PRIMARY KEY(player, track)) WITHOUT ROWID;
CREATE TABLE follows(
  player INTEGER NOT NULL REFERENCES players ON DELETE CASCADE,
  other INTEGER NOT NULL REFERENCES players ON DELETE CASCADE, PRIMARY KEY(player, other)) WITHOUT ROWID;
CREATE INDEX follow_other ON follows(other);
CREATE TABLE circuits(
  id INTEGER PRIMARY KEY AUTOINCREMENT, player INTEGER NOT NULL REFERENCES players ON DELETE CASCADE,
  name TEXT NOT NULL, find TEXT NOT NULL, plan TEXT NOT NULL, region INTEGER NOT NULL, theme TEXT,
  length REAL NOT NULL, made INTEGER NOT NULL, drives INTEGER NOT NULL DEFAULT 0,
  likes INTEGER NOT NULL DEFAULT 0, flags INTEGER NOT NULL DEFAULT 0);
CREATE INDEX circuit_player ON circuits(player);
CREATE TABLE marks(
  circuit INTEGER NOT NULL REFERENCES circuits ON DELETE CASCADE, kind TEXT NOT NULL,
  player INTEGER NOT NULL REFERENCES players ON DELETE CASCADE,
  PRIMARY KEY(circuit, kind, player)) WITHOUT ROWID;
CREATE INDEX mark_player ON marks(player);
INSERT INTO sqlite_sequence(name, seq) VALUES('circuits', 999);
`

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // no I, O, 0, 1: easy to read aloud
export const letters = n => Array.from({ length: n }, () => LETTERS[randomInt(32)]).join('')

const PLACED = 5 // races against people until a rating says something
const DIVISIONS = [
  [1500, 'Master'],
  [1300, 'Platinum'],
  [1150, 'Gold'],
  [1000, 'Silver'],
  [0, 'Bronze'],
]
export const division = (rating, rated) =>
  rated < PLACED ? null : DIVISIONS.find(([from]) => rating >= from)[1]

import { result as eloResult, explain } from './rating.mjs'
export { rate } from './rating.mjs'

// What came after the first version of the file. Each step runs once.
const STEPS = [
  // With which simulation a time was driven.
  `ALTER TABLE runs ADD COLUMN print TEXT NOT NULL DEFAULT '';
   ALTER TABLE best ADD COLUMN print TEXT NOT NULL DEFAULT '';`,
  // The table of drivers: those with a division first, then the others.
  `CREATE INDEX player_order ON players((rated < ${PLACED}), (-rating), id) WHERE rated > 0;`,
  // The driver card keeps bounded results and a built-in livery. Never store
  // chat, room codes, credentials or a list of opponents. Photos deliberately
  // published as avatars have their own size-limited table.
  `CREATE TABLE IF NOT EXISTS driver_cards(
    player INTEGER PRIMARY KEY REFERENCES players ON DELETE CASCADE,
    kit TEXT, stickers TEXT, peak REAL NOT NULL DEFAULT 1000, streak INTEGER NOT NULL DEFAULT 0,
    longest INTEGER NOT NULL DEFAULT 0, victories INTEGER NOT NULL DEFAULT 0);
   INSERT OR IGNORE INTO driver_cards(player,peak,victories) SELECT id,max(rating,1000),min(wins,rated) FROM players;
   CREATE TABLE IF NOT EXISTS avatars(player INTEGER PRIMARY KEY REFERENCES players ON DELETE CASCADE, value TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS finishes(
    id INTEGER PRIMARY KEY, player INTEGER NOT NULL REFERENCES players ON DELETE CASCADE,
    made INTEGER NOT NULL, track INTEGER NOT NULL, place INTEGER NOT NULL, grid INTEGER NOT NULL,
    time REAL NOT NULL, rover TEXT, ranked INTEGER NOT NULL, before INTEGER, after INTEGER);
   CREATE INDEX IF NOT EXISTS driver_finishes ON finishes(player,ranked,id DESC);`,
  PROGRESS_SCHEMA,
]

export function store(file, { now = Date.now, rules, print = '' }) {
  const db = new DatabaseSync(file)
  db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA foreign_keys=ON;')
  db.exec('PRAGMA busy_timeout=2000; PRAGMA cache_size=-32000; PRAGMA secure_delete=ON;')
  const { user_version: version } = db.prepare('PRAGMA user_version').get()
  if (version > STEPS.length + 1) throw Error('This file was written by a newer server.')
  for (let v = version; v <= STEPS.length; v++)
    db.exec(`BEGIN; ${v ? STEPS[v - 1] : SCHEMA} PRAGMA user_version=${v + 1}; COMMIT;`)

  // Optional, disposable player presentation. Earlier servers can still
  // read this database. No media is stored in or read from career_files.
  db.exec(`CREATE TABLE IF NOT EXISTS public_rovers(
    player INTEGER PRIMARY KEY REFERENCES players ON DELETE CASCADE,
    kit TEXT NOT NULL, stickers TEXT, binding TEXT NOT NULL,
    stamp TEXT, wrap TEXT)`)
  const known = new Map()
  const sql = text => {
    let s = known.get(text)
    if (!s) known.set(text, (s = db.prepare(text)))
    return s
  }
  const one = (text, ...args) => sql(text).get(...args)
  const all = (text, ...args) => sql(text).all(...args)
  const run = (text, ...args) => sql(text).run(...args)
  let deep = 0
  function together(work) {
    if (deep) return work()
    db.exec('BEGIN IMMEDIATE')
    deep++
    try {
      const out = work()
      db.exec('COMMIT')
      return out
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    } finally {
      deep--
    }
  }

  const progress = progressStore({ one, all, run, together, now })
  const HIDDEN = 5 // reports by other players remove a course from public listings
  const flags = countries({ db, one, all, run, rules, now, hidden: HIDDEN })

  const rivals = history({ db, one, run, now })
  const rankedLimits = limits({ db, one, run, now })

  // ---- players ----
  const byKey = hash =>
    one('SELECT p.* FROM keys k JOIN players p ON p.id = k.player WHERE k.hash = ?', hash) ?? null
  const byId = id => one('SELECT * FROM players WHERE id = ?', id) ?? null
  const byTag = tag => one('SELECT * FROM players WHERE tag = ?', tag) ?? null

  /** May this player take this name? Well-known names that look the same are safe. */
  function free(name, id = 0) {
    const others = all('SELECT id, races FROM players WHERE look = ? AND id <> ?', look(name), id)
    return !others.some(
      o =>
        o.races >= KNOWN ||
        one(
          `SELECT 1 FROM best b WHERE b.player = ? AND b.span = 'a' AND b.rules = ? AND
           (SELECT count(*) FROM best x WHERE x.track = b.track AND x.kind = b.kind AND
            x.rules = b.rules AND x.span = 'a' AND x.time < b.time) < 3 AND
           (SELECT count(*) FROM best x WHERE x.track = b.track AND x.kind = b.kind AND
            x.rules = b.rules AND x.span = 'a') > 9 LIMIT 1`,
          o.id,
          rules,
        ),
    )
  }
  function create(hash, name, skin = 0) {
    return together(() => {
      let tag
      do tag = letters(5)
      while (byTag(tag))
      const { lastInsertRowid: id } = run(
        'INSERT INTO players(tag, name, look, skin, since) VALUES(?, ?, ?, ?, ?)',
        tag,
        name,
        look(name),
        skin,
        now(),
      )
      run('INSERT INTO keys(hash, player) VALUES(?, ?)', hash, id)
      return byId(id)
    })
  }
  /** null, or the time from which the player may change the name again. */
  function rename(id, name) {
    const p = byId(id)
    if (p.name === name) return null
    if (p.named && now() - p.named < RENAME) return p.named + RENAME
    flags.invalidate()
    run(
      'UPDATE players SET name = ?, look = ?, named = ? WHERE id = ?',
      name,
      look(name),
      now(),
      id,
    )
    return null
  }
  const dress = (id, skin) =>
    run('UPDATE players SET skin = ? WHERE id = ? AND skin <> ?', skin, id, skin)

  /** Server-checked standard parts only. Custom pictures stay in the room. */
  function display(id, kit, stickers) {
    run(
      `INSERT INTO driver_cards(player,kit,stickers) VALUES(?,?,?)
         ON CONFLICT(player) DO UPDATE SET kit=excluded.kit, stickers=excluded.stickers
         WHERE driver_cards.kit IS NOT excluded.kit OR driver_cards.stickers IS NOT excluded.stickers`,
      id,
      JSON.stringify(kit),
      stickers || null,
    )
  }
  // The image is separate from the card response and is only returned by
  // an exact player + edition lookup. A changed livery drops the old image.
  function showcase(id, kit, code, binding, image) {
    const before = one('SELECT stamp,binding FROM public_rovers WHERE player=?', id)
    const keep = before?.binding === binding
    const stamp = image ? letters(20) : keep ? before.stamp : null
    const text = JSON.stringify(kit)
    run(
      `INSERT INTO public_rovers(player,kit,stickers,binding,stamp,wrap) VALUES(?,?,?,?,?,?)
         ON CONFLICT(player) DO UPDATE SET kit=excluded.kit,stickers=excluded.stickers,
         binding=excluded.binding,stamp=excluded.stamp,wrap=CASE
         WHEN excluded.stamp=public_rovers.stamp THEN public_rovers.wrap ELSE excluded.wrap END
         WHERE public_rovers.kit IS NOT excluded.kit OR public_rovers.binding IS NOT excluded.binding
         OR public_rovers.stamp IS NOT excluded.stamp`,
      id,
      text,
      code || null,
      binding,
      stamp,
      image ?? null,
    )
    return stamp
  }
  const clearWrap = id => run('UPDATE public_rovers SET stamp=NULL,wrap=NULL WHERE player=?', id)
  const publicWrap = (id, stamp) =>
    one('SELECT wrap FROM public_rovers WHERE player=? AND stamp=?', id, stamp)?.wrap
  const setAvatar = (id, value) =>
    run('INSERT OR REPLACE INTO avatars(player,value) VALUES(?,?)', id, JSON.stringify(value))
  const avatar = id =>
    JSON.parse(one('SELECT value FROM avatars WHERE player=?', id)?.value ?? 'null')
  const setRecovery = (id, hash) => run('UPDATE players SET recovery = ? WHERE id = ?', hash, id)
  /** Another credential for the same online profile. Never move an existing
   * key or combine two drivers' ratings, runs, circuits or unlocks. */
  function addDevice(id, hash) {
    return together(() => {
      if (
        !byId(id) ||
        byKey(hash) ||
        one('SELECT count(*) AS n FROM keys WHERE player=?', id).n >= 32
      )
        return false
      run('INSERT INTO keys(hash,player) VALUES(?,?)', hash, id)
      return true
    })
  }
  /**
   * Older clients use a one-time code for a fresh browser only.
   * They must never replace an existing driver on that browser.
   */
  function recover(hash, key) {
    return together(() => {
      const p = one('SELECT * FROM players WHERE recovery = ?', hash)
      if (!p) return null
      const old = byKey(key)
      if (old && old.id !== p.id) return null
      if (!old && !addDevice(p.id, key)) return null
      // A pre-2.6 recovery code proves online identity only.
      if (!old) progress.restrict(key)
      run('UPDATE players SET recovery = NULL WHERE id = ?', p.id)
      return byId(p.id)
    })
  }
  const mini = miniAccounts({ db, one, run, together, now, create, addDevice, byId, progress })
  function erase(id) {
    flags.invalidate()
    if (mini.platform(id)) mini.revoked()
    together(() => {
      for (const c of all('SELECT id FROM circuits WHERE player = ?', id)) unpublish(c.id)
      for (const m of all('SELECT * FROM marks WHERE player = ?', id))
        mark(m.circuit, m.kind, id, 0)
      const played = all(
        "SELECT track FROM best WHERE player=? AND track>=1000 AND kind='lap' AND rules=? AND span='a'",
        id,
        rules,
      )
      run('DELETE FROM players WHERE id = ?', id)
      for (const { track } of played) maps.count(track)
    })
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  }

  // ---- records ----
  const drove = (player, track, count = 1) => {
    run(
      `INSERT INTO drives(player, track, count) VALUES(?, ?, ?)
       ON CONFLICT DO UPDATE SET count = count + excluded.count`,
      player,
      track,
      count,
    )
    if (track > 999) run('UPDATE circuits SET drives = drives + ? WHERE id = ?', count, track)
  }
  /** Keep a time if it is the best of this player here. Returns true when it is. */
  const put = (track, kind, rule, span, player, time, made, id, rover = null, by = print) =>
    run(
      `INSERT INTO best(track, kind, rules, span, player, time, made, run, rover, print)
       VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT DO UPDATE SET time = excluded.time, made = excluded.made, run = excluded.run,
       rover = excluded.rover, print = excluded.print
       WHERE excluded.time < time`,
      track,
      kind,
      rule,
      span,
      player,
      time,
      made,
      id,
      rover,
      by,
    ).changes > 0
  // Inputs that no table needs any more.
  const sweep = () =>
    run('DELETE FROM runs WHERE NOT EXISTS (SELECT 1 FROM best WHERE best.run = runs.id)')

  const spansOf = at => ['a', 'd' + dayOf(at), 'w' + weekOf(dayOf(at))]
  const rankOf = (track, kind, span, player, rule = rules) => {
    const own = one(
      'SELECT time, made FROM best WHERE track = ? AND kind = ? AND rules = ? AND span = ? AND player = ?',
      track,
      kind,
      rule,
      span,
      player,
    )
    if (!own) return null
    return (
      1 +
      one(
        `SELECT count(*) n FROM best WHERE track = ? AND kind = ? AND rules = ? AND span = ?
         AND (time, made, player) < (?, ?, ?)`,
        track,
        kind,
        rule,
        span,
        own.time,
        own.made,
        player,
      ).n
    )
  }

  /**
   * A checked run. kind 'lap' belongs to a circuit, 'daily' to a day (track is
   * the number of the day, real the circuit).
   */
  function record({
    player,
    kind,
    track,
    real = track,
    laps,
    rule = null,
    time,
    loadout,
    inputs,
    stamp,
    claim,
    onMapFinish,
    // What else the race needs to be driven again: a challenge against bots.
    mode,
    count,
    seed,
    skill,
    sky,
  }) {
    return together(() => {
      const at = now()
      const before = one(
        "SELECT time FROM best WHERE track = ? AND kind = ? AND rules = ? AND span = 'a' AND player = ?",
        track,
        kind,
        rules,
        player,
      )?.time
      const published = kind === 'lap' && track > 999
      if (published && !maps.accept(track, player, stamp)) {
        // Only a still-authorized local driver may recover a missed reply.
        // No progress callback, rank write, notification or drive counter here.
        const restored =
          onMapFinish && claim && !progress.head(player)
            ? claims.retry(player, track, stamp, claim)
            : null
        return {
          rank: rankOf(track, kind, 'a', player),
          before: before ?? null,
          best: false,
          run: null,
          duplicate: true,
          ...restored,
        }
      }
      const crossed = published ? maps.passed(track, player, time, before) : []
      drove(player, real)
      const id = Number(
        run(
          `INSERT INTO runs(player, track, laps, rule, rules, time, loadout, inputs, made, how, print)
           VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          player,
          real,
          laps,
          rule,
          rules,
          time,
          JSON.stringify(loadout),
          packBytes(inputs),
          at,
          mode ? JSON.stringify({ mode, count, seed, skill, sky }) : null,
          print,
        ).lastInsertRowid,
      )
      const spans = kind === 'daily' ? ['a'] : spansOf(at)
      const kept = spans.map(span =>
        put(track, kind, rules, span, player, time, at, id, loadout.kind),
      )
      if (kept[0] && kind === 'lap') flags.invalidate()
      if (kept.some(Boolean))
        run(
          `DELETE FROM runs WHERE player = ? AND track = ? AND NOT EXISTS
           (SELECT 1 FROM best WHERE best.run = runs.id)`,
          player,
          real,
        )
      else run('DELETE FROM runs WHERE id = ?', id)
      if (published) maps.finish(track, player, time, before, crossed)
      const rank = rankOf(track, kind, 'a', player)
      const result = {
        rank,
        before: before ?? null,
        best: kept[0],
        run: kept.some(Boolean) ? id : null,
      }
      if (published && stamp) {
        const mapFinish = {
          track,
          proof: stamp.toString('hex'),
          time,
          before: before ?? null,
          rank,
          best: !!kept[0],
        }
        result.mapFinish = mapFinish
        const reward = onMapFinish?.({ ...mapFinish, player, at })
        if (reward) {
          result.mapReward = reward
          claims.keep(player, stamp, claim, mapFinish, reward)
        }
        result.recipients = crossed.map(p => p.player)
      }
      return result
    })
  }

  const SNAPSHOT = "CASE WHEN p.flag_mode <> 'hidden' THEN b.country END AS country"
  const ROW = `b.player AS id, p.tag, p.name, p.skin, ${SNAPSHOT}, b.time, b.made AS "when", b.run AS ghost,
    b.rover AS kind`
  function board({
    track,
    kind,
    span,
    player = 0,
    around = false,
    friends = false,
    limit,
    offset,
  }) {
    const at = now()
    const s = span === 'day' ? 'd' + dayOf(at) : span === 'week' ? 'w' + weekOf(dayOf(at)) : 'a'
    const from = 'FROM best b JOIN players p ON p.id = b.player'
    let where = 'WHERE b.track = ? AND b.kind = ? AND b.rules = ? AND b.span = ?'
    const args = [track, kind, rules, s]
    if (friends) {
      where +=
        ' AND (b.player = ? OR b.player IN (SELECT f.other FROM follows f JOIN follows mutual ON mutual.player=f.other AND mutual.other=f.player WHERE f.player=?))'
      args.push(player, player)
    }
    const total = one(`SELECT count(*) n ${from} ${where}`, ...args).n
    let mine = null
    if (player) {
      mine = one(`SELECT ${ROW} ${from} ${where} AND b.player = ?`, ...args, player) ?? null
      if (mine)
        mine.rank =
          1 +
          one(
            `SELECT count(*) n ${from} ${where} AND (b.time, b.made, b.player) < (?, ?, ?)`,
            ...args,
            mine.time,
            mine.when,
            player,
          ).n
    }
    if (around) offset = mine ? Math.max(0, mine.rank - 1 - Math.floor(limit / 2)) : 0
    const rows = all(
      `SELECT ${ROW} ${from} ${where} ORDER BY b.time, b.made, b.player LIMIT ? OFFSET ?`,
      ...args,
      limit,
      offset,
    ).map((r, k) => ({ rank: offset + k + 1, ...r }))
    const finish = ({ country, ...r }) => ({
      ...r,
      ...(country ? { country } : {}),
      day: dayOf(r.when),
      mine: r.id === player,
    })
    return { rows: rows.map(finish), me: mine && finish(mine), total }
  }
  const ghost = id => {
    const row =
      one(
        `SELECT r.*, p.name, p.tag, p.skin,
        (SELECT b.track FROM best b WHERE b.run = r.id AND b.kind = 'daily' AND b.span = 'a') AS eventDay
        FROM runs r JOIN players p ON p.id = r.player WHERE r.id = ?`,
        id,
      ) ?? null
    if (row) row.inputs = readBytes(row.inputs, 128 * 1024)
    return row
  }
  const hasRun = id => !!one('SELECT 1 FROM runs WHERE id=?', id)

  /** The end of an online race. rows: [{ player, place, time, rover }], people only. */
  function finished({ track, whole, rows, ranked = false, grid = rows.length, pairs }) {
    return together(() => {
      const at = now()
      const field = rows.flatMap(r => {
        const p = byId(r.player)
        return p ? [{ ...p, ...r }] : []
      })
      const met = field.length > 1
      const contested = ranked && met && field.some(p => p.time > 0)
      if (contested && pairs) {
        const ids = new Set(field.map(p => p.player))
        for (const [a, b] of pairs) if (a !== b && ids.has(a) && ids.has(b)) rivals.record(a, b, at)
      }
      const changes = contested ? field.map(p => eloResult(field, p)) : null
      return field.map((p, k) => {
        const change = changes?.[k]
        const rated = !!change?.active
        const after = change?.value ?? p.rating
        const win = met && p.time && p.place === 1 ? 1 : 0
        if (track <= 999 || p.time > 0) drove(p.player, track)
        run(
          `UPDATE players SET rating = ?, races = races + 1, rated = rated + ?, wins = wins + ?,
           podiums = podiums + ? WHERE id = ?`,
          after,
          +rated,
          win,
          met && p.time && p.place <= 3 ? 1 : 0,
          p.player,
        )
        if (whole && p.time)
          for (const span of spansOf(at))
            put(track, 'race', rules, span, p.player, p.time, at, null, p.rover)
        const before = Math.round(p.rating)
        const value = Math.round(after)
        if (rated)
          run(
            `INSERT INTO driver_cards(player,peak,streak,longest,victories) VALUES(?,max(1000,?),?,?,?)
           ON CONFLICT(player) DO UPDATE SET peak=max(peak,excluded.peak),
           streak=(streak+1)*excluded.streak, longest=max(longest,(streak+1)*excluded.streak),
           victories=victories+excluded.streak`,
            p.player,
            value,
            win,
            win,
            win,
          )
        if (!ranked || rated) {
          run(
            `INSERT INTO finishes(player, made, track, place, grid, time, rover, ranked, before, after)
               VALUES(?,?,?,?,?,?,?,?,?,?)`,
            p.player,
            at,
            track,
            p.time ? p.place : 0,
            grid,
            p.time || 0,
            p.rover || null,
            +rated,
            rated ? before : null,
            rated ? value : null,
          )
          run(
            `DELETE FROM finishes WHERE player=? AND ranked=? AND id IN
               (SELECT id FROM finishes WHERE player=? AND ranked=? ORDER BY id DESC LIMIT -1 OFFSET 16)`,
            p.player,
            +rated,
            p.player,
            +rated,
          )
        }
        const saved = p.career && progress.online(p.player, p.career.ref, p.career.run)
        return {
          player: p.player,
          ranked: rated,
          ...(rated ? { elo: explain(change) } : {}),
          before,
          after: value,
          rated: p.rated + +rated,
          ...(saved?.ok ? { synced: saved.rev } : {}),
        }
      })
    })
  }

  // One bounded query for visible leaderboard rows. A public rover replaces
  // the entire earlier online outfit, including an intentional empty design.
  // Never join a private save, paint asset, custom image or profile history.
  function roster(tags) {
    return all(
      `SELECT p.id,p.tag, r.player IS NOT NULL AS active,
              CASE WHEN r.player IS NULL THEN c.kit ELSE r.kit END AS kit,
              CASE WHEN r.player IS NULL THEN c.stickers ELSE r.stickers END AS stickers,
              r.stamp
         FROM json_each(?) f JOIN players p ON p.tag=f.value
         LEFT JOIN public_rovers r ON r.player=p.id
         LEFT JOIN driver_cards c ON c.player=p.id`,
      JSON.stringify(tags),
    ).flatMap(row => {
      if (!row.kit) return []
      try {
        const loadout = visibleKit(JSON.parse(row.kit))
        if (!loadout.kind) return []
        return [
          {
            id: row.id,
            tag: row.tag,
            loadout,
            showcase: !!row.active,
            stickers: standardCode(row.stickers) || undefined,
            stamp: row.stamp,
          },
        ]
      } catch {
        return [] // One incomplete old card need not hide the rest of the page.
      }
    })
  }

  function profile(id) {
    const p = byId(id)
    if (!p) return null
    const records = all(
      `SELECT track, time, rover AS kind, run AS ghost, country FROM best WHERE player = ? AND kind = 'lap' AND rules = ? AND span = 'a'
       ORDER BY track LIMIT 200`,
      id,
      rules,
    )
      .map(({ country, ...r }) => ({
        ...r,
        rank: rankOf(r.track, 'lap', 'a', id),
        ...(country && p.flag_mode !== 'hidden' ? { country } : {}),
      }))
      .sort((a, b) => a.rank - b.rank || a.track - b.track)
    const card = one('SELECT * FROM driver_cards WHERE player=?', id)
    const publicLook = one('SELECT kit,stickers,stamp FROM public_rovers WHERE player=?', id)
    const shown = publicLook ?? card
    const kit = shown?.kit ? visibleKit(JSON.parse(shown.kit)) : { skin: p.skin }
    const history = all(
      `SELECT made,track,place,grid,time,rover,ranked,before,after
      FROM finishes WHERE player=? ORDER BY id DESC`,
      id,
    )
    return {
      tag: p.tag,
      name: p.name,
      skin: p.skin,
      avatar: avatar(id),
      ...(p.country ? { country: p.country } : {}),
      loadout: kit,
      stickers: standardCode(shown?.stickers) || undefined,
      ...(publicLook ? { showcase: true, wrap: publicLook.stamp ?? undefined } : {}),
      rating: Math.round(p.rating),
      rated: p.rated,
      rank: placeOf(p) || null,
      total: one('SELECT count(*) n FROM players WHERE rated > 0').n,
      peak: Math.round(card?.peak ?? p.rating),
      streak: card?.streak ?? 0,
      longest: card?.longest ?? 0,
      rankedWins: card?.victories ?? 0,
      history,
      division: division(p.rating, p.rated),
      races: p.races,
      wins: p.wins,
      podiums: p.podiums,
      favourite:
        one('SELECT track FROM drives WHERE player = ? ORDER BY count DESC, track LIMIT 1', id)
          ?.track ?? null,
      records,
      since: p.since,
    }
  }

  // ---- the best drivers and the best laps ----
  const ORDER = `(rated < ${PLACED}), (-rating), id`
  const driver = (p, rank) => ({
    rank,
    id: p.id,
    tag: p.tag,
    name: p.name,
    skin: p.skin,
    ...(p.country ? { country: p.country } : {}),
    rating: Math.round(p.rating),
    division: division(p.rating, p.rated),
    races: p.rated,
    wins: p.victories ?? 0,
  })
  const placeOf = p =>
    p.rated > 0
      ? 1 +
        one(
          `SELECT count(*) n FROM players WHERE rated > 0 AND (${ORDER}) < (?, ?, ?)`,
          p.rated < PLACED ? 1 : 0,
          -p.rating,
          p.id,
        ).n
      : null
  /** Everybody who has raced against people, by rating. Without five races one stands behind. */
  function drivers({ player = 0, around = false, limit, offset = 0 }) {
    const own = player ? byId(player) : null
    const rank = own && placeOf(own)
    if (around) offset = rank ? Math.max(0, rank - 1 - Math.floor(limit / 2)) : 0
    const rows = all(
      `SELECT *, (SELECT victories FROM driver_cards WHERE player=players.id) AS victories
       FROM players WHERE rated > 0 ORDER BY ${ORDER} LIMIT ? OFFSET ?`,
      limit,
      offset,
    )
    return {
      rows: rows.map((p, k) => driver(p, offset + k + 1)),
      me: rank
        ? driver(
            {
              ...own,
              victories: one('SELECT victories FROM driver_cards WHERE player=?', player)
                ?.victories,
            },
            rank,
          )
        : null,
      total: one('SELECT count(*) n FROM players WHERE rated > 0').n,
    }
  }
  /** The best lap of each circuit of the game, and how many have a time there. */
  function records(circuits, span = 'all') {
    const at = now()
    const s = span === 'week' ? 'w' + weekOf(dayOf(at)) : 'a'
    return Array.from({ length: circuits }, (_, track) => {
      const top = one(
        `SELECT p.name, p.tag, p.skin, ${SNAPSHOT}, b.time, b.run AS ghost, b.rover AS kind, b.made AS "when"
         FROM best b JOIN players p ON p.id = b.player
         WHERE b.track = ? AND b.kind = 'lap' AND b.rules = ? AND b.span = ?
         ORDER BY b.time, b.made, b.player LIMIT 1`,
        track,
        rules,
        s,
      )
      if (!top) return null
      const { n } = one(
        "SELECT count(*) n FROM best WHERE track = ? AND kind = 'lap' AND rules = ? AND span = ?",
        track,
        rules,
        s,
      )
      if (!top.country) delete top.country
      return { track, ...top, drivers: n }
    }).filter(Boolean)
  }
  /** Where a player stands on each circuit: [[track, rank, time]]. */
  const standings = (id, span = 'all') => {
    const s = span === 'week' ? 'w' + weekOf(dayOf(now())) : 'a'
    return all(
      "SELECT track, time FROM best WHERE player = ? AND kind = 'lap' AND rules = ? AND span = ? AND track < 1000",
      id,
      rules,
      s,
    ).map(r => [r.track, rankOf(r.track, 'lap', s, id), r.time])
  }

  // ---- friends ----
  // Each direction is an explicit grant. Existing reciprocal grants stay
  // friends. An older one-way grant appears as a pending invitation.
  const follows = (player, other) =>
    !!one('SELECT 1 FROM follows WHERE player=? AND other=?', player, other)
  function relation(id, other) {
    const sent = follows(id, other),
      got = follows(other, id)
    return sent ? (got ? 'friends' : 'outgoing') : got ? 'incoming' : 'none'
  }
  const pendingCount = id =>
    one(
      `SELECT count(*) AS n FROM follows f
    WHERE f.other=? AND NOT EXISTS (SELECT 1 FROM follows b WHERE b.player=f.other AND b.other=f.player)`,
      id,
    ).n
  function friendship(id, other, action) {
    if (id === other) return null
    return together(() => {
      const before = relation(id, other)
      const add =
        (action === 'request' && before === 'none') ||
        (action === 'accept' && before === 'incoming')
      if (add) {
        if (action === 'request' && pendingCount(other) >= 200) return null
        if (follow(id, other, true) === false) return null
      } else if (action === 'decline' && before === 'incoming') follow(other, id, false)
      else if (action === 'cancel' && before === 'outgoing') follow(id, other, false)
      else if (action === 'remove' && before === 'friends') {
        follow(id, other, false)
        follow(other, id, false)
      }
      const state = relation(id, other)
      return { state, changed: before !== state }
    })
  }
  const FRIEND = `p.id, p.tag, p.name, p.skin, p.country, p.rating, p.rated,
    EXISTS(SELECT 1 FROM follows b WHERE b.player = p.id AND b.other = f.player) AS mutual`
  const friends = id =>
    all(
      `SELECT ${FRIEND} FROM follows f JOIN players p ON p.id = f.other
       WHERE f.player = ? ORDER BY p.name, p.tag`,
      id,
    ).map(({ mutual, ...p }) => ({ ...p, mutual: !!mutual }))
  /** Who follows this player and is not followed back. */
  const fans = (id, limit = 20) =>
    all(
      `SELECT p.id, p.tag, p.name, p.skin, p.country, p.rating, p.rated FROM follows f JOIN players p ON p.id = f.player
       WHERE f.other = ? AND NOT EXISTS(SELECT 1 FROM follows b WHERE b.player = f.other AND b.other = p.id)
       ORDER BY p.races DESC, p.id LIMIT ?`,
      id,
      limit,
    )
  function follow(id, other, on, most = 200) {
    if (!on)
      return together(() => {
        run('DELETE FROM follows WHERE player = ? AND other = ?', id, other)
        maps.forgetPair(id, other)
      })
    if (one('SELECT count(*) n FROM follows WHERE player = ?', id).n >= most) return false
    run('INSERT OR IGNORE INTO follows(player, other) VALUES(?, ?)', id, other)
  }

  // ---- circuits of players ----
  // Some older clients let an author like or flag their own publication.
  // Retain the historical rows but keep them out of visibility and ranking.
  // Only those circuits whose stored counters differ are updated.
  db.exec(`WITH own AS (
    SELECT m.circuit AS id,
      SUM(m.kind = 'like' AND m.player <> c.player) AS votes,
      SUM(m.kind = 'flag' AND m.player <> c.player) AS reports
    FROM marks m JOIN circuits c ON c.id = m.circuit
    GROUP BY m.circuit HAVING SUM(m.player = c.player) > 0
  )
  UPDATE circuits SET likes = own.votes, flags = own.reports
    FROM own WHERE circuits.id = own.id
    AND (circuits.likes <> own.votes OR circuits.flags <> own.reports)`)

  const maps = communityStore({ db, one, all, run, together, now, rules, hidden: HIDDEN })
  const claims = mapClaims({ db, one, run, now })
  const LIST = `c.id, c.name, c.region, c.theme, c.length, c.made AS "when", c.drives, c.likes,
    c.player, p.tag, p.name AS author`
  const shape = (c, player) => {
    const top = one(
      `SELECT p.name, b.time FROM best b JOIN players p ON p.id = b.player
       WHERE b.track = ? AND b.kind = 'lap' AND b.rules = ? AND b.span = 'a' ORDER BY b.time, b.made LIMIT 1`,
      c.id,
      rules,
    )
    const own = one(
      "SELECT time FROM best WHERE track = ? AND kind = 'lap' AND rules = ? AND span = 'a' AND player = ?",
      c.id,
      rules,
      c.player,
    )
    const { player: owner, tag, author, ...rest } = c
    return {
      ...rest,
      by: { tag, name: author },
      best: top ? { ...top } : null,
      author: own?.time ?? 0, // the medals come from it
      mine: owner === player,
    }
  }
  const SORTS = {
    new: 'c.id DESC',
    driven: 'c.drives DESC, c.id DESC',
    // Older pages see the same uncertainty-adjusted vote order as the catalog.
    rated:
      'coalesce((SELECT score FROM community_cards WHERE circuit=c.id),0) DESC, c.likes DESC, c.id DESC',
  }
  function circuits({ sort = 'new', by = null, find = '', limit, offset, player = 0 }) {
    let where = 'WHERE (c.flags < ? OR c.player = ?)'
    const args = [HIDDEN, player]
    if (by) {
      where += ' AND p.tag = ?'
      args.push(by)
    }
    if (find) {
      where += " AND c.find LIKE ? ESCAPE '\\'"
      args.push('%' + find.toLowerCase().replace(/[\\%_]/g, '\\$&') + '%')
    }
    const from = 'FROM circuits c JOIN players p ON p.id = c.player'
    return {
      rows: all(
        `SELECT ${LIST} ${from} ${where} ORDER BY ${SORTS[sort] ?? SORTS.new} LIMIT ? OFFSET ?`,
        ...args,
        limit,
        offset,
      ).map(c => shape(c, player)),
      total: one(`SELECT count(*) n ${from} ${where}`, ...args).n,
    }
  }
  function circuit(id, player = 0) {
    const c = one(
      `SELECT ${LIST}, c.plan FROM circuits c JOIN players p ON p.id = c.player WHERE c.id = ?`,
      id,
    )
    if (!c) return null
    const { plan, ...rest } = c
    const liked =
      c.player !== player &&
      !!one("SELECT 1 FROM marks WHERE circuit = ? AND kind = 'like' AND player = ?", id, player)
    return { ...shape(rest, player), rev: 1, plan: JSON.parse(plan), liked }
  }
  const made = (player, since = 0) =>
    one('SELECT count(*) n FROM circuits WHERE player = ? AND made >= ?', player, since).n
  function publish({ player, name, plan, region, theme, length, description, source }) {
    return together(() => {
      const id = Number(
        run(
          `INSERT INTO circuits(player, name, find, plan, region, theme, length, made)
         VALUES(?, ?, ?, ?, ?, ?, ?, ?)`,
          player,
          name,
          name.toLowerCase(),
          JSON.stringify(plan),
          region,
          theme ?? null,
          length,
          now(),
        ).lastInsertRowid,
      )
      maps.add(id, plan, description, source)
      return id
    })
  }
  function unpublish(id) {
    flags.invalidate()
    together(() => {
      run('DELETE FROM best WHERE track = ? AND kind IN (?, ?)', id, 'lap', 'race')
      run('DELETE FROM runs WHERE track = ?', id)
      run('DELETE FROM drives WHERE track = ?', id)
      run('DELETE FROM circuits WHERE id = ?', id)
    })
  }
  /** kind 'like' or 'flag'. Returns how many there are now. */
  function mark(id, kind, player, on) {
    if (kind === 'flag') flags.invalidate()
    return together(() => {
      const owner = one('SELECT player FROM circuits WHERE id = ?', id)?.player
      if (owner === undefined) return 0
      if (on && owner !== player)
        run('INSERT OR IGNORE INTO marks(circuit, kind, player) VALUES(?, ?, ?)', id, kind, player)
      else if (!on)
        run('DELETE FROM marks WHERE circuit = ? AND kind = ? AND player = ?', id, kind, player)
      const { n } = one(
        'SELECT count(*) n FROM marks WHERE circuit = ? AND kind = ? AND player <> ?',
        id,
        kind,
        owner,
      )
      if (kind === 'like') {
        run('UPDATE circuits SET likes = ? WHERE id = ?', n, id)
        maps.count(id)
      } else run('UPDATE circuits SET flags = ? WHERE id = ?', n, id)
      return n
    })
  }
  const hasLap = (player, track) =>
    !!one(
      "SELECT 1 FROM best WHERE track = ? AND kind = 'lap' AND rules = ? AND span = 'a' AND player = ?",
      track,
      rules,
      player,
    )

  /** Once a day: forget the tables of days and weeks that are over. */
  function tidy() {
    progress.tidy()
    rivals.sweep()
    rankedLimits.sweep()
    maps.tidy()
    claims.tidy()
    const day = dayOf(now())
    together(() => {
      for (const { span } of all("SELECT DISTINCT span FROM best WHERE span <> 'a'")) {
        const at = Number(span.slice(1))
        if (span[0] === 'd' ? at < day - 1 : at < weekOf(day) - 1)
          run('DELETE FROM best WHERE span = ?', span)
      }
      run("DELETE FROM best WHERE kind = 'daily' AND track < ?", day - 30)
      sweep()
    })
  }

  return {
    db,
    mini,
    flags,
    rivals,
    rankedLimits,
    progress,
    byKey,
    byId,
    byTag,
    free,
    create,
    rename,
    dress,
    display,
    showcase,
    roster,
    clearWrap,
    publicWrap,
    published: id => one('SELECT stamp FROM public_rovers WHERE player=?', id)?.stamp,
    setAvatar,
    avatar,
    setRecovery,
    byRecovery: hash => one('SELECT id, tag, name, skin FROM players WHERE recovery = ?', hash),
    addDevice,
    recover,
    erase,
    record,
    board,
    ghost,
    hasRun,
    rankOf,
    finished,
    profile,
    friends,
    follows,
    relation,
    friendship,
    pendingCount,
    fans,
    follow,
    drivers,
    placeOf,
    records,
    standings,
    maps,
    circuits,
    circuit,
    made,
    publish,
    unpublish,
    mark,
    hasLap,
    tidy,
    counts: () => ({
      players: one('SELECT count(*) n FROM players').n,
      runs: one('SELECT count(*) n FROM runs').n,
      circuits: one('SELECT count(*) n FROM circuits').n,
    }),
    /** A copy of the whole file while the server runs. */
    backup: to => db.prepare('VACUUM INTO ?').run(to),
    close() {
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
      db.close()
    },
  }
}
