// Private per-driver state. No peer can address another driver's rows by
// supplying a tag. A purchase/replay receipt and its new state commit together.
import { randomBytes } from 'node:crypto'
import { readCareer } from '../../rover-pack/progress/model.mjs'
import { validManifest } from '../../rover-pack/progress/index-files.mjs'
export { hashName } from '../../rover-pack/progress/index-files.mjs'
import { packBytes, readState } from '../archive.mjs'
import { settleRace } from './career.mjs'

export const PROGRESS_SCHEMA = `
CREATE TABLE IF NOT EXISTS careers(
 player INTEGER PRIMARY KEY REFERENCES players ON DELETE CASCADE,
 rev INTEGER NOT NULL, updated INTEGER NOT NULL, state TEXT NOT NULL,
 files TEXT NOT NULL DEFAULT '{}', vault BLOB NOT NULL, racedUntil INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS career_receipts(
 player INTEGER NOT NULL REFERENCES careers ON DELETE CASCADE, receipt TEXT NOT NULL,
 proof BLOB, rev INTEGER NOT NULL, result TEXT NOT NULL,
 PRIMARY KEY(player,receipt)) WITHOUT ROWID;
CREATE UNIQUE INDEX IF NOT EXISTS race_proofs ON career_receipts(player,proof) WHERE proof IS NOT NULL;
CREATE TABLE IF NOT EXISTS career_files(
 player INTEGER NOT NULL REFERENCES careers ON DELETE CASCADE, digest TEXT NOT NULL,
 bytes BLOB NOT NULL, added INTEGER NOT NULL, PRIMARY KEY(player,digest)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS profile_keys(
 hash BLOB PRIMARY KEY REFERENCES keys ON DELETE CASCADE) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS career_history(
 player INTEGER NOT NULL REFERENCES careers ON DELETE CASCADE, rev INTEGER NOT NULL,
 state TEXT NOT NULL, made INTEGER NOT NULL, PRIMARY KEY(player,rev)) WITHOUT ROWID;
`
export const FILE_LIMIT = 40 * 1024 * 1024
export const MAX_STATE = 384 * 1024
const STAGING = 2 * FILE_LIMIT
const fail = why => ({ ok: false, why })
const expired = 24 * 3600 * 1000

export function progressStore({ one, all, run, together, now }) {
  const head = id => one('SELECT rev,updated FROM careers WHERE player=?', id)
  const current = id => {
    const row = one('SELECT rev,updated,state,files FROM careers WHERE player=?', id)
    return row
      ? {
          rev: row.rev,
          updated: row.updated,
          state: readState(row.state, MAX_STATE),
          files: JSON.parse(row.files),
        }
      : null
  }
  const allowed = (id, key) =>
    !!one(
      'SELECT 1 FROM keys k WHERE k.hash=? AND k.player=? AND NOT EXISTS(SELECT 1 FROM profile_keys p WHERE p.hash=k.hash)',
      key,
      id,
    )
  const linked = id =>
    one(
      'SELECT COUNT(*) AS n FROM keys k WHERE k.player=? AND NOT EXISTS(SELECT 1 FROM profile_keys p WHERE p.hash=k.hash)',
      id,
    ).n > 1
  function begin(id, seed) {
    return together(() => {
      if (head(id)) return fail('exists')
      const saved = readCareer(seed)
      const raw = JSON.stringify(saved)
      if (Buffer.byteLength(raw) > MAX_STATE) return fail('full')
      run(
        'INSERT INTO careers(player,rev,updated,state,vault,racedUntil) VALUES(?,1,?,?,?,?)',
        id,
        now(),
        packBytes(raw),
        randomBytes(32),
        now(),
      )
      return { ok: true, rev: 1 }
    })
  }
  const receipt = (id, code) => {
    const r = one('SELECT result,rev FROM career_receipts WHERE player=? AND receipt=?', id, code)
    return r ? { ...JSON.parse(r.result), rev: r.rev, again: true } : null
  }
  const seen = (id, proof) =>
    !!one('SELECT 1 FROM career_receipts WHERE player=? AND proof=?', id, proof)
  function update(id, row, change) {
    const raw = JSON.stringify(row.state)
    if (Buffer.byteLength(raw) > MAX_STATE) return fail('full')
    // A small rolling history is retained independently of live save slots.
    run(
      'INSERT INTO career_history SELECT player,rev,state,updated FROM careers WHERE player=?',
      id,
    )
    run('DELETE FROM career_history WHERE player=? AND rev<=?', id, row.rev - 4)
    run(
      'UPDATE careers SET rev=rev+1, updated=?, state=?, files=? WHERE player=?',
      now(),
      packBytes(raw),
      JSON.stringify(row.files),
      id,
    )
    return { ...change, rev: row.rev + 1 }
  }
  // Never grant more completed simulated time than could have elapsed.
  // Offline races earn time while disconnected. Allow clock/network jitter,
  // and two devices playing independently with no duplicate replays.
  function apply(id, code, proof, mutate, duration = 0) {
    return together(() => {
      const old = receipt(id, code)
      if (old) return old
      const row = current(id)
      if (!row) return fail('missing')
      if (proof && seen(id, proof)) return fail('duplicate')
      const previous =
        duration && one('SELECT racedUntil FROM careers WHERE player=?', id).racedUntil
      const until = previous + Math.ceil(duration / 2)
      if (duration && until > now() + 15000) return fail('early')
      const result = mutate(row.state)
      // Insufficient funds are terminal for this operation. Replaying an
      // old offline purchase later must not spend newly earned money.
      const next = result.ok ? update(id, row, result) : { ...result, rev: row.rev }
      if (next.ok && duration) run('UPDATE careers SET racedUntil=? WHERE player=?', until, id)
      if (next.why !== 'full')
        run(
          'INSERT INTO career_receipts VALUES(?,?,?,?,?)',
          id,
          code,
          result.ok ? proof : null,
          next.rev,
          JSON.stringify(result),
        )
      return next
    })
  }
  const byteSize = (id, key) =>
    one('SELECT length(bytes) AS n FROM career_files WHERE player=? AND digest=?', id, key)?.n
  const total = id =>
    one('SELECT COALESCE(sum(length(bytes)),0) AS n FROM career_files WHERE player=?', id).n
  const collect = (id, files, until) => {
    const live = new Set(Object.values(files))
    for (const { digest } of all(
      'SELECT digest FROM career_files WHERE player=? AND added<?',
      id,
      until,
    ))
      if (!live.has(digest)) run('DELETE FROM career_files WHERE player=? AND digest=?', id, digest)
  }
  function stage(id, digest, bytes) {
    if (byteSize(id, digest)) return true
    const row = current(id)
    if (!row) return false
    if (total(id) + bytes.length > STAGING) {
      collect(id, row.files, now() - 120000)
      if (total(id) + bytes.length > STAGING) return false
    }
    run('INSERT INTO career_files VALUES(?,?,?,?)', id, digest, bytes, now())
    return true
  }
  function publish(id, rev, files, edit) {
    return together(() => {
      const row = current(id)
      if (!row || row.rev !== rev) return fail('stale')
      if (files !== undefined) {
        if (!validManifest(files)) return fail('files')
        let size = 0
        for (const key of Object.values(files)) {
          const n = byteSize(id, key)
          if (!n) return fail('missing-file')
          size += n
          if (size > FILE_LIMIT) return fail('full')
        }
        row.files = files
      }
      if (!edit(row.state)) return fail('change')
      return update(id, row, { ok: true })
    })
  }
  return {
    head,
    current,
    allowed,
    linked,
    begin,
    receipt,
    seen,
    apply,
    publish,
    stage,
    byteSize,
    vault: id =>
      Buffer.from(one('SELECT vault FROM careers WHERE player=?', id).vault).toString('base64url'),
    part: (id, digest, start, n) =>
      one(
        'SELECT substr(bytes,?,?) AS data FROM career_files WHERE player=? AND digest=?',
        start + 1,
        n,
        id,
        digest,
      )?.data,
    grant: hash => run('DELETE FROM profile_keys WHERE hash=?', hash),
    restrict: hash => run('INSERT OR IGNORE INTO profile_keys(hash) VALUES(?)', hash),
    online(id, ref, runData) {
      if (!head(id)) return null
      return apply(id, 'online/' + ref, null, state =>
        settleRace(state, runData, Math.floor(now() / 86400000)),
      )
    },
    tidy() {
      const past = now() - expired
      for (const { player, files } of all(
        'SELECT player,files FROM careers WHERE player IN (SELECT DISTINCT player FROM career_files WHERE added<?)',
        past,
      ))
        collect(player, JSON.parse(files), past)
    },
  }
}
