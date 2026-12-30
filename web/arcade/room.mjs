import { machine, options, equipment } from './runtime.mjs'
// A room keeps the game clock. Clients can request a seat, send a Stick
// packet or leave. Scores, world geometry and hit decisions are never inputs.
export function room(program, settings, arena) {
  const simulation = machine(program),
    { s, e, a } = simulation
  const config = options(settings, arena?.[5] ? 5 : arena ? 4 : 3)
  simulation.start(config, arena)
  const members = new Map()
  let owner = null,
    live = false,
    round = 1,
    acc = 0,
    last = 0,
    finish = -1
  const broadcast = value => {
    for (const peer of members.values()) peer.send(value)
  }
  function roster() {
    const players = [...members.values()].map(({ slot, skin }) => ({
      slot,
      skin,
      team: a.player.team[slot],
    }))
    for (const [id, p] of members)
      p.send({ type: 'state', config, round, live, players, me: p.slot, owner: id === owner })
  }
  function add(id, gear, send) {
    if (members.has(id)) return false
    const { skin, gun, team } = equipment(gear)
    const slot = e.freeSeat(team)
    if (slot < 0 || !e.seat(slot, true, skin, gun)) return false
    owner ??= id
    members.set(id, { slot, send, skin, gun })
    roster()
    send(simulation.snapshot(round))
    return true
  }
  function remove(id) {
    const member = members.get(id)
    if (!member) return
    e.seat(member.slot, false, member.skin, member.gun)
    members.delete(id)
    if (id === owner) owner = members.keys().next().value ?? null
    roster()
  }
  function receive(id, message) {
    const member = members.get(id)
    if (!member) return false
    if (message instanceof Uint8Array)
      return live && s.result === -2 && simulation.accept(member.slot, message)
    if (message?.type === 'start' && id === owner && (!live || s.result !== -2)) {
      if (live) {
        if (message.boss === 1) {
          if (config.mode !== 5 || s.result !== 0 || config.boss === 1) return false
          Object.assign(config, options({ ...config, boss: 1 }))
        }
        round += 1
        config.seed = (config.seed + 104729) % 2147483640 || 1
        simulation.start(config, arena)
        for (const m of members.values()) e.seat(m.slot, true, m.skin, m.gun)
      }
      last = 0
      acc = 0
      live = true
      finish = -1
      roster()
      broadcast(simulation.snapshot(round))
      return true
    }
    if (message?.type === 'ping' && Number.isFinite(message.at)) {
      member.send({ type: 'pong', at: message.at })
      return true
    }
    return false
  }
  function pulse(now) {
    if (!live || members.size === 0) return
    if (!last) last = now
    acc += Math.max(0, Math.min(250, now - last))
    last = now
    let dirty = false
    while (acc >= 1000 / 60 && s.result === -2) {
      e.tick()
      acc -= 1000 / 60
      if (s.clock % 3 === 0) dirty = true
    }
    if (s.result !== -2) {
      if (finish < 0) {
        finish = now
        dirty = true
      }
      acc = 0
    }
    if (dirty) broadcast(simulation.snapshot(round))
  }
  return {
    simulation,
    config,
    members,
    add,
    receive,
    remove,
    pulse,
    get live() {
      return live
    },
  }
}
