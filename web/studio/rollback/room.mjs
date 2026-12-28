import { Rollback, inspectPacket } from '@veyra-lang/engine/rollback'
import { settings, readRace } from './lab.mjs'
import { code, id, normalizeCode, readSignal, cable, token } from './signal.mjs'

const host = 'host'
const now = () => performance.now()
const validSeat = (s, n) => Number.isInteger(s) && s > 0 && s < n
const number = n => Number.isInteger(n) && n >= 2 && n <= 4
const validTicket = s => typeof s === 'string' && /^[a-f0-9]{24}$/.test(s)

// The host relays accepted input, including between guests who have no
// direct channel. Every seat still simulates and verifies its own game.
export class Lobby {
  #source
  #events
  #self
  #tab
  #timer
  #peers = new Map()
  #cables = new Map()
  #pending = null
  #connecting = 0
  #lastHost = 0
  #closing = false
  #ready = new Set()
  #epoch = 0
  #started = 0
  #lastProof = 0
  #present = []
  #lastWord = ''
  constructor(
    source,
    { mode = 'tabs', players = 2, join = false, roomCode, record, events = () => {} } = {},
  ) {
    if (!['tabs', 'lan'].includes(mode) || !number(players)) throw Error('room')
    this.#source = source
    this.#events = events
    this.mode = mode
    this.host = !join
    this.players = players
    this.seat = join ? -1 : 0
    this.phase = join ? 'joining' : 'lobby'
    this.match = null
    this.saved = record ? readRace(source, record).record : null
    if (this.saved) this.players = this.saved.players
    this.#self = join ? id() : host
    this.#lastHost = now()
    if (mode === 'tabs') {
      this.code = join ? normalizeCode(roomCode) : code()
      if (!globalThis.BroadcastChannel) throw Error('tabs')
      this.#tab = new BroadcastChannel('veyra.lantern.1.' + this.code)
      this.#tab.onmessage = event => {
        const msg = event.data
        if (msg?.to !== this.#self) return
        if (this.host ? !validTicket(msg.from) : msg.from !== host) return
        this.#receive(msg.from, msg.data)
      }
      if (join) this.#send(host, { type: 'join' })
    }
    this.#timer = setInterval(() => this.#poll(), 300)
  }
  get roster() {
    if (!this.host) return new Set(this.#present)
    return new Set([0, ...Array.from(this.#peers.values(), p => p.seat)])
  }
  get prepared() {
    return this.roster.size === this.players
  }
  get ticket() {
    return this.#pending
  }
  #notice(event, extra = {}) {
    if (!this.#closing) this.#events({ event, ...extra })
  }
  #send(to, body) {
    if (this.#closing) return false
    const binary = body instanceof Uint8Array || body instanceof ArrayBuffer
    const data = binary ? body : JSON.stringify(body)
    if (this.#tab) {
      this.#tab.postMessage({ from: this.#self, to, data })
      return true
    }
    return this.#cables.get(to)?.send(data) ?? false
  }
  #all(data, except) {
    if (this.host) {
      for (const key of this.#peers.keys()) if (key !== except) this.#send(key, data)
    } else this.#send(host, data)
  }
  #announce() {
    const present = [...this.roster]
    for (const [key, p] of this.#peers)
      this.#send(key, {
        type: 'joined',
        players: this.players,
        seat: p.seat,
        present,
        tick: this.saved?.tick ?? 0,
      })
    this.#notice('seats')
  }
  #join(from) {
    if (!this.#peers.has(from)) {
      if (this.phase !== 'lobby' || this.prepared) {
        this.#send(from, { type: 'busy' })
        return
      }
      let seat = 1
      while (this.roster.has(seat)) seat++
      this.#peers.set(from, { seat, last: now() })
    }
    if (this.#pending === from) {
      this.#pending = null
      this.#connecting = 0
    }
    if (this.phase === 'lobby') this.#announce()
  }
  #drop(from) {
    if (this.#closing) return
    this.#cables.get(from)?.close()
    this.#cables.delete(from)
    if (this.host) {
      if (this.#pending === from) {
        this.#pending = null
        this.#connecting = 0
        this.#notice('error', { error: Error('candidates') })
      }
      if (!this.#peers.delete(from)) return
      if (this.phase !== 'lobby') {
        const latest = this.match?.recording() ?? this.saved
        this.saved = latest?.tick === settings.frames ? null : latest
        this.phase = 'lobby'
        this.#all({ type: 'park', tick: this.saved?.tick ?? 0 })
      }
      this.#announce()
    } else {
      if (this.phase === 'lost') return
      this.saved = this.match?.recording() ?? this.saved
      this.phase = 'lost'
    }
    this.#notice('lost')
  }
  #receive(from, data) {
    if (this.#closing || this.phase === 'lost') return
    const session = this.#peers.get(from)
    try {
      if (typeof data === 'string') {
        if (data.length > 36000) return
        const msg = JSON.parse(data)
        if (this.host && msg?.type === 'join') {
          this.#join(from)
          return
        }
        if (this.host && !session) return
        if (this.host) session.last = now()
        else this.#lastHost = now()
        this.#control(from, msg)
      } else if (this.phase === 'running' && (!this.host || session)) {
        if (this.host) session.last = now()
        else this.#lastHost = now()
        const info = inspectPacket(data)
        if (info.room !== this.#epoch) return
        const before = this.match.snapshot()
        const report = this.match.receive(data, this.host ? session.seat : undefined)
        if (this.host) this.#all(data, from)
        this.#notice(
          'packet',
          report.replayed ? { before, report, after: this.match.snapshot() } : {},
        )
        this.#check()
      }
    } catch (error) {
      this.#issue(error)
    }
  }
  #issue(error) {
    if (this.match?.fault || error.code === 'game' || error.code === 'desync') {
      this.phase = 'fault'
      const { seat, tick, local, remote } = error.details ?? {}
      this.#all({ type: 'halt', code: error.code, seat, tick, local, remote })
    }
    this.#notice('error', { error })
  }
  #control(from, msg) {
    if (!msg || typeof msg !== 'object') return
    if (msg.type === 'ping') return
    if (msg.type === 'leave') {
      this.#drop(from)
      return
    }
    if (msg.type === 'halt') {
      this.phase = 'fault'
      if (this.host) this.#all(msg, from)
      const error = Error(msg.code === 'game' ? 'game' : 'desync')
      const { seat, tick, local, remote } = msg
      if (
        [seat, tick, local, remote].every(v => Number.isSafeInteger(v) && v >= 0 && v <= 0xffffffff)
      )
        error.details = { seat, tick, local, remote }
      this.#notice('error', { error })
      return
    }
    if (this.host) {
      if (msg.type === 'ready' && this.phase === 'preparing' && msg.room === this.#epoch) {
        if (msg.hash !== this.match.snapshot().hash)
          throw Object.assign(Error('desync'), { code: 'desync' })
        this.#ready.add(from)
        if (this.#ready.size === this.players - 1) {
          this.#all({ type: 'go', room: this.#epoch })
          this.#begin()
        }
      }
      return
    }
    if (
      msg.type === 'joined' &&
      number(msg.players) &&
      validSeat(msg.seat, msg.players) &&
      Array.isArray(msg.present) &&
      msg.present.length <= 4 &&
      msg.present.every(s => Number.isInteger(s) && s >= 0 && s < msg.players)
    ) {
      this.seat = msg.seat
      this.players = msg.players
      this.#present = msg.present.slice()
      this.phase = 'lobby'
      this.#notice('seats', { tick: msg.tick })
    } else if (msg.type === 'busy') {
      this.phase = 'lost'
      this.#notice('error', { error: Error('busy') })
    } else if (
      msg.type === 'prepare' &&
      (this.phase === 'lobby' || (this.phase === 'running' && this.match?.status === 'finished')) &&
      validSeat(this.seat, this.players)
    ) {
      this.#prepare(msg.room, msg.record, msg.game)
      this.#send(host, { type: 'ready', room: this.#epoch, hash: this.match.snapshot().hash })
    } else if (msg.type === 'go' && msg.room === this.#epoch && this.phase === 'preparing') {
      this.#begin()
    } else if (msg.type === 'park') {
      this.saved = this.match?.recording() ?? this.saved
      this.phase = 'lobby'
      this.#notice('lost')
    }
  }
  #prepare(epoch, record, game) {
    if (!Number.isInteger(epoch) || epoch < 0 || epoch > 0xffffffff) throw Error('room')
    const options = { ...settings, players: this.players, seat: this.seat, room: epoch }
    if (record) {
      if (
        record.players !== this.players ||
        Object.keys(settings).some(key => record[key] !== settings[key])
      )
        throw Error('wrong-match')
    }
    const next = record
      ? Rollback.resume(this.#source, record, options)
      : new Rollback(this.#source, options)
    if (game !== undefined && next.game !== game) {
      next.dispose()
      throw Object.assign(Error('game'), { code: 'game' })
    }
    if (record && this.match && this.saved) {
      const agreed = Math.min(next.confirmed, this.match.confirmed)
      if (JSON.stringify(next.recording(agreed)) !== JSON.stringify(this.match.recording(agreed))) {
        next.dispose()
        throw Object.assign(Error('desync'), { code: 'desync' })
      }
    }
    this.match?.dispose()
    this.match = next
    this.#epoch = epoch
    this.#ready.clear()
    this.#started = now()
    this.phase = 'preparing'
    this.#notice('ready')
  }
  #begin() {
    this.phase = 'running'
    this.saved = null
    this.#lastProof = now()
    this.#notice('start')
  }
  #check() {
    if (
      this.phase === 'running' &&
      this.match.status === 'finished' &&
      this.#lastWord !== String(this.#epoch)
    ) {
      this.#lastWord = String(this.#epoch)
      this.#all(this.match.heartbeat())
      this.#notice('finish')
    }
  }
  start(restart = false) {
    if (!this.host || !this.prepared || (!restart && this.phase !== 'lobby')) throw Error('room')
    const record = restart ? null : this.saved
    this.#prepare(token(), record)
    this.#all({ type: 'prepare', room: this.#epoch, game: this.match.game, record })
  }
  tick(input) {
    if (this.phase !== 'running') return false
    const result = this.match.step(input)
    if (result.advanced) this.#all(result.packet)
    else if (now() - this.#lastProof > 100) {
      this.#all(result.packet)
      this.#lastProof = now()
    }
    this.#check()
    return result.advanced
  }
  #poll() {
    if (this.#closing || this.phase === 'lost') return
    if (this.host) {
      if (this.#pending && this.#connecting && now() - this.#connecting > 12000) {
        this.cancelOffer()
        this.#notice('error', { error: Error('candidates') })
      }
      for (const [id, p] of this.#peers) if (now() - p.last > 6000) this.#drop(id)
    } else {
      if (this.phase === 'joining') {
        if (this.#tab) this.#send(host, { type: 'join' })
        if (now() - this.#lastHost > 15000 && this.mode === 'tabs') this.#drop(host)
        return
      }
      if (now() - this.#lastHost > 6000) {
        this.#drop(host)
        return
      }
    }
    if (this.phase === 'preparing' && now() - this.#started > 9000) {
      this.#notice('error', { error: Error('timeout') })
      this.close()
      return
    }
    if (this.phase === 'running') {
      this.#all(this.match.heartbeat())
      this.#lastProof = now()
      this.#notice('wake')
    } else this.#all({ type: 'ping' })
  }
  #link(key) {
    const channel = cable({
      open: () => {
        if (this.host) this.#join(key)
        else this.#send(host, { type: 'join' })
      },
      receive: data => this.#receive(key, data),
      down: () => this.#drop(key),
    })
    this.#cables.set(key, channel)
    return channel
  }
  async offer() {
    if (!this.host || this.mode !== 'lan' || this.prepared || this.phase !== 'lobby')
      throw Error('room')
    this.cancelOffer()
    const ticket = (this.#pending = id())
    try {
      return await this.#link(ticket).offer(ticket)
    } catch (error) {
      this.cancelOffer()
      throw error
    }
  }
  cancelOffer() {
    if (!this.#pending) return
    this.#cables.get(this.#pending)?.close()
    this.#cables.delete(this.#pending)
    this.#pending = null
    this.#connecting = 0
  }
  async accept(text) {
    if (this.host || this.mode !== 'lan' || this.phase !== 'joining') throw Error('room')
    const invite = readSignal(text, 'offer')
    return this.#link(host).answer(invite)
  }
  async complete(text) {
    if (!this.#pending) throw Error('room')
    const response = readSignal(text, 'answer', this.#pending)
    await this.#cables.get(this.#pending).finish(response)
    if (this.#pending) this.#connecting = now()
  }
  close() {
    if (this.#closing) return
    this.#all({ type: 'leave' })
    this.#closing = true
    clearInterval(this.#timer)
    this.#tab?.close()
    for (const cable of this.#cables.values()) cable.close()
    this.#cables.clear()
    this.#peers.clear()
    this.match?.dispose()
    this.match = null
    this.phase = 'closed'
  }
}
