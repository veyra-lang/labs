// The room stays authoritative while a driver is in the garage or warming up.
// Keep one socket, one seat and one reconnect token throughout.
import { queueTime } from './match.mjs'
import { liveRange } from './match-controls.mjs'

export function pitlane(host, pack) {
  const { net, acts, plans } = pack
  const { ui } = host
  let bay = null,
    returning = false,
    warm = false,
    started = 0,
    readyCheck = false
  const lobby = () => pack.lobby(host.net()?.state)
  const garage = () => bay && net.room?.code === bay
  pack.inGarage = garage
  pack.inWarmup = () => warm
  pack.keepMenu = s => {
    if (s.status === 'reconnecting' && (bay || warm)) return true
    if (s.status !== 'lobby') return false
    if (bay && s.code === bay && s.players[s.me]?.garage) {
      if (host.screen() === 'lobby') pack.garage.hub('room-back')
      return true
    }
    if (warm && s.ranked && s.searching) return true
    return false
  }
  const clear = () => {
    warm = false
    bay = null
    returning = false
    readyCheck = false
    started = 0
  }
  pack.leavePit = clear
  pack.queueScreen = room => {
    if (bay && !room?.players[room.me]?.garage) bay = null
    if (!room?.ranked && !room?.match) {
      warm = false
      started = 0
      readyCheck = false
      return
    }
    if (!room.searching) {
      if (warm) host.leaveRace()
      warm = false
      if (room.confirming && !readyCheck) {
        host.jingle('unlock')
        if (pack.profile.touch.buzz) navigator.vibrate?.([55, 65, 55])
      }
    }
    readyCheck = room.confirming
    started = performance.now() - room.queued
  }
  acts['accept-race'] = () => {
    const room = net.room
    if (!room?.confirming || pack.garage.switching) return
    if (room.match && room.match.vehicle !== pack.garage.current && !room.players[room.me]?.ready) {
      host.notice('Confirm your active rover in Your garage.')
      return
    }
    host.net()?.ready(!room.players[room.me]?.ready)
  }
  acts['warm-up'] = async () => {
    const room = net.room
    if (!room?.ranked || !room.searching || warm) return
    warm = true
    const current = plans.test
    plans.test = () => ({
      track: room.track,
      mode: 'test',
      count: 1,
      laps: 1,
      skill: 1,
      seed: 1,
      items: { cells: false, nuts: false },
      turbo: true,
      rule: 'endless',
      warm: true,
    })
    try {
      const kit = host.profile().kit
      await host.start('test', {
        ...kit,
        damage: undefined,
        build: { ...kit.build, turbine: kit.build?.turbine || 1 },
      })
    } catch {
      if (!warm) return
      warm = false
      lobby()
      host.notice('Warm-up unavailable. Still in the queue.')
    } finally {
      plans.test = current
    }
  }
  const hud = pack.hud
  pack.hud = (race, base) => {
    const update = hud(race, base)
    if (race.plan?.warm) {
      ui.insertAdjacentHTML(
        'beforeend',
        `<button class="queue-pill" data-act="end-warm">${host.icon('online')} In queue <time data-queue></time></button>`,
      )
      clock()
    }
    return update
  }
  function backToQueue() {
    if (!warm) return false
    warm = false
    host.leaveRace()
    pack.mood(null)
    if (net.room) lobby()
    else pack.screens.online()
    return true
  }
  acts['end-warm'] = backToQueue
  pack.stopPractice = backToQueue
  const clock = () => {
    const now = performance.now()
    if (!started || document.hidden) return
    const timer = ui.querySelector('[data-queue]')
    if (!timer) return
    const text = queueTime(now - started)
    const section = timer.closest('.mp-search')
    if (section) liveRange(section, net.room, now - started)
    if (timer.textContent !== text) timer.textContent = text
  }
  setInterval(clock, 500)

  acts['room-garage'] = () => {
    const room = net.room
    if (!room?.private || room.starting !== null || !room.players[room.me]) return
    bay = room.code
    if (!net.garage(true)) {
      bay = null
      host.notice('Reconnect to open your garage.')
    }
  }
  acts['room-back'] = async () => {
    if (returning) return
    const room = net.room
    if (!room || !bay || room.code !== bay) {
      clear()
      return pack.screens.online()
    }
    returning = true
    try {
      pack.garage.rest()
      await pack.outfit(host.paint3d?.worn?.(), pack.sharing?.())
      if (!garage()) return
      if (!net.garage(false)) return host.notice('Reconnecting. Your changes are saved.')
      bay = null
      lobby()
    } finally {
      returning = false
    }
  }
  acts.home = () => {
    if (!garage()) return false
    acts['room-back']()
  }
  // The garage can be entered from the hub or from another seat's race.
  // None of the solo shortcuts should silently abandon a reserved seat.
  for (const key of ['test', 'test-part', 'returnRace', 'race-now']) {
    const action = acts[key]
    acts[key] = (...args) => {
      if (garage()) return void acts['room-back']()
      if (action) return action(...args)
      return false
    }
  }
}
