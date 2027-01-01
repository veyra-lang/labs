// Telegram Mini Apps, third-party validation:
// https://core.telegram.org/bots/webapps#validating-data-for-third-party-use
// Only the platform's public key and the public bot ID are needed on this server.
import { createPublicKey, verify, createHash, createHmac, randomBytes } from 'node:crypto'
import { addVehicle, collection, STARTING_CREDITS, ROVER_PRICE } from '../rover-pack/collection.mjs'
import { career } from '../rover-pack/progress/model.mjs'
import { blank } from '../rover-pack/driver.mjs'

export const BOT_ID = '9002511066'
export const BOT_NAME = 'rovers_game'
const productionKey = createPublicKey({
  format: 'jwk',
  key: {
    kty: 'OKP',
    crv: 'Ed25519',
    x: Buffer.from(
      'e7bf03a2fa4602af4580703d88dda5bb59f32ed8b02a56c187fe7d34caed242d',
      'hex',
    ).toString('base64url'),
  },
})
const age = 5 * 60 * 1000,
  sessionLife = 12 * 60 * 60 * 1000
const digest = bytes => createHash('sha256').update(bytes).digest()
const text = (value, rule) => (typeof value === 'string' && rule.test(value) ? value : '')

// The injectable public key is used only by local tests. Clients may never
// select the environment, the key, the expected bot or the verifier.
export function telegramVerifier({ publicKey = productionKey, clock = Date.now } = {}) {
  return {
    authenticate(init) {
      if (typeof init !== 'string' || init.length > 8192 || !init) return null
      try {
        const fields = new URLSearchParams(init)
        const names = [...fields.keys()].sort()
        if (
          names.length > 32 ||
          new Set(names).size !== names.length ||
          names.some(k => !/^[a-zA-Z0-9_]{1,64}$/.test(k) || /[\r\n]/.test(fields.get(k)))
        )
          return null
        const sig = fields.get('signature')
        const epoch = fields.get('auth_date')
        if (!/^[0-9]{10}$/.test(epoch) || !text(sig, /^[A-Za-z0-9_-]{86}(?:==)?$/)) return null
        const startAt = Number(epoch) * 1000
        const now = clock()
        if (startAt > now + 30000 || now >= startAt + age) return null
        const data = [
          BOT_ID + ':WebAppData',
          ...names.filter(k => k !== 'hash' && k !== 'signature').map(k => k + '=' + fields.get(k)),
        ].join('\n')
        const signature = Buffer.from(sig, 'base64url')
        if (signature.length !== 64 || !verify(null, Buffer.from(data), publicKey, signature))
          return null
        const user = JSON.parse(fields.get('user'))
        if (!Number.isSafeInteger(user.id) || user.id <= 0 || user.is_bot === true) return null
        return {
          id: String(user.id),
          language: text(user.language_code, /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,2}$/),
          start: text(fields.get('start_param'), /^[A-Za-z0-9_-]{1,512}$/),
          stamp: digest(signature).toString('hex'),
          expires: startAt + age,
        }
      } catch {
        return null
      }
    },
  }
}
export function starter(seed) {
  const kind = seed.garage?.kind
  const fleet = collection()
  if (typeof kind !== 'string' || !addVehicle(fleet, kind)) throw Error('Choose a starter.')
  return career(
    { credits: STARTING_CREDITS - ROVER_PRICE, awards: {}, records: {}, pace: {} },
    blank(),
    fleet,
  )
}

// Separate platform identities. No Telegram ID, name, photo, signed launch
// payload or bearer credential is written to a profile or a public response.
export function miniAccounts({ db, one, run, together, now, create, addDevice, byId, progress }) {
  db.exec(`CREATE TABLE IF NOT EXISTS platform_salts(
    kind TEXT PRIMARY KEY, salt BLOB NOT NULL) WITHOUT ROWID;
 CREATE TABLE IF NOT EXISTS platform_ids(
    kind TEXT NOT NULL, handle BLOB NOT NULL, player INTEGER NOT NULL UNIQUE REFERENCES players ON DELETE CASCADE,
    PRIMARY KEY(kind,handle)) WITHOUT ROWID;
 CREATE TABLE IF NOT EXISTS platform_sessions(
    hash BLOB PRIMARY KEY REFERENCES keys(hash) ON DELETE CASCADE, expires INTEGER NOT NULL) WITHOUT ROWID;
 CREATE INDEX IF NOT EXISTS end_sessions ON platform_sessions(expires);
 CREATE TABLE IF NOT EXISTS mini_launches(
    stamp BLOB PRIMARY KEY, link BLOB NOT NULL, expires INTEGER NOT NULL) WITHOUT ROWID;
 CREATE INDEX IF NOT EXISTS end_launches ON mini_launches(expires);`)
  const salts = new Map()
  for (const name of ['telegram', 'steam']) {
    run('INSERT OR IGNORE INTO platform_salts VALUES(?,?)', name, randomBytes(32))
    salts.set(name, one('SELECT salt FROM platform_salts WHERE kind=?', name).salt)
  }
  // A roster change invalidates a cached session check, never an individual
  // driving packet. A device only rechecks the database after a revocation.
  let revision = 0
  const revoked = () => {
    revision++
  }
  const platform = id => one('SELECT kind FROM platform_ids WHERE player=?', id)?.kind
  const session = hash =>
    one('SELECT expires FROM platform_sessions WHERE hash=?', hash)?.expires ?? 0
  function trim() {
    const at = now()
    run('DELETE FROM mini_launches WHERE expires<=?', at)
    run(
      'DELETE FROM keys WHERE hash IN (SELECT hash FROM platform_sessions WHERE expires<=? LIMIT 100)',
      at,
    )
  }
  function open(verified, bind, name = 'telegram') {
    if (!salts.has(name)) return null
    const steam = name === 'steam'
    const privateId = (label, value) =>
      createHmac('sha256', salts.get(name))
        .update(label + '\\0')
        .update(value)
        .digest()
    if (
      !verified ||
      !text(bind, /^[0-9a-f]{32}$/) ||
      !text(verified.id, steam ? /^[1-9][0-9]{16,19}$/ : /^[1-9][0-9]{0,15}$/) ||
      !text(verified.stamp, /^[0-9a-f]{64}$/) ||
      !Number.isFinite(verified.expires) ||
      verified.expires <= now()
    )
      return null
    return together(() => {
      const stamp = Buffer.from(verified.stamp, 'hex')
      const link = privateId('browser', bind)
      const prior = one('SELECT link FROM mini_launches WHERE stamp=?', stamp)
      if (prior && !Buffer.from(prior.link).equals(link)) return null
      const handle = privateId('account', verified.id)
      const known = one('SELECT player FROM platform_ids WHERE kind=? AND handle=?', name, handle)
      const key =
        (steam ? 'st2_' : 'tg2_') +
        privateId('launch', verified.stamp + bind)
          .toString('base64url')
          .slice(0, 40)
      const hash = digest(key)
      let player
      if (prior && !session(hash)) return null
      if (!known) {
        player = create(hash, 'Racer', 0)
        run('INSERT INTO platform_ids VALUES(?,?,?)', name, handle, player.id)
      } else {
        player = byId(known.player)
        if (!session(hash)) {
          trim()
          // Keep recent devices usable without accumulating ephemeral keys.
          const removed = run(
            `DELETE FROM keys WHERE hash IN (
           SELECT s.hash FROM platform_sessions s JOIN keys k ON k.hash=s.hash
           WHERE k.player=? ORDER BY s.expires DESC,k.hash LIMIT -1 OFFSET 15)`,
            player.id,
          )
          if (removed.changes) revoked()
          if (!addDevice(player.id, hash)) return null
        }
      }
      run(
        'INSERT OR IGNORE INTO mini_launches(stamp,link,expires) VALUES(?,?,?)',
        stamp,
        link,
        verified.expires,
      )
      run('INSERT OR IGNORE INTO platform_sessions VALUES(?,?)', hash, now() + sessionLife)
      const rev = progress.head(player.id)?.rev ?? 0
      return {
        key,
        platform: name,
        id: player.id,
        tag: player.tag,
        name: player.name,
        language: verified.language || '',
        start: verified.start || '',
        rev,
        newDriver: !rev,
      }
    })
  }
  return {
    open,
    session,
    platform,
    trim,
    revoked,
    get revision() {
      return revision
    },
  }
}
