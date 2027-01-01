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
import { progressAPI } from './progress/api.mjs'
import { check as nameOf } from './names.mjs'
import { dayOf, division, letters } from './store.mjs'

const RUN = 128 * 1024 // bytes of inputs. A lap of a person has two or three thousand.
const PLAN = 32 * 1024
const LATE = 15 * 60000 // the challenge of yesterday is taken a little longer
const SAME = 0.0006 // times are shown with three digits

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
  const ghosts = new Map()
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
  const known = id => (id > 999 ? store.circuit(id) : null)
  function isTrack(id) {
    return Number.isInteger(id) && ((id >= 0 && id < world.list.length) || !!known(id))
  }
  const listed = p => ({
    tag: p.tag,
    name: p.name,
    skin: p.skin,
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
    if (typeof raw.inputs !== 'string' || raw.inputs.length > (RUN * 4) / 3) say('time')
    if (!Number.isFinite(raw.time) || raw.time < 3 || raw.time > 360) say('time')
    // A lap may have waited in the browser while the game changed. The time decides.
    const why = (raw.p ?? '') === print ? 'time' : 'rules'
    return { inputs: new Uint8Array(Buffer.from(raw.inputs, 'base64url')), time: raw.time, why }
  }
  /** Drive a run again. Throws unless it finishes in the time that was claimed. */
  async function drive(run, time, why = 'time') {
    const result = await races.check(run)
    if (!result || Math.abs(result.time - time) > SAME) say(why)
    return result
  }

  const answers = {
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
      const loadout = tidy(m.run.loadout)
      if (m.run.daily !== undefined) {
        const today = dayOf(clock())
        const { daily: day } = m.run
        if (day !== today && !(day === today - 1 && clock() % 864e5 < LATE)) say('day')
        const run = { ...challenge(day, loadout), inputs }
        if (run.track !== m.run.track) say('day')
        if (run.count && !Object.hasOwn(WRAPS, run.rule))
          no('old', 'This race has no table on the server yet.')
        const result = await drive(run, time, wrong)
        if (!store.byId(player.id) || c.player?.id !== player.id) say('gone')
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
      const run = { track, plan: known(track)?.plan, laps: 1, loadout, inputs }
      const result = await drive(run, time, wrong)
      if (!store.byId(player.id)) say('gone')
      const { rank, before, best } = store.record({
        ...run,
        player: player.id,
        kind: 'lap',
        time: result.time,
      })
      return { ok: true, rank, before, best }
    },
    /** The line of a run, never its inputs: nobody can hand in a lap of somebody else. */
    async ghost(c, m) {
      const id = whole(m.ghost, 1, 2 ** 48, 0)
      if (ghosts.has(id)) return ghosts.get(id)
      const r = id && store.ghost(id)
      if (!r) say('gone')
      budget(c, 3)
      const result = await races.check({
        track: r.track,
        plan: known(r.track)?.plan,
        laps: r.laps,
        ...(r.how ? JSON.parse(r.how) : {}),
        rule: r.rule,
        loadout: JSON.parse(r.loadout),
        inputs: new Uint8Array(r.inputs),
        path: true,
      })
      // Driven with an earlier simulation, the same inputs may leave the road today.
      if (!result || (r.print !== print && Math.abs(result.time - r.time) > SAME)) say('ghost')
      const path = Buffer.from(result.path).toString('base64url')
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
        sky: how?.sky ?? null,
      }
      const out = { name: r.name, tag: r.tag, skin: r.skin, time: r.time, path, view }
      if (ghosts.size > 300) ghosts.delete(ghosts.keys().next().value)
      ghosts.set(id, out)
      return out
    },
    player(c, m) {
      const p = typeof m.tag === 'string' ? store.byTag(m.tag.toUpperCase()) : null
      const profile = store.profile(p?.id ?? 0) ?? no('gone', 'There is no player with this tag.')
      if (profile.wrap && !allowedWrap(c, p.id)) delete profile.wrap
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
    friends(c) {
      if (!c.player) return []
      return store.friends(c.player.id).map(p => {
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
    follow(c, m) {
      const player = need(c)
      const other = typeof m.tag === 'string' ? store.byTag(m.tag.toUpperCase()) : null
      if (!other) no('gone', 'There is no player with this tag.')
      if (other.id === player.id) no('self', 'That is you.')
      if (store.follow(player.id, other.id, !!m.on) === false) no('full', 'Your list is full.')
      if (!m.on) {
        hall?.withdraw(store.published(other.id), player.id)
        hall?.withdraw(store.published(player.id), other.id)
        hall?.invites?.unfriend(player.id, other.id)
      }
      return { ok: true }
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
        for (const [ghost, g] of ghosts) if (g.tag === c.player.tag) ghosts.delete(ghost)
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
      const { inputs, time, why: wrong } = takeRun(m.run)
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
      const loadout = tidy(m.run.loadout)
      // Every circuit was finished once, by its author, on exactly this plan.
      const run = { track: 1000, plan, laps: 1, loadout, inputs }
      const result = await drive(run, time, wrong)
      const { length, region, theme } = world.build(plan)
      const id = store.publish({ player: player.id, name, plan, region, theme, length })
      store.record({ ...run, track: id, player: player.id, kind: 'lap', time: result.time })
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
    attach: h => (hall = h),
    async answer(c, m) {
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
