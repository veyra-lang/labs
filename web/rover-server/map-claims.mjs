// A one-device player receives the verified quote in the submit response.
// The network may drop just that packet. A retry can recover the original
// quote, never recompute it from a new personal best or a different time.
// The much smaller permanent proof ledger remains authoritative on expiry.
import { CLAIMS, claimId } from '../rover-pack/map-claims.mjs'

export const CLAIM_LIFETIME = 24 * 60 * 60 * 1000
const LIMIT = 8192
export function mapClaims({ db, one, run, now }) {
  db.exec(`
   CREATE TABLE IF NOT EXISTS community_delivery(
    id INTEGER PRIMARY KEY, player INTEGER NOT NULL, circuit INTEGER NOT NULL,
    stamp BLOB NOT NULL, claim TEXT NOT NULL, made INTEGER NOT NULL, payload TEXT NOT NULL,
    FOREIGN KEY(circuit,player,stamp) REFERENCES community_receipts(circuit,player,stamp) ON DELETE CASCADE,
    UNIQUE(circuit,player,stamp));
   CREATE INDEX IF NOT EXISTS community_delivery_player ON community_delivery(player,id DESC);
   CREATE INDEX IF NOT EXISTS community_delivery_age ON community_delivery(made);
 `)
  const tidy = () => run('DELETE FROM community_delivery WHERE made<=?', now() - CLAIM_LIFETIME)
  function keep(player, stamp, claim, mapFinish, mapReward) {
    if (!claimId(claim) || !mapReward?.local) return
    const row = run(
      'INSERT INTO community_delivery(player,circuit,stamp,claim,made,payload) VALUES(?,?,?,?,?,?)',
      player,
      mapFinish.track,
      stamp,
      claim,
      now(),
      JSON.stringify({ mapFinish, mapReward }),
    )
    run(
      `DELETE FROM community_delivery WHERE id IN
         (SELECT id FROM community_delivery WHERE player=? ORDER BY id DESC LIMIT -1 OFFSET ?)`,
      player,
      CLAIMS,
    )
    run('DELETE FROM community_delivery WHERE id<=?', Number(row.lastInsertRowid) - LIMIT)
  }
  function retry(player, track, stamp, claim) {
    if (!claimId(claim)) return null
    const row = one(
      'SELECT payload FROM community_delivery WHERE player=? AND circuit=? AND stamp=? AND claim=? AND made>?',
      player,
      track,
      stamp,
      claim,
      now() - CLAIM_LIFETIME,
    )
    return row ? JSON.parse(row.payload) : null
  }
  return { keep, retry, tidy }
}
