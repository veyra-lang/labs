// Optional tables are additive. Existing publications, links, likes, boards,
// and recorded popularity survive an upgrade or a return to the earlier app.
import { createHash } from 'node:crypto'
import { takeDrive, putDrive } from '../rover-pack/wire.mjs'
import { driverTag } from '../rover-pack/community/meta.mjs'
import { outline } from '../rover-pack/community/shape.mjs'

const LIFE = 30 * 86400000,
  FEED = 24,
  SAVED = 100,
  PAGE = 12
const schema = `
CREATE TABLE IF NOT EXISTS community_cards(
  circuit INTEGER PRIMARY KEY REFERENCES circuits ON DELETE CASCADE,
  route TEXT NOT NULL, weather TEXT NOT NULL, sky TEXT NOT NULL, rules INTEGER NOT NULL,
  description TEXT NOT NULL DEFAULT '', source INTEGER REFERENCES circuits(id) ON DELETE SET NULL,
  drivers INTEGER NOT NULL DEFAULT 0, votes INTEGER NOT NULL DEFAULT 0, score REAL NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS community_rated ON community_cards(score DESC,circuit DESC);
CREATE INDEX IF NOT EXISTS community_popular ON circuits(drives DESC,id DESC);
CREATE TABLE IF NOT EXISTS community_stars(
  player INTEGER NOT NULL REFERENCES players ON DELETE CASCADE,
  circuit INTEGER NOT NULL REFERENCES circuits ON DELETE CASCADE, made INTEGER NOT NULL,
  PRIMARY KEY(player,circuit)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS community_stars_map ON community_stars(circuit);
CREATE TABLE IF NOT EXISTS community_calls(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  viewer INTEGER NOT NULL REFERENCES players ON DELETE CASCADE,
  circuit INTEGER NOT NULL REFERENCES circuits ON DELETE CASCADE,
  driver INTEGER NOT NULL REFERENCES players ON DELETE CASCADE,
  crown INTEGER NOT NULL, time REAL NOT NULL, made INTEGER NOT NULL,
  seen INTEGER NOT NULL DEFAULT 0, UNIQUE(viewer,circuit));
CREATE INDEX IF NOT EXISTS community_feed ON community_calls(viewer,id DESC);
CREATE INDEX IF NOT EXISTS community_expiry ON community_calls(made);
CREATE INDEX IF NOT EXISTS community_caller ON community_calls(driver);
CREATE INDEX IF NOT EXISTS community_call_map ON community_calls(circuit);
CREATE TABLE IF NOT EXISTS community_receipts(
  circuit INTEGER NOT NULL REFERENCES circuits ON DELETE CASCADE,
  player INTEGER NOT NULL REFERENCES players ON DELETE CASCADE,
  stamp BLOB NOT NULL, PRIMARY KEY(circuit,player,stamp)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS community_receipts_driver ON community_receipts(player);`

const weather = new Set(['clear', 'rain', 'storm', 'fog', 'snow', 'wind'])
const lights = new Set(['day', 'gold', 'night', 'mist', 'aurora'])
const bounded = (x, max) => (Number.isInteger(x) && x >= 0 && x <= max ? x : 0)
const search = s =>
  '%' +
  s
    .trim()
    .toLowerCase()
    .slice(0, 30)
    .replace(/[\\%_]/g, '\\$&') +
  '%'

// Wilson lower bound. A single like is encouraging, but does not imply
// greater support than nine approvals among ten different finishers.
export function confidence(votes, drivers) {
  if (!votes || !drivers) return 0
  const p = Math.min(drivers, votes) / drivers,
    z = 1.96,
    q = z * z
  return (
    (p + q / (2 * drivers) - z * Math.sqrt((p * (1 - p) + q / (4 * drivers)) / drivers)) /
    (1 + q / drivers)
  )
}

// The verifier returns the exact last tick. Ignore unused commands beyond
// it, wire compression choices, upload attempts and the client's clock.
export function receipt(bytes, ticks) {
  const words = takeDrive(bytes)
  const used = Number.isSafeInteger(ticks) && ticks > 0 ? words.subarray(0, ticks) : words
  return finishStamp(putDrive(used))
}
export function finishStamp(bytes) {
  return createHash('sha256').update(bytes).digest().subarray(0, 16)
}

export function communityStore({ db, one, all, run, together, rules, now, hidden }) {
  db.exec(schema)
  const count = id => {
    const { drivers, votes } = one(
      `SELECT count(*) drivers,count(m.player) votes
       FROM best b JOIN circuits c ON c.id=b.track
       LEFT JOIN marks m ON m.circuit=b.track AND m.player=b.player AND m.kind='like'
       WHERE b.track=? AND b.kind='lap' AND b.rules=? AND b.span='a' AND b.player<>c.player`,
      id,
      rules,
    )
    run(
      'UPDATE community_cards SET drivers=?,votes=?,score=?,rules=? WHERE circuit=?',
      drivers,
      votes,
      confidence(votes, drivers),
      rules,
      id,
    )
  }
  const add = (id, plan, description = '', source = 0) => {
    run(
      `INSERT OR IGNORE INTO community_cards(circuit,route,weather,sky,rules,description,source) VALUES(?,?,?,?,?,?,?)`,
      id,
      outline(plan),
      weather.has(plan?.weather) ? plan.weather : 'clear',
      lights.has(plan?.sky) ? plan.sky : 'day',
      rules,
      description,
      (source && one('SELECT id FROM circuits WHERE id=? AND flags<?', source, hidden)?.id) || null,
    )
  }
  together(() => {
    // Backfill old compact map cards once, never during pagination. Process
    // at most 16 full plans at a time, without moving or deleting old data.
    let cursor = 0
    for (;;) {
      const rows = all(
        `SELECT c.id,c.plan FROM circuits c LEFT JOIN community_cards m ON m.circuit=c.id
        WHERE c.id>? AND m.circuit IS NULL ORDER BY c.id LIMIT 16`,
        cursor,
      )
      for (const c of rows) {
        cursor = c.id
        let plan
        try {
          plan = JSON.parse(c.plan)
        } catch {
          plan = {}
        }
        add(c.id, plan)
        count(c.id)
      }
      if (rows.length < 16) break
    }
    for (const m of all('SELECT circuit FROM community_cards WHERE rules<>?', rules))
      count(m.circuit)
  })
  function accept(id, player, stamp) {
    if (!stamp) return true
    return !!run(
      'INSERT OR IGNORE INTO community_receipts(circuit,player,stamp) VALUES(?,?,?)',
      id,
      player,
      stamp,
    ).changes
  }
  function passed(circuit, driver, time, before) {
    if (before !== undefined && before !== null && time >= before) return []
    const top = one(
      `SELECT player,time FROM best WHERE track=? AND kind='lap'
      AND rules=? AND span='a' ORDER BY time,made,player LIMIT 1`,
      circuit,
      rules,
    )
    const recipients = new Map()
    // An improvement while already ahead does not notify the same driver.
    const crossed = all(
      `SELECT b.player,b.time FROM follows a
      JOIN follows f ON f.player=a.other AND f.other=a.player
      JOIN best b ON b.player=a.other AND b.track=? AND b.kind='lap'
         AND b.rules=? AND b.span='a'
      WHERE a.player=? AND round(b.time*1000)>round(?*1000)
        AND round(b.time*1000)<=round(?*1000)`,
      circuit,
      rules,
      driver,
      time,
      before ?? 1e6,
    )
    for (const row of crossed) recipients.set(row.player, { ...row, crown: 0 })
    if (top && top.player !== driver && Math.round(top.time * 1000) > Math.round(time * 1000))
      recipients.set(top.player, { ...top, crown: 1 })
    return [...recipients.values()]
  }
  function finish(circuit, driver, time, before, recipients) {
    if (before == null) count(circuit)
    run(
      `DELETE FROM community_calls WHERE viewer=? AND circuit=? AND time>=?`,
      driver,
      circuit,
      time,
    )
    run(
      `UPDATE community_calls SET time=? WHERE circuit=? AND driver=? AND time>?`,
      time,
      circuit,
      driver,
      time,
    )
    for (const { player, crown } of recipients) {
      // A new overall record takes precedence over a friend crossing here.
      const old = one(
        'SELECT crown FROM community_calls WHERE viewer=? AND circuit=?',
        player,
        circuit,
      )
      if (old?.crown && !crown) continue
      run(
        `INSERT OR REPLACE INTO community_calls(viewer,circuit,driver,crown,time,made) VALUES(?,?,?,?,?,?)`,
        player,
        circuit,
        driver,
        crown,
        time,
        now(),
      )
      run(
        `DELETE FROM community_calls WHERE viewer=? AND id IN
        (SELECT id FROM community_calls WHERE viewer=? ORDER BY id DESC LIMIT -1 OFFSET ?)`,
        player,
        player,
        FEED,
      )
    }
  }
  function forgetPair(a, b) {
    run(
      'DELETE FROM community_calls WHERE crown=0 AND ((viewer=? AND driver=?) OR (viewer=? AND driver=?))',
      a,
      b,
      b,
      a,
    )
  }
  function star(player, id, on) {
    return together(() => {
      if (!on) run('DELETE FROM community_stars WHERE player=? AND circuit=?', player, id)
      else {
        if (!one('SELECT 1 FROM circuits WHERE id=? AND (player=? OR flags<?)', id, player, hidden))
          return { ok: false, text: 'This map is unavailable.' }
        if (!one('SELECT 1 FROM community_stars WHERE player=? AND circuit=?', player, id)) {
          if (one('SELECT count(*) n FROM community_stars WHERE player=?', player).n >= SAVED)
            return { ok: false, text: 'Remove a favorite to save another map.' }
          run('INSERT INTO community_stars VALUES(?,?,?)', player, id, now())
        }
      }
      return { ok: true, saved: on }
    })
  }
  const row = `p.name,p.tag,p.skin,b.time,b.rover AS kind,b.run AS ghost`
  function targets(track, player, challenge) {
    const on =
      "FROM best b JOIN players p ON p.id=b.player WHERE b.track=? AND b.kind='lap' AND b.span='a' AND b.rules=?"
    const me = player ? one(`SELECT ${row} ${on} AND b.player=?`, track, rules, player) : null
    const champion = one(
      `SELECT ${row} ${on} ORDER BY b.time,b.made,b.player LIMIT 1`,
      track,
      rules,
    )
    const next = me
      ? one(
          `SELECT ${row} ${on} AND b.time<? AND b.run IS NOT NULL
                    ORDER BY b.time DESC,b.made,b.player LIMIT 1`,
          track,
          rules,
          me.time,
        )
      : null
    const starred =
      !!player && !!one('SELECT 1 FROM community_stars WHERE player=? AND circuit=?', player, track)
    const rival = driverTag(challenge)
      ? one(`SELECT ${row} ${on} AND p.tag=?`, track, rules, challenge)
      : null
    const card = one('SELECT description,source FROM community_cards WHERE circuit=?', track)
    const source = card?.source
      ? one(
          `SELECT c.id,c.name,p.name AS author,p.tag FROM circuits c JOIN players p ON p.id=c.player WHERE c.id=? AND c.flags<?`,
          card.source,
          hidden,
        )
      : null
    return {
      saved: starred,
      description: card?.description ?? '',
      source: source ?? null,
      targets: {
        me: me ?? null,
        next: next ?? null,
        champion: champion ?? null,
        rival: rival ?? null,
      },
    }
  }
  const visible = '(c.flags<? OR c.player=?)'
  const calls = `FROM community_calls a JOIN circuits c ON c.id=a.circuit
     WHERE a.viewer=? AND a.made>=? AND ${visible}`
  const unread = player =>
    player
      ? one(`SELECT count(*) n ${calls} AND a.seen=0`, player, now() - LIFE, hidden, player).n
      : 0
  function seen(player, through) {
    run('UPDATE community_calls SET seen=1 WHERE viewer=? AND id<=?', player, through)
    return { ok: true, unread: unread(player) }
  }
  const orders = {
    new: 'c.id DESC',
    played: 'c.drives DESC,c.id DESC',
    rated: 'g.score DESC,g.votes DESC,c.id DESC',
    saved: 's.made DESC,c.id DESC',
    calls: 'a.id DESC',
  }
  function catalog(player, q) {
    const order = typeof q.sort === 'string' && Object.hasOwn(orders, q.sort) ? q.sort : 'new'
    const id =
      q.section === 'saved' || q.section === 'calls'
        ? q.section
        : order === 'saved' || order === 'calls'
          ? 'new'
          : order
    const mine = q.section === 'published'
    const find = search(typeof q.find === 'string' ? q.find : '')
    const region = Number.isInteger(q.region) && q.region >= 0 && q.region < 8 ? q.region : -1
    const sky = weather.has(q.weather) ? q.weather : ''
    const pace = ['quick', 'mid', 'long'].includes(q.pace) ? q.pace : ''
    const offset = bounded(q.offset, 1e6)
    const page = all(
      `SELECT c.id,c.name,c.region,c.theme,c.length,c.made AS "when",c.drives,
      g.route,g.weather,g.sky,g.description,g.drivers,g.votes AS likes,p.tag,p.name AS author,
      x.time AS mineTime,b.time AS record,u.name AS holder,u.tag AS holderTag,
      m.player IS NOT NULL AS liked,s.player IS NOT NULL AS saved,a.id AS callId,a.crown,
      a.seen,t.name AS challenger,t.tag AS challengerTag,a.time AS callTime,
      c.player=? AS owned
      FROM circuits c JOIN community_cards g ON g.circuit=c.id
      JOIN players p ON p.id=c.player
      LEFT JOIN best x ON x.track=c.id AND x.player=? AND x.kind='lap' AND x.rules=? AND x.span='a'
      LEFT JOIN best b ON b.track=c.id AND b.kind='lap' AND b.rules=? AND b.span='a' AND
        b.player=(SELECT player FROM best WHERE track=c.id AND kind='lap' AND rules=? AND span='a' ORDER BY time,made,player LIMIT 1)
      LEFT JOIN players u ON u.id=b.player
      LEFT JOIN marks m ON m.circuit=c.id AND m.kind='like' AND m.player=?
      LEFT JOIN community_stars s ON s.circuit=c.id AND s.player=?
      LEFT JOIN community_calls a ON a.circuit=c.id AND a.viewer=? AND a.made>=?
      LEFT JOIN players t ON t.id=a.driver
      WHERE ${visible}
        AND (?=0 OR c.player=?)
        AND (?=-1 OR c.region=?) AND (?='' OR g.weather=?)
        AND (?='%%' OR c.find LIKE ? ESCAPE '\\' OR lower(p.name) LIKE ? ESCAPE '\\' OR lower(p.tag) LIKE ? ESCAPE '\\')
        AND (?='' OR (?='quick' AND b.time<20) OR (?='mid' AND b.time>=20 AND b.time<40) OR (?='long' AND b.time>=40))
        AND (?=0 OR x.player IS NULL)
        ${id === 'saved' ? 'AND s.player IS NOT NULL' : id === 'calls' ? 'AND a.id IS NOT NULL' : ''}
      ORDER BY ${orders[id]} LIMIT ? OFFSET ?`,
      player,
      player,
      rules,
      rules,
      rules,
      player,
      player,
      player,
      now() - LIFE,
      hidden,
      player,
      +mine,
      player,
      region,
      region,
      sky,
      sky,
      find,
      find,
      find,
      find,
      pace,
      pace,
      pace,
      pace,
      +(q.fresh === true),
      PAGE + 1,
      offset,
    )
    const rows = page.slice(0, PAGE).map(r => ({
      id: r.id,
      name: r.name,
      region: r.region,
      theme: r.theme,
      length: Math.round(r.length),
      when: r.when,
      drives: r.drives,
      route: r.route,
      weather: r.weather,
      sky: r.sky,
      description: r.description,
      likes: r.likes,
      drivers: r.drivers,
      by: { name: r.author, tag: r.tag },
      mine: !!r.owned,
      time: r.mineTime,
      best: r.record ? { time: r.record, name: r.holder, tag: r.holderTag } : null,
      liked: !!r.liked,
      saved: !!r.saved,
      ...(id !== 'calls'
        ? {}
        : {
            call: {
              id: r.callId,
              crown: !!r.crown,
              name: r.challenger,
              tag: r.challengerTag,
              time: r.callTime,
              seen: !!r.seen,
            },
          }),
    }))
    return { rows, more: page.length > PAGE, unread: unread(player) }
  }
  return {
    add,
    count,
    catalog,
    targets,
    star,
    unread,
    seen,
    forgetPair,
    accept,
    passed,
    finish,
    tidy: () => run('DELETE FROM community_calls WHERE made<?', now() - LIFE),
  }
}
