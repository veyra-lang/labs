import { bounded, encode, inspectPacket, MatchError, signature } from './wire.mjs'
import { configuration, observations, rules, simulation, stateHasher } from './program.mjs'
import { readMatch, record } from './recording.mjs'
export { inspectPacket, MatchError, limits } from './wire.mjs'
export { readMatch, matchFormat } from './recording.mjs'

export class Rollback {
  #config
  #id
  #loop
  #hash
  #fault = null
  #confirmed = 0
  #inputs
  #known
  #applied
  #hashes
  #seen
  #digests
  #until
  #ack
  #verified
  #bytes
  #counters = {
    packets: 0,
    bytes: 0,
    received: 0,
    duplicates: 0,
    corrections: 0,
    replayed: 0,
    largest: 0,
    waits: 0,
  }

  constructor(source, options = {}) {
    const text = rules(source)
    const config = (this.#config = configuration(options))
    this.#id = signature(text, config)
    this.#loop = simulation(text, config)
    this.#hash = stateHasher(this.#loop.vm)
    const n = config.frames + 1,
      p = config.players
    // A row belongs to the tick immediately after applying its command.
    // The full bounded input tape can be exported even as state checkpoints
    // rotate out of the sliding correction window.
    this.#inputs = new Uint8Array(n * p)
    this.#known = new Uint8Array(n)
    this.#applied = new Int32Array(n)
    this.#hashes = new Uint32Array(n)
    this.#seen = new Uint8Array(n)
    this.#digests = new Uint32Array(n * p)
    this.#until = new Uint16Array(p)
    this.#ack = new Uint16Array(p)
    this.#verified = new Uint16Array(p)
    this.#hashes[0] = this.#hash(0)
    this.#bytes = [
      this.#inputs,
      this.#known,
      this.#applied,
      this.#hashes,
      this.#seen,
      this.#digests,
      this.#until,
      this.#ack,
      this.#verified,
    ].reduce((n, a) => n + a.byteLength, 0)
  }
  #require() {
    if (!this.#loop) throw new MatchError('closed', 'This match has been disposed.')
  }
  #active() {
    this.#require()
    if (this.#fault) throw this.#fault
  }
  get game() {
    return this.#id
  }
  get room() {
    return this.#config.room
  }
  get players() {
    return this.#config.players
  }
  get seat() {
    return this.#config.seat
  }
  get hz() {
    return this.#config.hz
  }
  get frames() {
    return this.#config.frames
  }
  get prediction() {
    return this.#config.prediction
  }
  get tick() {
    this.#require()
    return this.#loop.tick
  }
  get confirmed() {
    return this.#confirmed
  }
  get checked() {
    this.#require()
    return Math.min(...this.#verified)
  }
  get status() {
    if (!this.#loop) return 'closed'
    if (this.#fault) return 'fault'
    if (this.confirmed === this.frames)
      return this.checked === this.frames ? 'finished' : 'verifying'
    if (
      this.tick >= this.frames ||
      this.tick - Math.min(this.confirmed, ...this.#ack) >= this.prediction
    )
      return 'waiting'
    return 'running'
  }
  get fault() {
    if (!this.#fault) return null
    const { code, message, details } = this.#fault
    return { code, message, ...details }
  }
  get stats() {
    this.#require()
    return {
      ...this.#counters,
      acknowledged: Array.from(this.#ack),
      receivedThrough: Array.from(this.#until),
      checkedThrough: Array.from(this.#verified),
      pending: this.tick - this.confirmed,
      historyBytes: this.#loop.historyBytes + this.#bytes,
      capacityBytes: this.#bytes + (this.#loop.frameBytes + 4) * (this.prediction + 2),
    }
  }
  snapshot() {
    this.#require()
    return {
      tick: this.tick,
      confirmed: this.confirmed,
      hash: this.#hashes[this.tick],
      confirmedHash: this.#hashes[this.confirmed],
      ...observations(this.#loop.vm),
    }
  }
  recording(through = this.confirmed) {
    this.#require()
    bounded(through, 0, this.confirmed, 'last recorded tick')
    return record(this.#config, this.game, this.#applied, this.#hashes, through)
  }
  #abort(code, message, details) {
    this.#fault = new MatchError(code, message, details)
    throw this.#fault
  }
  #execute(tick) {
    const mask = this.#known[tick],
      offset = tick * this.players
    const prior = this.#applied[tick - 1]
    let word = 0
    for (let player = 0; player < this.players; player++) {
      const shift = 8 * player
      const value = mask & (1 << player) ? this.#inputs[offset + player] : (prior >>> shift) & 255
      word |= value << shift
    }
    try {
      this.#loop.step(word)
    } catch (error) {
      // A trap may have occurred after a write. Never expose a partly
      // evaluated frame as playable or confirmed.
      this.#loop.seek(this.confirmed)
      this.#abort('simulation', 'The game stopped on tick ' + tick + ': ' + error.message, { tick })
    }
    this.#applied[tick] = word
    this.#hashes[tick] = this.#hash(tick)
  }
  #compare(seat, tick) {
    const remote = this.#digests[tick * this.players + seat],
      local = this.#hashes[tick]
    if (local !== remote)
      this.#abort(
        'desync',
        'State mismatch at confirmed tick ' + tick + ' for player ' + (seat + 1) + '.',
        { seat, tick, local, remote },
      )
    this.#verified[seat] = Math.max(this.#verified[seat], tick)
  }
  #confirm() {
    const next = Math.min(...this.#until)
    while (this.#confirmed < next) {
      const tick = ++this.#confirmed
      const seen = this.#seen[tick]
      for (let seat = 0; seat < this.players; seat++)
        if (seen & (1 << seat)) this.#compare(seat, tick)
    }
    this.#verified[this.seat] = this.confirmed
  }
  heartbeat() {
    this.#active()
    const tick = this.tick
    // Resend all of the local commands still missing at any peer. Replay
    // history and this transmission are bounded by the same lead limit.
    const first = tick === 0 ? 1 : Math.min(tick, Math.min(...this.#ack) + 1)
    const packet = encode({
      game: this.game,
      room: this.room,
      players: this.players,
      seat: this.seat,
      tick,
      confirmed: this.confirmed,
      hash: this.#hashes[this.confirmed],
      acks: this.#until,
      history: this.#inputs,
      first,
    })
    this.#counters.packets++
    this.#counters.bytes += packet.length
    return packet
  }
  step(input = 0) {
    this.#active()
    const value = bounded(input, 0, 255, 'one player input')
    const advanced = this.status === 'running'
    if (advanced) {
      const tick = this.tick + 1
      this.#inputs[tick * this.players + this.seat] = value
      this.#known[tick] |= 1 << this.seat
      this.#execute(tick)
      this.#ack[this.seat] = this.#until[this.seat] = tick
      this.#confirm()
    } else if (this.status === 'waiting') this.#counters.waits++
    return {
      advanced,
      tick: this.tick,
      confirmed: this.confirmed,
      status: this.status,
      packet: this.heartbeat(),
    }
  }
  receive(bytes, expectedSeat) {
    this.#active()
    const incoming = inspectPacket(bytes)
    const { game, room, seat, players, tick, confirmed, inputs, first, acks, hash } = incoming
    if (room !== this.room) throw new MatchError('room', 'This packet belongs to another round.')
    if (players !== this.players || game !== this.game)
      throw new MatchError('game', 'Match rules or clock settings differ.')
    if (seat === this.seat || (expectedSeat !== undefined && seat !== expectedSeat))
      throw new MatchError('seat', 'This packet does not belong to the connected player.')
    const now = this.tick
    if (
      tick > this.frames ||
      tick > now + this.prediction ||
      tick - confirmed > this.prediction ||
      inputs.length > this.prediction ||
      Math.max(...acks) > Math.min(this.frames, tick + this.prediction) ||
      acks[this.seat] > now
    )
      throw new MatchError('lead', 'The packet exceeds the match window.')
    const mask = 1 << seat,
      size = this.players
    let rewind = 0,
      previous = 0,
      actual = 0,
      accepted = 0
    // Validate the entire packet before writing any commands. A duplicate
    // is harmless. Conflicting authoritative commands require intervention.
    for (let i = 0; i < inputs.length; i++) {
      const at = first + i,
        value = inputs[i]
      if (this.#known[at] & mask) {
        const old = this.#inputs[at * size + seat]
        if (old !== value)
          this.#abort(
            'conflict',
            'Two inputs for player ' + (seat + 1) + ' disagree on tick ' + at + '.',
            { seat, tick: at, local: old, remote: value },
          )
      } else if (!rewind && at <= now) {
        const guessed = (this.#applied[at] >>> (8 * seat)) & 255
        if (guessed !== value) {
          rewind = at
          previous = guessed
          actual = value
        }
      }
    }
    const check = confirmed * size + seat
    if (this.#seen[confirmed] & mask && this.#digests[check] !== hash)
      this.#abort(
        'desync',
        'Player ' + (seat + 1) + ' supplied two checksums for tick ' + confirmed + '.',
        { seat, tick: confirmed, local: this.#digests[check], remote: hash },
      )
    this.#seen[confirmed] |= mask
    this.#digests[check] = hash
    if (confirmed <= this.confirmed) this.#compare(seat, confirmed)
    for (let i = 0; i < inputs.length; i++) {
      const at = first + i
      if (this.#known[at] & mask) continue
      this.#inputs[at * size + seat] = inputs[i]
      this.#known[at] |= mask
      accepted++
    }
    while (this.#until[seat] < this.frames && this.#known[this.#until[seat] + 1] & mask)
      this.#until[seat]++
    this.#ack[seat] = Math.max(this.#ack[seat], acks[this.seat])
    this.#counters.received++
    const replayed = rewind ? now - rewind + 1 : 0
    const before = this.#hashes[now]
    if (rewind) {
      this.#loop.seek(rewind - 1)
      for (let t = rewind; t <= now; t++) this.#execute(t)
      this.#counters.corrections++
      this.#counters.replayed += replayed
      this.#counters.largest = Math.max(replayed, this.#counters.largest)
    }
    if (!accepted) this.#counters.duplicates++
    this.#confirm()
    return {
      seat,
      accepted,
      replayed,
      rewind,
      previous,
      actual,
      before,
      after: this.#hashes[now],
      tick: now,
      confirmed: this.confirmed,
      status: this.status,
    }
  }
  static resume(source, input, options = {}) {
    const record = readMatch(input)
    const { players, frames, hz, prediction } = record
    const game = new Rollback(source, { ...options, players, frames, hz, prediction })
    try {
      if (record.game !== game.game)
        throw new MatchError('game', 'The recording uses different game rules.')
      const checks = new Map(record.checks)
      function verify(tick) {
        if (!checks.has(tick)) return
        const local = game.#hashes[tick],
          remote = checks.get(tick)
        if (local !== remote)
          throw new MatchError('desync', 'Recording disagrees on tick ' + tick + '.', {
            tick,
            local,
            remote,
          })
      }
      verify(0)
      for (const [word, n] of record.commands)
        for (let i = 0; i < n; i++) {
          const at = game.tick + 1
          for (let p = 0; p < players; p++)
            game.#inputs[at * players + p] = (word >>> (8 * p)) & 255
          game.#known[at] = (1 << players) - 1
          game.#execute(at)
          game.#confirmed = at
          verify(at)
        }
      game.#until.fill(record.tick)
      game.#ack.fill(record.tick)
      // A restored prefix has been recomputed locally, but each remote
      // player must still announce its own result for a completed match.
      game.#verified[game.seat] = record.tick
      return game
    } catch (error) {
      game.dispose()
      throw error
    }
  }
  dispose() {
    this.#loop?.dispose()
    this.#loop = this.#hash = null
    this.#inputs = this.#known = this.#applied = this.#hashes = this.#seen = this.#digests = null
    this.#until = this.#ack = this.#verified = null
  }
}
export function verifyMatch(source, input, options = {}) {
  const game = Rollback.resume(source, input, options)
  try {
    return game.snapshot()
  } finally {
    game.dispose()
  }
}

// A replay retains its own sparse checkpoints. Scrubbing never branches
// the match the player is still participating in.
export class MatchReplay {
  #loop
  #length
  #hash
  constructor(source, input, options = {}) {
    const data = readMatch(input)
    const text = rules(source)
    const { players, frames, hz, prediction } = data
    const config = configuration({ ...options, players, frames, hz, prediction })
    if (signature(text, config) !== data.game)
      throw new MatchError('game', 'The recording uses different game rules.')
    const loop = (this.#loop = simulation(text, config, Math.max(1, data.tick)))
    this.#length = data.tick
    this.#hash = stateHasher(loop.vm)
    const checks = new Map(data.checks)
    const verify = () => {
      if (!checks.has(loop.tick)) return
      const hash = this.#hash(loop.tick),
        expected = checks.get(loop.tick)
      if (hash !== expected)
        throw new MatchError('desync', 'Recording disagrees on tick ' + loop.tick + '.', {
          tick: loop.tick,
          local: hash,
          remote: expected,
        })
    }
    try {
      verify()
      for (const [command, n] of data.commands)
        for (let i = 0; i < n; i++) {
          loop.step(command)
          verify()
        }
      loop.seek(0)
    } catch (error) {
      this.dispose()
      throw error
    }
  }
  get tick() {
    return this.#loop.tick
  }
  get length() {
    return this.#length
  }
  seek(tick) {
    if (!this.#loop) throw new MatchError('closed', 'This replay has been disposed.')
    this.#loop.seek(bounded(tick, 0, this.#length, 'replay tick'))
    const hash = this.#hash(tick)
    return { tick, confirmed: tick, hash, confirmedHash: hash, ...observations(this.#loop.vm) }
  }
  dispose() {
    this.#loop?.dispose()
    this.#loop = this.#hash = null
  }
}

// Compare verified recordings without keeping either live match. A button
// difference can be harmless, so report its immediate state effect too.
export function compareMatches(source, left, right, options = {}) {
  const one = readMatch(left),
    two = readMatch(right)
  if (one.game !== two.game)
    throw new MatchError('game', 'Use two recordings from the same rules and player count.')
  const a = new MatchReplay(source, one, options)
  let b
  try {
    b = new MatchReplay(source, two, options)
    const common = Math.min(one.tick, two.tick)
    let ia = 0,
      ib = 0,
      leftN = 0,
      rightN = 0,
      x = 0,
      y = 0
    for (let tick = 1; tick <= common; tick++) {
      if (!leftN) [x, leftN] = one.commands[ia++]
      if (!rightN) [y, rightN] = two.commands[ib++]
      leftN--
      rightN--
      if (x === y) continue
      const first = a.seek(tick),
        second = b.seek(tick)
      const inputs = []
      for (let seat = 0; seat < one.players; seat++) {
        const from = (x >>> (8 * seat)) & 255,
          to = (y >>> (8 * seat)) & 255
        if (from !== to) inputs.push({ seat, left: from, right: to })
      }
      const fields = []
      let changed = 0
      function add(field, index, u, v) {
        if (Object.is(u, v)) return
        changed++
        if (fields.length < 32) fields.push({ field, index, left: u, right: v })
      }
      for (const field of Object.keys(first.values))
        add(field, null, first.values[field], second.values[field])
      for (const [field, array] of Object.entries(first.fields)) {
        const other = second.fields[field]
        for (let i = 0; i < array.length; i++) add(field, i, array[i], other[i])
      }
      return {
        equalThrough: tick - 1,
        identical: false,
        first: { tick, inputs, changed, fields, leftHash: first.hash, rightHash: second.hash },
      }
    }
    return { equalThrough: common, identical: one.tick === two.tick, first: null }
  } finally {
    a.dispose()
    b?.dispose()
  }
}
