// Home, Time attack, online, tables of laps, achievements.
// Called once, after the hooks in pack.mjs exist. It may add hooks and wrap old ones.
import { ACHIEVEMENTS, earlier } from './achievements.mjs'
import { align, chosen, ghostsFor, inherit, medal, splitsFrom, splitsOf, worth } from './attack.mjs'
import { pick } from './calendar.mjs'
import { shine } from './decals.mjs'
import { decode, encode, line } from './duel.mjs'
import { focus } from './focus.mjs'
import { gates } from './gates.mjs'
import { pages, REACTIONS } from './pages.mjs'
import { rooms } from './rooms.mjs'
import { skyFor } from './calendar.mjs'
import { clock, timed } from './splits.mjs'

const NAME = /^[\p{L}\p{M}\p{N}_. '’-]{1,16}$/u
const ITEMS = { cells: true, nuts: true }

export function menus(host, pack) {
  const { ui, list } = host
  const { profile, save, acts, screens } = pack
  const page = pages(host, pack)
  const net = rooms(host, pack)
  const $ = s => ui.querySelector(s)
  const now = () => host.now?.() ?? Date.now()
  const shotOf = id => host.shot(id)
  const later = (fn, ms = 30) => setTimeout(fn, ms)
  let sharing = false
  pack.sharing = () => sharing
  pack.menus = { page, net }

  // ---- Time attack: one circuit ----
  // What is known about the circuit on the screen: ghosts, table, reference.
  let at = null
  function circuit(id) {
    if (at?.id === id) return at
    const track = host.circuit(id)
    const friend = pack.friend?.track === id ? pack.friend : null
    at = {
      id,
      track,
      marks: splitsOf(track),
      reference: 0,
      best: undefined, // the line of the own best lap: undefined until read
      rows: [], // rows of other players that have a ghost
      lines: new Map(), // ghosts from the server by id
      rival: null, // a row that the player picked from the table
      friend,
      tab: null,
    }
    const { sample } = track
    void sample
    return at
  }
  const reference = c => (c.reference ||= pack.reference(c.id))
  /** Where the grid stands: a drawn lap must start there. */
  const gridOf = c =>
    (c.grid ??= host.sim(host.wasm(), c.track, { players: [host.kit()], laps: 1 }).cars[0].progress)
  const choices = c => {
    const all = ghostsFor({
      best: profile.laps[c.id],
      author: c.reference || undefined,
      friend: c.friend,
      me: net.me,
      rows: c.rows,
    })
    if (c.rival)
      all.unshift({ id: 'rival', name: c.rival.name, time: c.rival.time, ghost: c.rival.ghost })
    return all
  }
  const wanted = c =>
    c.rival
      ? all => all[0]
      : all => chosen(all, c.friend && !c.want ? 'friend' : (c.want ?? profile.chase))
  const picked = c => {
    const all = choices(c)
    return c.want ? (all.find(g => g.id === c.want) ?? chosen(all, c.want)) : wanted(c)(all)
  }
  /** The line of a ghost: 30 poses a second. */
  async function lineOf(c, ghost) {
    if (ghost.id === 'best') return (c.best ??= (await host.store('ghost-' + c.id)) ?? null)
    if (ghost.id === 'author') return pack.author(c.id).line
    const shape = path =>
      Array.isArray(path?.[0])
        ? path
        : align(line(c.track, path).slice(1), gridOf(c), c.track.length)
    if (ghost.id === 'friend') return (c.friend.line ??= shape(c.friend.path))
    if (!ghost.ghost) return null
    if (!c.lines.has(ghost.ghost)) {
      const got = await net.ask('ghost', null, ghost.ghost)
      if (!got?.path?.length) return null
      c.lines.set(ghost.ghost, shape(got.path))
    }
    return c.lines.get(ghost.ghost)
  }
  async function chaseOf(c) {
    reference(c)
    const ghost = picked(c)
    if (!ghost?.time) return null
    const poses = await lineOf(c, ghost)
    return { ...ghost, line: poses, splits: poses ? splitsFrom(poses, c.marks) : [] }
  }

  pack.plans.trial = () => {
    const c = circuit(at?.id ?? host.profile().track)
    return {
      track: c.id,
      count: 1,
      laps: 1,
      skill: 2,
      seed: 7,
      turbo: true,
      items: ITEMS,
      flight: !profile.runs[c.id],
      reference: reference(c),
      marks: c.marks,
      display: clock,
    }
  }
  /** The game asks for the ghost when the stage stands. */
  pack.ghost = async race => {
    const c = circuit(race.track.id)
    race.chase = await chaseOf(c)
    c.shown = race.chase?.line
    return race.chase?.line
  }
  const begin = pack.begin
  pack.begin = race => {
    const out = begin(race)
    if (race.mode === 'trial') timed(race, race.plan.marks)
    return out
  }
  /** The same lap again, at once: no loading, no menu. */
  pack.restart = () => {
    const race = host.race()
    if (!race?.local || race.net || race.mode === 'test') return false
    if (!['race', 'pause', 'award'].includes(host.screen())) return false
    pack.leaveReplay()
    if (race.mode === 'trial') {
      const c = circuit(race.track.id)
      if (race.next !== undefined) race.chase = race.next
      race.next = undefined
      if (race.chase?.line !== c.shown) host.stage().setGhost(race.chase?.line)
      c.shown = race.chase?.line
    }
    Object.assign(race, { run: null, settled: null, link: null, rank: '' })
    host.again(race, 1)
    return true
  }
  acts.restart = () => {
    if (!pack.restart()) return false
  }

  // One key restarts: R, Backspace or Delete, as in other time trial games.
  addEventListener(
    'keydown',
    e => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.target.matches?.('input,select,textarea')) return
      if (e.key === 'Escape') {
        if (closeCard()) e.stopImmediatePropagation()
        else if (host.screen() === 'lobby') seeking = null
        return
      }
      const race = host.race()
      if (race?.mode !== 'trial' || !['KeyR', 'Backspace', 'Delete'].includes(e.code)) return
      if (!['race', 'pause', 'award'].includes(host.screen())) return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (!e.repeat) pack.restart()
    },
    true,
  )
  const input = pack.input
  let asked = false
  pack.input = (race, state) => {
    if (race.mode === 'trial') {
      // Y on a controller restarts. Nothing else puts the rover back on the road here.
      if (state.recover && !asked) queueMicrotask(pack.restart)
      asked = state.recover
      state.recover = false
    }
    return input(race, state)
  }

  /** Before the game counts a finished run: medal, ghost gaps, the record. */
  pack.finish = (race, run) => {
    if (race.mode === 'bots') {
      const step = run.place === 1 ? 0.25 : run.place <= 3 ? 0.05 : -0.2
      profile.rivals = Math.max(0, Math.min(2, profile.rivals + step))
    }
    if (race.mode !== 'trial') return
    const c = circuit(race.track.id)
    const { chase } = race
    run.medal = medal(run.finished, race.plan.reference)
    if (!run.finished) return
    const gaps = race.splits.map((t, k) => t - (chase?.splits?.[k] ?? NaN))
    run.chase = chase?.time ? { id: chase.id, time: chase.time, gaps } : null
    const before = profile.laps[c.id]
    if (!before || run.finished < before) c.best = race.line
    race.link = encode({
      track: race.track,
      time: run.finished,
      name: host.profile().name,
      skin: race.players[0].loadout.skin,
      path: race.local.actual.trace,
    })
    later(async () => {
      race.next = await chaseOf(c)
      await submit(race, c, !before || run.finished < before)
    })
  }
  async function submit(race, c, better) {
    if (!better || !net.can('boards')) return
    const { actual, inputs } = race.local
    const { run } = race
    const answer = await net.ask(
      'submit',
      { ok: false },
      {
        track: c.id,
        laps: 1,
        loadout: race.players[0].loadout,
        inputs: inputs.slice(0, actual.tick),
        time: run.finished,
        bestLap: run.bestLap,
      },
    )
    if (race.run !== run) return
    race.rank = answer.ok
      ? `World <b>${answer.rank}</b>${answer.before && answer.before > answer.rank ? ` <em class="ahead">▲ ${answer.before - answer.rank}</em>` : ''}`
      : ''
    const node = $('#rank')
    if (node) node.innerHTML = race.rank
    await table(c, 'around')
    race.next = await chaseOf(c)
  }

  // ---- tables ----
  const TABS = [
    ['day', 'Day', { span: 'day' }],
    ['week', 'Week', { span: 'week' }],
    ['all', 'All', { span: 'all' }],
    ['around', 'Near me', { span: 'all', around: true }],
    ['friends', 'Friends', { span: 'all', friends: true }],
  ]
  async function table(c, tab) {
    const [, , query] = TABS.find(t => t[0] === tab)
    const got = await net.ask('board', null, {
      track: c.id,
      kind: 'lap',
      limit: 10,
      offset: 0,
      ...query,
    })
    if (got)
      for (const r of got.rows)
        if (r.ghost && !c.rows.some(x => x.ghost === r.ghost)) c.rows.push(r)
    return got
  }
  let shown = { rows: [] }
  async function fill(c, tab) {
    c.tab = tab
    const node = $('#board')
    if (!node) return
    if (!net.can('boards')) {
      node.innerHTML = page.own(
        c.id,
        net.link === 'off' ? 'World table: no connection.' : 'There is no world table yet.',
      )
      return
    }
    node.innerHTML = page.board({ busy: true })
    const got = await table(c, tab)
    if (at !== c || c.tab !== tab || !$('#board')) return
    shown = got ?? { rows: [], why: 'No connection.' }
    $('#board').innerHTML = page.board(shown, now())
    ghostBox(c)
  }
  const ghostBox = c => {
    const node = $('#ghost')
    if (node && at === c) node.innerHTML = page.ghostPick(picked(c), choices(c).length > 1)
  }

  // ---- pages ----
  pack.home = () => host.garage(page.home(net), 'home')
  screens.home = pack.home
  screens.circuits = region => {
    inheritOld()
    const here = list[host.profile().track]?.region ?? 0
    host.menu(page.circuits(region ?? here), 'circuits', shotOf(host.profile().track))
    measure()
  }
  screens.track = id => {
    const c = circuit(id)
    inheritOld()
    host.aim(id)
    const boards = net.can('boards')
    const tabs = boards
      ? TABS.filter(([t]) => t !== 'friends' || net.can('friends')).map(([t, name]) => [t, name])
      : [['own', 'Your laps']]
    host.menu(
      page.circuit({
        track: c.track,
        reference: c.reference,
        tabs,
        tab: boards ? (c.tab ?? 'all') : 'own',
        table: '',
        ghost: c.reference ? picked(c) : null,
        ghosts: choices(c).length,
      }),
      'circuit',
      shotOf(id),
    )
    fill(c, c.tab && c.tab !== 'own' && boards ? c.tab : boards ? 'all' : 'own')
    // The author lap takes a moment to drive, so the page stands first.
    later(() => {
      if (at !== c) return
      reference(c)
      settleOld(id, c.reference)
      const node = $('#ladder')
      if (node) node.innerHTML = page.ladder(c.reference, profile.laps[id])
      ghostBox(c)
    }, 60)
  }
  /** Best laps from before Time attack count from now on. */
  let known = false
  function inheritOld() {
    if (known) return
    known = true
    inherit(profile, host.profile().pace)
    save()
  }
  function settleOld(id, time) {
    const has = worth(medal(profile.laps[id], time))
    if (has > (profile.tops[id] || 0)) {
      profile.tops[id] = has
      save()
      return true
    }
    return false
  }
  /** Medals of old laps, one circuit at a time while the list is open. */
  function measure() {
    const id = Object.keys(profile.laps).find(
      k => !profile.tops[k] && !measure.done.has(k) && list[k],
    )
    if (id === undefined) return
    measure.done.add(id)
    later(() => {
      if (host.screen() !== 'circuits') return measure.done.delete(id)
      if (settleOld(+id, pack.reference(+id))) {
        const node = $(`[data-track="${id}"] .medal-art`)
        if (node)
          node.outerHTML = page.medal(['bronze', 'silver', 'gold', 'author'][profile.tops[id] - 1])
      }
      measure()
    }, 120)
  }
  measure.done = new Set()

  screens.player = () => {
    host.garage(page.player({ me: net.me, card: pack.menus.mine }), 'player', 'garage')
    if (net.me?.tag && net.can('profiles') && !pack.menus.mine)
      net.ask('player', null, net.me.tag).then(card => {
        pack.menus.mine = card
        if (card && host.screen() === 'player') screens.player()
      })
  }
  let decalNow = null
  screens.achievements = () => {
    host.garage(page.achievements(decalNow), 'achievements', 'garage')
  }
  screens.name = () => {
    host.garage(page.name(), 'name', 'garage')
    if (!host.settings().touch) $('#new-name')?.focus()
  }

  // ---- names ----
  async function rename(name) {
    const own = host.profile()
    const text = name.trim()
    if (!text || text === own.name) return true
    if (!NAME.test(text)) {
      host.notice('Use letters and numbers, up to 16.')
      return false
    }
    own.name = text
    host.credit(0)
    if (net.can('profiles')) {
      const got = await net.ask('rename', null, text)
      if (got && !got.ok) host.notice(got.why ?? 'This name is taken.')
      else if (got?.name) own.name = got.name
    }
    return true
  }
  acts['name-save'] = async () => {
    if (!(await rename($('#new-name')?.value ?? ''))) return
    profile.seen.name = true
    save()
    pack.home()
  }
  acts['name-skip'] = () => {
    profile.seen.name = true
    save()
    pack.home()
  }
  ui.addEventListener('change', e => {
    if (e.target.id === 'call-sign' && host.screen() === 'player')
      rename(e.target.value).then(() => (e.target.value = host.profile().name))
  })
  ui.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return
    if (e.target.id === 'new-name') acts['name-save']()
    else if (e.target.id === 'ticket') acts.join()
    else if (e.target.id === 'call-sign') e.target.blur()
    else return
    e.stopPropagation()
  })

  // ---- online ----
  let seeking = null
  pack.online = mode => {
    // The search ended without a room: race bots instead and say so.
    if (seeking?.kind === 'queue' && !seeking.met) return bots()
    const code =
      mode === 'code' && !seeking ? (new URLSearchParams(location.search).get('room') ?? '') : ''
    seeking = null
    host.menu(page.online({ link: net.link, friends: [] }), 'online', shotOf(40))
    if (code) $('#ticket').value = code.toUpperCase()
    if (net.can('friends'))
      net.ask('friends', []).then(friends => {
        if (host.screen() === 'online' && friends.length && !$('#ticket').value)
          host.menu(page.online({ link: net.link, friends }), 'online', shotOf(40))
      })
  }
  screens.online = () => pack.online('hub')
  let last = []
  function bots() {
    seeking = null
    const free = list.filter(c => !last.includes(c.id))
    const next = pick(free, Math.random)
    last = [...last, next.id].slice(-Math.min(12, list.length - 1))
    pack.plans.bots = () => ({
      track: next.id,
      count: 6,
      laps: Math.max(2, next.laps),
      skill: Math.round(profile.rivals),
      seed: 1 + Math.floor(Math.random() * 1e9),
      turbo: true,
      items: ITEMS,
      sky: skyFor(next.region, Math.random),
      note: 'Bots, no connection',
    })
    later(() => host.start('bots'), 0)
  }
  async function seek(kind, options = {}) {
    if (net.link === 'off') {
      if (kind === 'queue') return bots()
      return host.notice('No connection.')
    }
    const me = (seeking = { kind, met: false })
    if (pack.net?.join) {
      const got = await (kind === 'host'
        ? pack.net.host(options)
        : pack.net.join(
            kind === 'queue' ? { kind: 'quick' } : { kind: 'code', code: options.code },
          ))
      if (got && got.ok === false && seeking === me) {
        if (kind === 'queue') return bots()
        seeking = null
        host.notice(
          got.why === 'offline' ? 'No connection.' : (got.why ?? 'This room is not open.'),
        )
        screens.online()
      }
      return
    }
    // The published client gives up after a long time. Four seconds are enough.
    later(() => {
      if (seeking === me && !me.met && host.screen() === 'lobby') host.leaveNet()
    }, 4000)
    await host.seek(kind, options)
  }
  acts.find = () => seek('queue', { track: host.profile().track, skill: 1 })
  acts.create = () =>
    seek('host', {
      track: host.profile().track,
      laps: list[host.profile().track].laps,
      skill: 1,
      fill: true,
      equal: true,
    })
  acts.join = () => {
    const code = ($('#ticket')?.value ?? '').trim().toUpperCase()
    if (!/^[A-Z2-9]{5}$/.test(code)) return host.notice('A code has five letters or numbers.')
    seek('code', { code })
  }
  acts['leave-net'] = () => {
    seeking = null
    if (!pack.net?.leave) return false
    pack.net.leave()
    return false
  }
  acts['next-race'] = () => bots()
  pack.exits.bots = () => screens.online()
  pack.exits.trial = () => screens.track(host.profile().track)
  pack.lobby = state => {
    const room = net.room(state)
    if (room && seeking) seeking.met = true
    const talk = net.can('turbo') || !!pack.net?.react
    if (host.screen() === 'lobby' && room && patch(room)) return
    host.menu(page.lobby(room, { reactions: talk && !!room }), 'lobby', shotOf(room?.track ?? 40))
    lobbyKey = keyOf(room)
    stand()
  }
  // The clock of the room ticks without drawing the page again: pictures stay and so does the focus.
  let lobbyKey = ''
  const keyOf = room => room && JSON.stringify({ ...room, wait: 0, rtt: 0 })
  function patch(room) {
    if (keyOf(room) !== lobbyKey) return false
    const node = $('#wait')
    if (node) node.textContent = Math.ceil(room.wait ?? 0)
    return true
  }

  // ---- pictures of rovers ----
  const looks = new Map()
  /** A cut-out picture of a rover, made by the garage view of the game. */
  function portrait(look) {
    const key = JSON.stringify(look)
    if (looks.has(key)) return looks.get(key)
    let url = ''
    try {
      const stage = host.stage()
      stage.pit({ ...host.kit(), ...look }, null, 'home')
      const from = host.canvas
      const w = 640
      const h = Math.round((w * from.height) / from.width)
      const all = document.createElement('canvas')
      all.width = w
      all.height = h
      const ctx = all.getContext('2d', { willReadFrequently: true })
      ctx.drawImage(from, 0, 0, w, h)
      const { data } = ctx.getImageData(0, 0, w, h)
      let [x0, y0, x1, y1] = [w, h, 0, 0]
      for (let y = 0; y < h; y += 2)
        for (let x = 0; x < w; x += 2)
          if (data[(y * w + x) * 4 + 3] > 200) {
            x0 = Math.min(x0, x)
            x1 = Math.max(x1, x)
            y0 = Math.min(y0, y)
            y1 = Math.max(y1, y)
          }
      if (x1 > x0) {
        const cut = document.createElement('canvas')
        const scale = from.width / w
        const size = Math.min(1, 420 / ((x1 - x0) * scale)) * scale
        cut.width = Math.round((x1 - x0 + 6) * size)
        cut.height = Math.round((y1 - y0 + 6) * size)
        cut
          .getContext('2d')
          .drawImage(
            from,
            (x0 - 3) * scale,
            (y0 - 3) * scale,
            (x1 - x0 + 6) * scale,
            (y1 - y0 + 6) * scale,
            0,
            0,
            cut.width,
            cut.height,
          )
        url = cut.toDataURL('image/webp', 0.9)
      }
    } catch {
      /* The paint of the rover stands there instead. */
    }
    looks.set(key, url)
    return url
  }
  /** Put pictures into the empty stands of a page, one per frame. */
  function stand() {
    const node = $('.stand:not([data-done])')
    if (!node) return
    node.dataset.done = ''
    const url = portrait(JSON.parse(node.dataset.look))
    if (url) node.innerHTML = `<img alt="" src="${url}">`
    host.stage().suspend()
    requestAnimationFrame(stand)
  }

  // ---- other players ----
  let card = null
  function drawCard() {
    $('.card-box')?.remove()
    const box = document.createElement('div')
    box.className = 'card-box'
    box.innerHTML = page.card({ ...card, friends: net.can('friends') })
    ui.append(box)
    box.querySelector('[data-first],button')?.focus()
    stand()
  }
  function closeCard() {
    if (!card) return false
    card = null
    const box = $('.card-box')
    box?.remove()
    return !!box
  }
  async function openCard(tag, row) {
    card = { row, busy: !!tag }
    const mine = card
    drawCard()
    if (!tag) return
    const [who, crew] = await Promise.all([
      net.ask('player', null, tag),
      net.can('friends') ? net.ask('friends', []) : [],
    ])
    if (card !== mine) return
    Object.assign(card, { who, busy: false, following: crew.some(f => f.tag === tag) })
    drawCard()
  }
  acts.rival = k => {
    const row = k === 'me' ? shown.me : shown.rows[+k]
    if (row) openCard(row.tag, row)
  }
  acts.card = tag => void openCard(tag)
  acts['card-close'] = () => void closeCard()
  acts['chase-rival'] = () => {
    if (!at || !card?.row) return
    at.rival = card.row
    at.want = 'rival'
    closeCard()
    ghostBox(at)
  }
  acts.follow = async () => {
    const { who, following } = card
    card.following = !following
    drawCard()
    await net.ask('follow', null, who.tag, !following)
  }
  ui.addEventListener('click', e => {
    if (e.target.matches?.('[data-close]')) closeCard()
  })

  // ---- reactions, results of a room ----
  acts.react = k => void pack.net?.react?.(+k)
  pack.net?.on?.(event => {
    if (event?.type === 'react') {
      const race = host.race()
      const who =
        race?.players?.[event.player] ?? net.room(host.net()?.state)?.players[event.player]
      const text = REACTIONS.find(r => r[0] === event.k)?.[1]
      if (!who || !text) return
      const node = ui.querySelectorAll('.slot, .finish li')[event.player]
      const say = document.createElement('q')
      say.textContent = text
      node?.querySelector('q')?.remove()
      if (node) node.append(say)
      else host.notice(`${who.name}: ${text}`)
      later(() => say.remove(), 3200)
    } else if (event?.type === 'results') {
      const race = host.race()
      const mine = race && event.rows.find(r => r.player === race.me)
      if (!mine?.after) return
      race.rating = { before: mine.before, after: mine.after }
      const node = $('#rating')
      if (node) node.innerHTML = page.rating(race.rating)
    } else if (event?.type === 'link' && ['home', 'online'].includes(host.screen())) {
      const node = $('.door.acid small')
      if (node && host.screen() === 'home')
        node.textContent =
          net.link === 'off'
            ? 'Bots, no connection'
            : net.people > 1
              ? `${net.people} players online`
              : 'Race up to 5 rivals'
    }
  })

  // ---- results ----
  pack.result = race =>
    race.mode === 'test'
      ? null
      : race.mode === 'trial'
        ? page.lap(race)
        : page.race(race, { reactions: !!race.net && !!pack.net?.react })

  // ---- commands ----
  Object.assign(acts, {
    circuits: () => void pack.open('circuits'),
    events: () => void pack.open('circuits'),
    map: () => void pack.open('circuits'),
    returnRace: () => (at ? pack.open('track', at.id) : pack.home()) && undefined,
    island: k => void screens.circuits(+k),
    track: id => void screens.track(+id),
    select: () => void screens.track(host.profile().track),
    player: () => void screens.player(),
    achievements: () => void screens.achievements(),
    board: tab => void fill(at, tab),
    ghost: way => {
      const all = choices(at)
      const k = Math.max(
        0,
        all.findIndex(g => g.id === picked(at)?.id),
      )
      const next = all[(k + +way + all.length) % all.length]
      at.want = next.id
      if (['best', 'next', 'record', 'author', 'none'].includes(next.id)) {
        profile.chase = next.id
        save()
      }
      ghostBox(at)
      $(`#ghost [data-act="ghost:${way}"]`)?.focus()
    },
    start: () => {
      if (host.screen() !== 'circuit') return false
      host.start('trial')
    },
    decal: id => {
      decalNow = id
      for (const b of ui.querySelectorAll('.stuck-on')) {
        const on = b.dataset.act === 'decal:' + id
        b.classList.toggle('on', on)
        b.setAttribute('aria-pressed', on)
      }
      const item = [...ACHIEVEMENTS, ...earlier(profile)].find(a => a.id === id)
      const box = $('#decal-info')
      if (box && item) box.innerHTML = page.decalInfo(item)
    },
    share: (_, __, race) => void share(race),
    keys: async () => {
      const got = await net.ask('recovery', null)
      host.notice(got?.code ? `Code for another device: ${got.code}` : 'No connection.', 12000)
    },
  })
  async function share(race) {
    const url = new URL(location.href)
    url.search = ''
    url.hash = 'duel=' + race.link
    const text = `${race.track.name}: ${host.time(race.run.finished)}. Beat my lap.`
    try {
      if (navigator.share && host.settings().touch)
        await navigator.share({ title: 'Rover Rally', text, url: url.href })
      else {
        await navigator.clipboard.writeText(text + ' ' + url.href)
        host.notice('Link copied')
      }
    } catch (error) {
      if (error?.name !== 'AbortError') host.notice('Your browser blocked the clipboard.')
    }
  }

  // The light on rare decals follows the pointer.
  ui.addEventListener(
    'pointermove',
    e => {
      if (host.settings().reduced || host.screen() !== 'achievements') return
      for (const svg of ui.querySelectorAll('.vinyl.got:not([data-rare="0"])')) {
        const r = svg.getBoundingClientRect()
        const x = ((e.clientX - r.left) / r.width) * 160
        const y = ((e.clientY - r.top) / r.height) * 120
        if (Math.abs(x - 80) < 420 && Math.abs(y - 60) < 420) shine(svg, x, y)
      }
    },
    { passive: true },
  )

  // Painted marks where split times are taken.
  const mount = pack.mount
  const unmount = pack.unmount
  let marks = null
  pack.mount = stage => {
    mount(stage)
    marks?.dispose()
    const race = host.race()
    marks = race?.plan?.marks ? gates(host.T, stage, race.plan.marks) : null
  }
  pack.unmount = () => {
    marks?.dispose()
    marks = null
    unmount()
  }

  focus(host, pack)

  /** After the first page: a lap in the link, a room in the link or the first name. */
  pack.boot = () => {
    const from = new URLSearchParams(location.hash.slice(1)).get('duel')
    if (from)
      try {
        const lap = decode(from, host.circuit)
        pack.friend = lap
        history.replaceState(null, '', location.pathname + location.search)
        screens.track(lap.track)
        host.notice(`${lap.name} drove ${host.time(lap.time)} here.`, 4500)
        return
      } catch (error) {
        host.notice(error.message, 4500)
      }
    if (host.screen() !== 'home') return
    const own = host.profile()
    const fresh =
      own.name === 'Racer' && !profile.seen.name && !profile.xp && !Object.keys(own.records).length
    if (fresh) screens.name()
  }
}
