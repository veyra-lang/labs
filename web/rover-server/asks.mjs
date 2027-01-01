// Questions of a page: tables, runs, ghosts, players, friends, circuits. Every
// answer is worked out here from what the server knows; what a page says about
// itself is only a wish. A time counts when the server has driven the same
// inputs and got the same time.
import * as calendar from '../rover-pack/calendar.mjs'
import { RULES, WRAPS, loadout as tidy } from '../rover-pack/arena.mjs'
import { stillWebp } from '../rover-pack/paint/art.mjs'
import { visibleKit, standardCode, checkedWrap } from '../rover-pack/public-rover.mjs'
import { levelOf } from '../rover-pack/driver.mjs'
import { hashOf } from './hall.mjs'
import { transfers } from './transfers.mjs'
import { MAX_NOTE, noteOf } from '../rover-pack/community/meta.mjs'
import { finishStamp } from './community.mjs'
import { recordKit } from './record-kit.mjs'
import { progressAPI } from './progress/api.mjs'
import { packLine, previews, publicLine } from './archive.mjs'
import { matchesRecording, playback } from './recording.mjs'
import { check as nameOf } from './names.mjs'
import { dayOf, division, letters } from './store.mjs'

const RUN = 128 * 1024 // bytes of inputs. A lap of a person has two or three thousand.
const PLAN = 32 * 1024
const LATE = 15 * 60000 // the challenge of yesterday is taken a little longer

class No extends Error {
  constructor(why, text) {
    super(text)
    this.why = why
    this.text = text
  }
}
const no = (why, text) => {
  throw new No(why, text)
}
const TEXT = {
  offline: 'No connection.',
  rules: 'The game has a new version. Reload the page to get into the table.',
  time: 'The server got another time for this lap, so it does not count.',
  garage: 'Check that this rover and its parts have synced.',
  track: 'The server does not know this circuit.',
  slow: 'Too many at once. Try again in a minute.',
  day: 'This challenge is over.',
  who: 'This browser keeps no player. Allow the page to store data.',
  gone: 'This is not here any more.',
  ghost: 'This lap is from an earlier version of the game. Its ghost cannot drive any more.',
}
const say = why => no(why, TEXT[why])
const whole = (v, a, b, usual) => (Number.isInteger(v) && v >= a && v <= b ? v : usual)

export function asks({
  store,
  races,
  world,
  clock = Date.now,
  daily = calendar.daily,
  telegram = null,
  steam = null,
  print = '',
}) {
  let hall = null
  const spent = new Map() // address -> work asked for in this minute. Only in memory.
  let minute = 0
  /** Checks cost real time, so nobody may ask for too many. */
  function budget(c, cost, most = 60, group = '') {
    const now = Math.floor(clock() / 60000)
    if (now !== minute) spent.clear()
    minute = now
    const key = group + c.address + ':' + (c.player?.id ?? '')
    const sum = (spent.get(key) ?? 0) + cost
    if (sum > most) say('slow')
    spent.set(key, sum)
    if (races.waiting > 80) say('slow')
  }
  const need = c => hall.need(c) ?? say('who')

  const devices = transfers({ store, clock, need, no })
  const progress = progressAPI({
    store,
    clock,
    no,
    races,
    notify: (id, rev) => hall.changed(id, rev),
  })
  const ghosts = previews(clock)
  const pendingLines = new Map()
  // Only the owner's trusted devices and mutual friends may resolve the
  // private edition. Check at card lookup AND image fetch (access may change).
  const allowedWrap = (c, id) => {
    if (
      !id ||
      !c.key ||
      !c.same ||
      !c.player ||
      c.version !== 2 ||
      !c.open ||
      !store.progress.allowed(c.player.id, c.key)
    )
      return false
    const viewer = c.player.id
    return id === viewer || (store.follows(id, viewer) && store.follows(viewer, id))
  }
  function decide(c, m, legacy = false) {
    if (!c.open || !c.same || !c.key || c.version !== 2) say('who')
    const player = need(c)
    if (!store.progress.allowed(player.id, c.key)) say('who')
    const other = typeof m.tag === 'string' ? store.byTag(m.tag.toUpperCase()) : null
    if (!other) no('gone', 'There is no player with this tag.')
    if (other.id === player.id) no('self', 'That is you.')
    let action = m.action
    if (legacy) {
      const prior = store.relation(player.id, other.id)
      action = m.on
        ? prior === 'incoming'
          ? 'accept'
          : 'request'
        : prior === 'friends'
          ? 'remove'
          : 'cancel'
    }
    if (!['request', 'accept', 'decline', 'remove', 'cancel'].includes(action)) say('gone')
    budget(c, action === 'request' ? 3 : 1, 60, 'friendship:')
    const id = player.id,
      otherID = other.id
    const result = store.friendship(id, otherID, action)
    if (!result) no('full', 'This friend list is full.')
    if (result.changed) {
      if (action === 'remove') {
        hall?.withdraw(store.published(otherID), id)
        hall?.withdraw(store.published(id), otherID)
        hall?.invites?.unfriend(id, otherID)
      }
      hall?.social?.(id)
      hall?.social?.(
        otherID,
        action === 'request' || action === 'accept' ? action : '',
        player.name,
      )
    }
    return { ok: true, relation: result.state }
  }
  const known = id => (id > 999 ? store.circuit(id) : null)
  function isTrack(id) {
    return Number.isInteger(id) && ((id >= 0 && id < world.list.length) || !!known(id))
  }
  const listed = p => ({
    tag: p.tag,
    name: p.name,
    skin: p.skin,
    ...(p.country ? { country: p.country } : {}),
    division: division(p.rating, p.rated),
    ...(p.rated ? { rating: Math.round(p.rating) } : {}),
  })
  // The records of all circuits are the same for everybody and take fifty looks into the file.
  const FRESH = 10000
  const tops = new Map() // span -> { at, rows }
  function recordsOf(span) {
    const kept = tops.get(span)
    if (kept && clock() - kept.at < FRESH && clock() >= kept.at) return kept.rows
    const rows = store.records(world.list.length, span)
    tops.set(span, { at: clock(), rows })
    return rows
  }

  /** Derive every competition setting from the calendar, including tuning. */
  function challenge(day, own) {
    const d = daily(day, world.list.length)
    const road = d.day >= calendar.DAILY_GRID ? world.track({ track: d.track }) : null
    return {
      track: d.track,
      day,
      laps: d.laps,
      rule: d.rule,
      mode: 'daily',
      sky: d.sky,
      // Some days are a race against bots: the same ones for everybody.
      ...(calendar.RACES?.[d.rule]
        ? { count: calendar.RACES[d.rule].field, seed: day, skill: 1.2 }
        : {}),
      loadout: tidy(calendar.dayKit(d, own, road)),
    }
  }

  function takeRun(raw) {
    if (!raw || typeof raw !== 'object') say('time')
    if (raw.v !== RULES) say('rules')
    if (
      typeof raw.inputs !== 'string' ||
      !raw.inputs ||
      raw.inputs.length > (RUN * 4) / 3 ||
      !/^[A-Za-z0-9_+\/-]+={0,2}$/.test(raw.inputs)
    )
      say('time')
    if (!Number.isFinite(raw.time) || raw.time < 3 || raw.time > 360) say('time')
    // A lap may have waited in the browser while the game changed. The time decides.
    const why = (raw.p ?? '') === print ? 'time' : 'rules'
    return { inputs: new Uint8Array(Buffer.from(raw.inputs, 'base64url')), time: raw.time, why }
  }
  /** Drive a run again. Throws unless it finishes in the time that was claimed. */
  async function drive(run, time, why = 'time') {
    const result = await races.check({ ...run, canonical: true })
    if (!matchesRecording(result, time) || !result.commands?.length || result.commands.length > RUN)
      say(why)
    run.inputs = result.commands
    return result
  }

  function equipment(c, player, raw, event) {
    const checked = recordKit(store.progress, player.id, c.key, raw, event, !!c.mini)
    if (checked.why) say(checked.why)
    return checked.kit
  }
  function stillOwner(c, player) {
    return c.open && c.key && c.player?.id === player.id && store.byKey(c.key)?.id === player.id
  }
  const answers = {
    async steam(c, m) {
      const failure = () => no('login', 'Restart the game from your Steam Library.')
      if (
        !steam ||
        !c.open ||
        !c.same ||
        c.version !== 2 ||
        c.key ||
        c.player ||
        c.room ||
        c.miniLogin
      )
        failure()
      budget(c, 1, 20, 'steam:')
      c.miniLogin = true
      if (
        typeof m.ticket !== 'string' ||
        !m.ticket ||
        m.ticket.length > 8192 ||
        typeof m.bind !== 'string' ||
        !/^[0-9a-f]{32}$/.test(m.bind)
      )
        failure()
      const checked = await steam.authenticate(m.ticket)
      if (!checked || !c.open || c.player || c.room || c.key) failure()
      return store.mini.open(checked, m.bind, 'steam') ?? failure()
    },
    telegram(c, m) {
      if (
        !telegram ||
        !c.open ||
        !c.same ||
        c.version !== 2 ||
        c.key ||
        c.player ||
        c.room ||
        c.miniLogin
      )
        no('login', 'Reopen the game in Telegram.')
      budget(c, 1, 36, 'mini:')
      c.miniLogin = true
      if (
        typeof m.initData !== 'string' ||
        m.initData.length > 8192 ||
        typeof m.bind !== 'string' ||
        !/^[0-9a-f]{32}$/.test(m.bind)
      )
        no('login', 'Reopen the game in Telegram.')
      const checked = telegram.authenticate(m.initData)
      const ready = store.mini.open(checked, m.bind)
      if (!ready) no('login', 'Reopen the game in Telegram.')
      return ready
    },
    board(c, m) {
      const limit = whole(m.limit, 1, 100, 20)
      const offset = whole(m.offset, 0, 1e6, 0)
      const at = { player: c.player?.id, around: !!m.around, friends: !!m.friends, limit, offset }
      if (m.daily !== undefined) {
        const today = dayOf(clock())
        const day = whole(m.daily, today - 30, today + 1, -1)
        if (day < 0) say('day')
        return {
          ...store.board({ ...at, track: day, kind: 'daily', span: 'all' }),
          live: hall.dayCount(day),
          ...(m.standing === true && c.player ? { standing: store.placeOf(c.player) } : {}),
        }
      }
      if (!isTrack(m.track)) say('track')
      const kind = m.kind === 'race' ? 'race' : 'lap'
      const span = ['day', 'week'].includes(m.span) ? m.span : 'all'
      return store.board({ ...at, track: m.track, kind, span })
    },
    async submit(c, m) {
      const { inputs, time, why: wrong } = takeRun(m.run)
      const player = need(c)
      budget(c, 5)
      if (m.run.daily !== undefined) {
        const today = dayOf(clock())
        const { daily: day } = m.run
        if (day !== today && !(day === today - 1 && clock() % 864e5 < LATE)) say('day')
        const loadout = equipment(c, player, m.run.loadout, daily(day, world.list.length))
        const run = { ...challenge(day, loadout), inputs }
        if (run.track !== m.run.track) say('day')
        if (run.count && !Object.hasOwn(WRAPS, run.rule))
          no('old', 'This race has no table on the server yet.')
        const result = await drive(run, time, wrong)
        if (!stillOwner(c, player)) say('gone')
        // Repeated uploads, including simultaneous retries from two tabs,
        // must not add duplicate records or inflate the favourite track.
        const old = store.board({
          player: player.id,
          track: day,
          kind: 'daily',
          span: 'all',
          limit: 1,
          offset: 0,
        }).me
        if (old && old.time <= result.time)
          return { ok: true, rank: old.rank, before: old.time, best: false }
        const kept = { ...run, player: player.id, kind: 'daily', track: day, real: run.track }
        const { rank, before, best } = store.record({ ...kept, time: result.time })
        return { ok: true, rank, before, best }
      }
      const { track } = m.run
      if (!isTrack(track)) say('track')
      const verified = known(track)
      const loadout = equipment(c, player, m.run.loadout)
      const run = { track, plan: verified?.plan, laps: 1, loadout, inputs }
      const result = await drive(run, time, wrong)
      if (!stillOwner(c, player) || (track > 999 && !known(track))) say('gone')
      const {
        rank,
        before,
        best,
        mapFinish,
        mapReward,
        recipients = [],
      } = store.record({
        ...run,
        player: player.id,
        kind: 'lap',
        time: result.time,
        stamp: verified ? finishStamp(run.inputs) : undefined,
        claim: verified ? m.run.claim : undefined,
        onMapFinish:
          verified &&
          c.open &&
          c.key &&
          c.same &&
          c.version === 2 &&
          store.progress.allowed(player.id, c.key)
            ? facts => progress.mapFinish?.({ ...facts, length: verified.length, key: c.key })
            : undefined,
      })
      tops.clear()
      for (const id of recipients) hall?.social?.(id, 'challenge', player.name)
      if (mapReward?.rev) hall.changed(player.id, mapReward.rev)
      return {
        ok: true,
        rank,
        before,
        best,
        ...(mapFinish ? { mapFinish } : {}),
        ...(mapReward ? { mapReward } : {}),
      }
    },
    /** The line of a run, never its inputs: nobody can hand in a lap of somebody else. */
    async ghost(c, m) {
      const id = whole(m.ghost, 1, 2 ** 48, 0)
      if (!id || !store.hasRun(id)) {
        ghosts.delete(id)
        say('gone')
      }
      const cached = ghosts.get(id)
      budget(c, 1, 100, 'views:')
      if (cached) return publicLine(cached, m.encoding)
      if (pendingLines.has(id)) return publicLine(await pendingLines.get(id), m.encoding)
      budget(c, 3)
      if (pendingLines.size >= 12) say('slow')
      const render = async () => {
        const r = store.ghost(id)
        if (!r) say('gone')
        const run = {
          track: r.track,
          plan: known(r.track)?.plan,
          laps: r.laps,
          ...(r.how ? JSON.parse(r.how) : {}),
          rule: r.rule,
          loadout: JSON.parse(r.loadout),
          inputs: new Uint8Array(r.inputs),
          day: r.eventDay,
          path: true,
          nitro: true,
          contact: true,
        }
        let result, source
        for (const attempt of playback(run, r.print !== print)) {
          const checked = await races.check(attempt)
          if (!matchesRecording(checked, r.time)) continue
          result = checked
          source = attempt
          break
        }
        if (!result) say('ghost')
        const packed = await packLine(result.path)
        if (!store.hasRun(id)) say('gone')
        // Public replay metadata is allow-listed. No steering, garage
        // snapshot, uploaded decals, damage history or private car names.
        const { kind, skin, build, flag } = tidy(JSON.parse(r.loadout))
        const how = r.how ? JSON.parse(r.how) : null
        const view = {
          track: r.track,
          laps: r.laps,
          kind,
          skin,
          build,
          flag,
          daily: how?.mode === 'daily',
          ...(source.legacyMelt ? { legacyMelt: true } : {}),
          ...(source.legacyCoins ? { legacyCoins: true } : {}),
          // One visual bit per tick of the verified driver, no input words.
          ...(result.nitro?.length
            ? { nitro: Buffer.from(result.nitro).toString('base64url') }
            : {}),
          ...(result.contact?.length
            ? { contact: Buffer.from(result.contact).toString('base64url') }
            : {}),
          sky: how?.sky ?? null,
        }
        const out = {
          meta: { name: r.name, tag: r.tag, skin: r.skin, time: r.time, view },
          ...packed,
        }
        ghosts.set(id, out)
        return out
      }
      const run = render()
      pendingLines.set(id, run)
      try {
        return publicLine(await run, m.encoding)
      } finally {
        pendingLines.delete(id)
      }
    },
    player(c, m) {
      const p = typeof m.tag === 'string' ? store.byTag(m.tag.toUpperCase()) : null
      const profile = store.profile(p?.id ?? 0) ?? no('gone', 'There is no player with this tag.')
      if (profile.wrap && !allowedWrap(c, p.id)) delete profile.wrap
      if (c.player && p.id !== c.player.id) profile.friend = store.relation(c.player.id, p.id)
      return profile
    },
    roster(c, m) {
      if (!c.same || !c.open || c.version !== 2 || c.wire.late > 262144) say('gone')
      budget(c, 1, 120, 'roster:')
      if (!Array.isArray(m.tags) || m.tags.length > 8) return []
      const tags = [...new Set(m.tags)].filter(
        t => typeof t === 'string' && /^[A-Z2-9]{5}$/.test(t),
      )
      if (!tags.length) return []
      // A stamp is only a hint to request a published preview. publicWrap
      // checks the current edition, account and mutual following again.
      return store
        .roster(tags)
        .map(({ id, stamp, ...row }) =>
          stamp && c.player?.id !== id && allowedWrap(c, id) ? { ...row, wrap: stamp } : row,
        )
    },
    showcase(c, m) {
      if (
        !c.open ||
        !c.key ||
        !c.same ||
        c.version !== 2 ||
        !c.player ||
        m.tag !== c.player.tag ||
        !store.progress.allowed(c.player.id, c.key)
      )
        say('who')
      const id = c.player.id
      const previous = store.published(id)
      // Revocation always works, including while the private save is stale.
      if (m.action === 'clear') {
        if (previous) {
          store.clearWrap(id)
          hall?.withdraw?.(previous)
        }
        return { ok: true, wrap: null }
      }
      if (!['update', 'publish'].includes(m.action) || c.room?.status === 'racing') say('gone')
      const photo = m.action === 'publish'
      budget(c, photo ? 4 : 1, 90, 'showcase:')
      const src = photo && m.consent === true ? checkedWrap(m.image) : null
      if (photo && !src) no('image', 'Choose a valid rover paint preview.')
      const slot = typeof m.slot === 'string' && /^[a-f0-9]{32}$/.test(m.slot) ? m.slot : ''
      if (photo && !slot) no('image', 'Refresh the current rover first.')
      let kit = visibleKit(m.kit)
      if (!kit.kind || !kit.build) no('kit', 'No rover selected.')
      const saved = store.progress.current(id)
      if ((saved?.rev ?? 0) !== m.rev) no('stale', 'Sync your garage first.')
      if (saved) {
        const { garage, book } = saved.state
        const g = garage.fleet[garage.current]
        const real = visibleKit({ ...g, level: levelOf(book.xp).level })
        if (kit.kind !== real.kind || kit.skin !== real.skin) no('stale', 'Sync your garage first.')
        kit = real
      }
      const code = standardCode(m.stickers)
      const binding = JSON.stringify([
        kit.kind,
        kit.skin,
        Math.min(2, kit.build.turbine),
        slot,
        code,
      ])
      const wrap = store.showcase(id, kit, code, binding, src)
      if (previous && previous !== wrap) hall?.withdraw?.(previous)
      return { ok: true, wrap }
    },
    publicWrap(c, m) {
      if (
        !c.same ||
        !c.open ||
        c.version !== 2 ||
        typeof m.tag !== 'string' ||
        typeof m.stamp !== 'string' ||
        !/^[A-Z2-9]{20}$/.test(m.stamp) ||
        c.wire.late > 262144
      )
        say('gone')
      budget(c, 1, 120, 'wrap:')
      const p = store.byTag(m.tag)
      const image = p && allowedWrap(c, p.id) && store.publicWrap(p.id, m.stamp)
      if (!image) say('gone')
      hall?.seenWrap?.(c, m.stamp)
      return { image }
    },
    rename(c, m) {
      const player = need(c)
      const { name, why, text } = nameOf(m.name)
      if (why) no(why, text)
      if (!store.free(name, player.id))
        no('taken', 'This name looks like the name of a known driver.')
      const from = store.rename(player.id, name)
      if (from) {
        const days = Math.ceil((from - clock()) / 864e5)
        no('wait', `You can change your name again in ${days} day${days === 1 ? '' : 's'}.`)
      }
      hall.renew(player.id)
      return { ok: true, name, tag: player.tag }
    },
    invitation(c, m) {
      if (!hall.invites) say('old')
      budget(c, m.action === 'send' ? 5 : 1, 60, 'invites:')
      return hall.invites.request(c, m)
    },
    friends(c, m) {
      if (!c.player) return []
      return store
        .friends(c.player.id)
        .filter(p => !m?.mutual || p.mutual)
        .map(p => {
          const at = hall.where(p.id)
          // Mutual follows never grant access to an invitation-only room.
          const room = at?.room?.listed ? at.room : null
          return {
            ...listed(p),
            mutual: p.mutual,
            online: !!at,
            circuit: at?.circuit ?? null,
            ...(room ? { room: { code: room.code, track: room.track } } : {}),
          }
        })
    },
    avatars(c, m) {
      budget(c, 1, 150)
      if (!Array.isArray(m.tags)) return []
      const out = []
      for (const tag of new Set(m.tags.slice(0, 5))) {
        if (typeof tag !== 'string' || !/^[A-Z2-9]{5}$/.test(tag)) continue
        const p = store.byTag(tag)
        if (p) out.push([tag, store.avatar(p.id)])
      }
      return out
    },
    avatar(c, m) {
      budget(c, 5)
      const p = need(c)
      let v = m.value
      if (!Number.isInteger(v) || v < 0 || v >= 135) {
        const got = stillWebp(v, 8000)
        if (!got || got.width > 128 || got.width !== got.height) no('image', 'Try another picture.')
        v = got.src
      }
      store.setAvatar(p.id, v)
      hall.renew(p.id)
      return { ok: true, tag: p.tag }
    },
    self: c => hall.me(need(c)),
    country(c, m) {
      if (!c.open || !c.same || !c.key || c.version !== 2) say('who')
      budget(c, m.mode === undefined ? 1 : 4, 48, 'country:')
      const player = need(c)
      if (!store.progress.allowed(player.id, c.key)) say('who')
      if (m.mode !== undefined) {
        if (m.tag !== player.tag) say('who')
        if (!store.flags.set(player.id, m.mode, m.mode === 'auto' ? c.country : m.country))
          no('country', 'Choose a country from the list.')
        tops.clear()
        hall.renew(player.id)
      }
      const p = store.byId(player.id)
      return { tag: p.tag, mode: p.flag_mode, country: p.country || '', detected: c.country || '' }
    },
    countries(c, m) {
      budget(c, 1, 60, 'countries:')
      return store.flags.table(world.list.length, m.scope === 'community')
    },
    /** Those who follow this player and are not followed back. */
    fans: c => (c.player ? store.fans(c.player.id).map(listed) : []),
    /** Everybody who has raced against people, by rating. */
    drivers: (c, m) =>
      store.drivers({
        player: c.player?.id,
        around: !!m.around,
        limit: whole(m.limit, 1, 100, 50),
        offset: whole(m.offset, 0, 1e6, 0),
      }),
    /** The best lap on every circuit of the game, and where this player stands. */
    records(c, m) {
      const span = m.span === 'week' ? 'week' : 'all'
      return { rows: recordsOf(span), mine: c.player ? store.standings(c.player.id, span) : [] }
    },
    rooms: () => hall.listed(),
    requests(c) {
      if (!c.player || !c.open || !c.same || !store.progress.allowed(c.player.id, c.key))
        return { sent: [], received: [] }
      budget(c, 1, 80, 'requests:')
      const sent = store
        .friends(c.player.id)
        .filter(p => !p.mutual)
        .map(listed)
      return { sent, received: store.fans(c.player.id, 200).map(listed) }
    },
    friendship(c, m) {
      return decide(c, m)
    },
    // A legacy client can request and reciprocate. Removing a mutual
    // relationship withdraws both grants, including shared paint.
    follow(c, m) {
      const got = decide(c, m, true)
      return { ok: got.ok }
    },
    /** A code for another device. A new code replaces the old one, and it works once. */
    transfer: devices.request,
    progress: progress.request,
    recovery(c) {
      const player = need(c)
      budget(c, 10)
      const code = [letters(4), letters(4), letters(4), letters(4)].join('-')
      store.setRecovery(player.id, hashOf(code))
      return { code }
    },
    // The pre-migration code restores only a server profile. It must never
    // move a key bound to the current tab or copy its local balance.
    legacyDevice(c, m) {
      if (!c.same || c.version !== 2 || !c.key || !c.open || c.room)
        no('busy', 'Return to the garage and reconnect.')
      budget(c, 12)
      const invalid = () => no('code', 'This older code is not right, or it was already used.')
      if (typeof m.code !== 'string' || !/^([A-HJ-NP-Z2-9]{4}-){3}[A-HJ-NP-Z2-9]{4}$/.test(m.code))
        invalid()
      const hash = hashOf(m.code)
      const p = store.byRecovery(hash)
      if (!p) invalid()
      if (m.device === undefined)
        return { tag: p.tag, name: p.name, skin: p.skin, avatar: store.avatar(p.id) }
      if (m.tag !== p.tag || typeof m.device !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(m.device))
        invalid()
      const key = Buffer.from(m.device, 'base64url')
      if (store.byKey(key) || !store.recover(hash, key)) no('device', 'Cannot link this device.')
      return { ok: true }
    },
    recover(c, m) {
      if (!c.key) say('who')
      budget(c, 12) // five tries a minute, of 2^80 codes
      const code = String(m.code ?? '')
        .toUpperCase()
        .replace(/[^A-Z2-9]/g, '')
        .slice(0, 16)
      const player = store.recover(hashOf(code.match(/.{1,4}/g)?.join('-') ?? ''), c.key)
      if (!player) no('code', 'This code is not right, or it was used before.')
      hall.know(c, player.id)
      return { ok: true, me: hall.me(player) }
    },
    erase(c, m) {
      if (m.tag !== undefined && c.player?.tag !== m.tag) say('who')
      if (c.player) {
        const { id } = c.player
        if (!store.progress.allowed(id, c.key) && store.progress.head(id))
          no('who', 'Use a device linked with the original save.')
        ghosts.forget(c.player.tag)
        hall.invites?.erase(id)
        devices.erase(id)
        progress.erase(id)
        const old = store.published(id)
        store.erase(id)
        if (old) hall.withdraw?.(old)
        tops.clear()
        hall.renew(id)
      }
      return { ok: true }
    },

    // ---- circuits of players ----
    community(c, m) {
      if (!c.open || !c.same || c.version !== 2 || c.wire.late > 262144) say('gone')
      budget(c, 1, 120, 'community:')
      if (
        m.action === 'star' ||
        m.action === 'seen' ||
        m.section === 'saved' ||
        m.section === 'published' ||
        m.section === 'calls'
      )
        need(c)
      const viewer =
        c.key && c.player && store.progress.allowed(c.player.id, c.key) ? c.player.id : 0
      const id = whole(m.circuit, 1000, 2 ** 40, 0)
      if (m.action === 'targets' && id) return store.maps.targets(id, viewer, m.challenge)
      if (m.action === 'map') {
        const got = store.circuit(id, viewer)
        if (!got) say('gone')
        return { ...got, ...store.maps.targets(id, viewer, m.challenge) }
      }
      if (m.action === 'catalog') {
        if (['calls', 'saved', 'published'].includes(m.section) && !viewer) say('who')
        return store.maps.catalog(viewer, m)
      }
      if (!viewer) say('who')
      if (m.action === 'star' && id && typeof m.on === 'boolean')
        return store.maps.star(viewer, id, m.on)
      if (m.action === 'seen') {
        const result = store.maps.seen(viewer, whole(m.through, 1, 2 ** 48, 0))
        hall.social(viewer)
        return result
      }
      say('gone')
    },
    circuits(c, m) {
      return store.circuits({
        sort: m.sort,
        by: typeof m.by === 'string' ? m.by.toUpperCase() : null,
        find: typeof m.find === 'string' ? m.find.trim().slice(0, 30) : '',
        limit: whole(m.limit, 1, 50, 20),
        offset: whole(m.offset, 0, 1e6, 0),
        player: c.player?.id,
      })
    },
    circuit(c, m) {
      return store.circuit(whole(m.circuit, 1000, 2 ** 40, 0), c.player?.id) ?? say('gone')
    },
    async publish(c, m) {
      if (!world.build) no('old', 'This server takes no circuits.')
      const description = noteOf(m.description)
      if ([...description].length > MAX_NOTE) no('description', 'Use 150 characters or fewer.')
      const source = whole(m.source, 1000, 2 ** 40, 0)
      const submission = m.run === undefined ? null : takeRun(m.run)
      if (!submission && (!c.same || c.version !== 2 || m.rules !== RULES)) say('rules')
      const player = need(c)
      if (store.made(player.id) >= 50) no('full', 'You have 50 circuits here. Remove one first.')
      if (store.made(player.id, clock() - 864e5) >= 5) no('wait', 'Five circuits a day are enough.')
      budget(c, 15)
      const text = JSON.stringify(m.plan ?? null)
      if (text.length > PLAN) no('large', 'This circuit is too large.')
      const { name, why, text: words } = nameOf(m.plan?.name, 28)
      if (why) no(why, words)
      const plan = { ...JSON.parse(text), name }
      // Some of what the check says is only advice.
      const problems = (world.check?.(plan) ?? []).filter(p => p.stop)
      if (problems.length)
        return { ok: false, why: 'plan', text: problems[0].text, problems: problems.slice(0, 20) }
      const inspect = await races.check({ inspectRoad: true, plan })
      if (!inspect?.clear)
        no(
          'blocked',
          Number.isFinite(inspect?.stuck)
            ? 'The test rover stopped near ' + inspect.stuck + ' m. Check the route and try again.'
            : 'The test rover could not finish this map.',
        )
      const run = submission && {
        track: 1000,
        plan,
        laps: 1,
        loadout: equipment(c, player, m.run.loadout),
        inputs: submission.inputs,
      }
      const result = run ? await drive(run, submission.time, submission.why) : null
      if (!stillOwner(c, player)) say('gone')
      if (store.made(player.id) >= 50) no('full', 'You have 50 circuits here. Remove one first.')
      if (store.made(player.id, clock() - 864e5) >= 5) no('wait', 'Five circuits a day are enough.')
      const { length, region, theme } = world.build(plan)
      const id = store.publish({
        player: player.id,
        name,
        plan,
        region,
        theme,
        length,
        description,
        source,
      })
      if (run)
        store.record({
          ...run,
          track: id,
          player: player.id,
          kind: 'lap',
          time: result.time,
          stamp: finishStamp(run.inputs),
        })
      if (c.platform === 'steam') hall.renew(player.id)
      return { ok: true, id }
    },
    like(c, m) {
      const player = need(c)
      const id = whole(m.circuit, 1000, 2 ** 40, 0)
      const circuit = store.circuit(id, player.id)
      if (!circuit) say('gone')
      if (circuit.mine) no('self', 'Drivers cannot like their own circuit.')
      if (m.on && !store.hasLap(player.id, id)) no('drive', 'Finish a lap here first.')
      return { ok: true, likes: store.mark(id, 'like', player.id, !!m.on) }
    },
    flag(c, m) {
      const player = need(c)
      const id = whole(m.circuit, 1000, 2 ** 40, 0)
      const circuit = store.circuit(id, player.id)
      if (!circuit) say('gone')
      if (circuit.mine) no('self', 'Drivers cannot report their own circuit.')
      store.mark(id, 'flag', player.id, true)
      return { ok: true }
    },
    unpublish(c, m) {
      const own = store.circuit(whole(m.circuit, 1000, 2 ** 40, 0), c.player?.id)
      if (!own?.mine) say('gone')
      store.unpublish(own.id)
      return { ok: true }
    },
  }
  // Those whose answer has an `ok` say no with it, the others reject.
  const polite = new Set(['submit', 'rename', 'publish', 'follow', 'recover', 'like', 'flag'])

  return {
    devices,
    progress,
    trim: () => ghosts.sweep(),
    attach: h => (hall = h),
    async answer(c, m) {
      if (c.mini && ['transfer', 'recover', 'recovery', 'legacyDevice'].includes(m.what))
        return {
          why: 'separate',
          text:
            c.platform === 'steam'
              ? 'This profile belongs to Steam.'
              : 'This profile belongs to Telegram.',
        }
      if (!Object.hasOwn(answers, m.what))
        return { why: 'old', text: 'This server cannot do that.' }
      try {
        return { body: await answers[m.what](c, m) }
      } catch (error) {
        if (!(error instanceof No)) {
          this.log?.(error)
          return { why: 'broken', text: 'Something went wrong on the server.' }
        }
        const { why, text } = error
        return polite.has(m.what) ? { body: { ok: false, why, text } } : { why, text }
      }
    },
  }
}
