import { Rollback, readMatch, verifyMatch } from '@veyra-lang/engine/rollback'

export const settings = Object.freeze({ hz: 60, frames: 1200, prediction: 36 })
export const roster = Object.freeze([
  { name: 'Marigold|Бархатец', tint: '#ffd061', dark: '#783a16', light: '#fff3ae' },
  { name: 'Mint|Мята', tint: '#64eedb', dark: '#00555d', light: '#ddffea' },
  { name: 'Poppy|Мак', tint: '#ff8c95', dark: '#7a2147', light: '#ffe5cd' },
  { name: 'Iris|Ирис', tint: '#c0b2ff', dark: '#35246d', light: '#fff5ff' },
])
export const score = snapshot =>
  Array.from(snapshot.fields['moth.score'].subarray(0, snapshot.values.pilots))
export const idText = n => n.toString(16).padStart(8, '0').toUpperCase()

export function readRace(source, input) {
  const record = readMatch(input)
  if (Object.keys(settings).some(key => record[key] !== settings[key])) throw Error('wrong-match')
  const result = verifyMatch(source, record)
  return { record, result }
}

// The practice pilots have the same two buttons as the local player.
// Their input always enters through the public match API.
export function practiceInput(seat, tick) {
  if (tick === 8 && seat % 2 === 1) return 3
  const swap = (tick + seat * 19) % (106 + seat * 7) === 0
  const dash = (tick + seat * 41) % (157 + seat * 17) === 0
  return (swap ? 1 : 0) | (dash ? 2 : 0)
}
export class Practice {
  #pilots
  #buckets = Array.from({ length: 64 }, () => [])
  #wall = 0
  #delay = 15
  #disorder = false
  #dropped = 0
  constructor(source, { players = 2, seat = 0, record } = {}) {
    const from = record ? readRace(source, record).record : null
    const n = from?.players ?? players
    this.#pilots = Array.from({ length: n }, (_, i) =>
      from
        ? Rollback.resume(source, from, { seat: i })
        : new Rollback(source, { ...settings, players: n, seat: i }),
    )
    this.local = this.#pilots[seat]
    if (!this.local) {
      this.dispose()
      throw Error('seat')
    }
  }
  delay(ticks, disorder = false) {
    if (!Number.isInteger(ticks) || ticks < 0 || ticks > 60) throw Error('delay')
    this.#delay = ticks
    this.#disorder = disorder
  }
  get lost() {
    return this.#dropped
  }
  get verified() {
    return this.#pilots.every(p => p.status === 'finished')
  }
  get queued() {
    return this.#buckets.reduce((n, list) => n + list.length, 0)
  }
  tick(input) {
    this.#wall++
    const wall = this.#wall
    const local = this.local
    const changes = []
    const receive = item => {
      const before = local.snapshot()
      const report = local.receive(item.packet, item.seat)
      if (report.replayed) changes.push({ before, after: local.snapshot(), report })
    }
    const due = this.#buckets[wall % this.#buckets.length]
    for (const item of due) receive(item)
    due.length = 0
    for (const peer of this.#pilots) {
      if (peer === local) continue
      const { seat } = peer
      const { packet } = peer.step(practiceInput(seat, peer.tick + 1))
      for (const player of this.#pilots)
        if (player !== local && player !== peer) player.receive(packet, seat)
      if (this.#disorder && (wall + seat) % 7 === 0) {
        this.#dropped++
        continue
      }
      const item = { packet, seat }
      const lag = this.#disorder && wall % 5 === 0 ? Math.floor(this.#delay / 3) : this.#delay
      if (!lag) receive(item)
      else this.#buckets[(wall + lag) % this.#buckets.length].push(item)
    }
    const first = local.step(input)
    for (const peer of this.#pilots) if (peer !== local) peer.receive(first.packet, local.seat)
    return { advanced: first.advanced, changes }
  }
  dispose() {
    for (const p of this.#pilots) p.dispose()
    for (const bucket of this.#buckets) bucket.length = 0
  }
}

// A fixed, short race with one known late delivery. Re-run both clocks
// from the start when the reader moves the first player's dash.
export function interception(source, dash = 0) {
  if (!Number.isInteger(dash) || dash < 0 || dash > 24) throw Error('dash')
  const near = new Rollback(source, settings)
  const far = new Rollback(source, { ...settings, seat: 1 })
  const delayed = []
  try {
    for (let i = 1; i <= 24; i++) {
      far.receive(near.step(i === dash ? 2 : 0).packet, 0)
      const msg = far.step(i === 8 ? 3 : 0).packet
      if (i < 8) near.receive(msg, 1)
      else delayed.push(msg)
    }
    const before = near.snapshot()
    const report = near.receive(delayed.shift(), 1)
    for (const msg of delayed) near.receive(msg, 1)
    far.receive(near.heartbeat(), 0)
    near.receive(far.heartbeat(), 1)
    const after = near.snapshot()
    if (after.hash !== far.snapshot().hash) throw Error('desync')
    return { before, after, report, record: near.recording() }
  } finally {
    near.dispose()
    far.dispose()
  }
}
