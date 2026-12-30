// Inputs of rovers, packed for the network, for replays and for records.
// Shared by the page and by the server in web/rover-server.
//
// Inside the game an input is one 32-bit word, as the published game packs it:
// steering 11 bits, throttle 10, brake 10, recover 1. A brake of exactly 1 of
// 1023 means turbo. All ones means that the bot of the simulation drives.
export const HZ = 120
export const BOT = 0xffffffff
export const REST = 1023 // hands off: straight, no pedal
export const LIMIT = HZ * 60 * 6 // the longest race in ticks

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const unit = v => clamp(Number.isFinite(v) ? v : 0, 0, 1)

/** An input as the driver gives it -> one word. */
export function pack(n) {
  if (!n) return REST
  const steer = 1023 + Math.round(clamp(Number.isFinite(n.steer) ? n.steer : 0, -1, 1) * 1023)
  const pedal = Math.round(unit(n.brake) * 1023)
  const brake = n.turbo && !(n.brake > 0.03) ? 1 : pedal === 1 ? 0 : pedal
  return (
    (steer |
      (Math.round(unit(n.throttle) * 1023) << 11) |
      (brake << 21) |
      (n.recover ? 0x80000000 : 0)) >>>
    0
  )
}

/** One word -> an input for the simulation, null for the bot. */
export function unpack(word, into = {}) {
  if (word === BOT) return null
  const brake = (word >>> 21) & 1023
  into.steer = ((word & 2047) - 1023) / 1023
  into.throttle = ((word >>> 11) & 1023) / 1023
  into.turbo = brake === 1
  into.brake = into.turbo ? 0 : brake / 1023
  into.recover = !!(word >>> 31)
  return into
}

// The wire has 8 bits for steering and 5 for each pedal. The driver of the
// page gets exactly these values too, so the prediction of the own rover is
// not an estimate: it is the same number that the server will use.
const STEER = 125
const PEDAL = 31
const fields = word => {
  const brake = (word >>> 21) & 1023
  return [
    clamp(Math.round((((word & 2047) - 1023) * STEER) / 1023), -STEER, STEER),
    Math.round((((word >>> 11) & 1023) * PEDAL) / 1023) |
      ((word >>> 31) << 5) |
      ((brake === 1 ? 1 : 0) << 6),
    brake === 1 ? 0 : Math.round((brake * PEDAL) / 1023),
  ]
}
const word = (steer, gas, brake) => {
  const b = gas & 64 ? 1 : Math.round((brake * 1023) / PEDAL)
  return (
    ((1023 + Math.round((steer * 1023) / STEER)) |
      (Math.round(((gas & 31) * 1023) / PEDAL) << 11) |
      (b << 21) |
      (gas & 32 ? 0x80000000 : 0)) >>>
    0
  )
}
/** Round a word to what the wire can carry. */
export const coarse = w => (w === BOT ? BOT : word(...fields(w)))

/** Bytes that grow as they are written. */
export function writer(size = 64) {
  let data = new Uint8Array(size)
  let at = 0
  const room = n => {
    if (at + n <= data.length) return
    const next = new Uint8Array(Math.max(data.length * 2, at + n))
    next.set(data)
    data = next
  }
  const self = {
    byte(v) {
      room(1)
      data[at++] = v
      return self
    },
    /** 7 bits per byte, small numbers first. */
    int(v) {
      room(5)
      for (; v > 127; v = Math.floor(v / 128)) data[at++] = (v % 128) | 128
      data[at++] = v
      return self
    },
    word(v) {
      room(4)
      for (let k = 0; k < 4; k++) data[at++] = (v >>> (8 * k)) & 255
      return self
    },
    bytes(v) {
      room(v.length)
      data.set(v, at)
      at += v.length
      return self
    },
    get length() {
      return at
    },
    done: () => data.slice(0, at),
    clear() {
      at = 0
      return self
    },
  }
  return self
}

export function reader(data) {
  let at = 0
  const need = n => {
    if (at + n > data.length) throw RangeError('The message is too short.')
  }
  const self = {
    byte() {
      need(1)
      return data[at++]
    },
    int() {
      let v = 0
      for (let k = 1; ; k *= 128) {
        const b = self.byte()
        v += (b & 127) * k
        if (b < 128) return v
        if (k > 2 ** 28) throw RangeError('The number is too long.')
      }
    },
    word() {
      need(4)
      at += 4
      return (
        (data[at - 4] | (data[at - 3] << 8) | (data[at - 2] << 16) | (data[at - 1] << 24)) >>> 0
      )
    },
    rest() {
      const part = data.subarray(at)
      at = data.length
      return part
    },
    bytes(n) {
      need(n)
      at += n
      return data.subarray(at - n, at)
    },
    get left() {
      return data.length - at
    },
  }
  return self
}

/** Bytes as text for JSON, and back. Works in the page and on the server. */
export function toText(data) {
  let out = ''
  for (let at = 0; at < data.length; at += 8192)
    out += String.fromCharCode(...data.subarray(at, at + 8192))
  return btoa(out).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}
export const fromText = text =>
  Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0))

/**
 * The inputs of one rover over a race: changes only, each with its tick.
 * `end` says how far the inputs are known: every tick before it is final.
 */
export function stream(first = REST) {
  const ticks = [0]
  const words = [first]
  let look = 0
  const self = {
    ticks,
    words,
    end: 0,
    /** The word that holds from `tick` on. Ticks only grow. */
    set(tick, value) {
      const last = ticks.length - 1
      if (tick < ticks[last]) throw RangeError('An input may not change the past.')
      if (value === words[last]) return
      if (tick === ticks[last]) {
        words[last] = value
        if (last && words[last - 1] === value) {
          ticks.pop()
          words.pop()
        }
      } else {
        ticks.push(tick)
        words.push(value)
      }
    },
    /** The word at a tick. Fast when ticks come in order. */
    at(tick) {
      if (look >= ticks.length || ticks[look] > tick) look = 0
      if (tick >= ticks[ticks.length - 1]) return words[(look = ticks.length - 1)]
      while (look + 1 < ticks.length && ticks[look + 1] <= tick) look++
      return words[look]
    },
    get last() {
      return words[words.length - 1]
    },
    /** Become the same as another stream. */
    copy(other) {
      ticks.splice(0, Infinity, ...other.ticks)
      words.splice(0, Infinity, ...other.words)
      look = 0
    },
    /** Forget changes from a tick on. */
    cut(tick) {
      while (ticks.length > 1 && ticks[ticks.length - 1] >= tick) {
        ticks.pop()
        words.pop()
      }
      look = 0
    },
  }
  return self
}

// One change: a byte with the distance in ticks (0 to 14, else a number
// follows) and with the fields that differ, then only those fields.
function putChange(out, gap, from, to) {
  const a = from === BOT ? [0, 0, 0] : fields(from)
  const b = to === BOT ? [0, 0, 0] : fields(to)
  const bits =
    to === BOT
      ? 8
      : (a[0] !== b[0] ? 1 : 0) | (a[1] !== b[1] ? 2 : 0) | (a[2] !== b[2] ? 4 : 0) || 1
  out.byte(((gap < 15 ? gap + 1 : 0) << 4) | bits)
  if (gap > 14) out.int(gap)
  if (bits & 1) out.byte(b[0] + STEER)
  if (bits & 2) out.byte(b[1])
  if (bits & 4) out.byte(b[2])
}
function takeChange(src, from) {
  const head = src.byte()
  const gap = head >> 4 ? (head >> 4) - 1 : src.int()
  if (head & 8) return [gap, BOT]
  const a = from === BOT ? [0, 0, 0] : fields(from)
  if (head & 1) a[0] = src.byte() - STEER
  if (head & 2) a[1] = src.byte()
  if (head & 4) a[2] = src.byte()
  if (Math.abs(a[0]) > STEER || a[1] > 127 || a[2] > PEDAL) throw RangeError('Not an input.')
  return [gap, word(...a)]
}

/** The changes of a stream in [from, to), with how far it is known after them. */
export function putSpan(out, s, from, to) {
  let first = s.ticks.length
  while (first > 0 && s.ticks[first - 1] >= from) first--
  if (!first && s.words[0] === REST) first = 1
  let last = first
  while (last < s.ticks.length && s.ticks[last] < to) last++
  out.int(to - from).int(last - first)
  let at = from
  for (let k = first; k < last; k++) {
    putChange(out, s.ticks[k] - at, k ? s.words[k - 1] : REST, s.words[k])
    at = s.ticks[k]
  }
  return out
}
/** Reads what putSpan wrote. Returns [span, changes] with changes as [tick, word]. */
export function takeSpan(src, from, before, most = LIMIT) {
  const span = src.int()
  const count = src.int()
  if (span > most || count > span) throw RangeError('Too many inputs.')
  const list = []
  let at = from
  let last = before
  for (let k = 0; k < count; k++) {
    const [gap, value] = takeChange(src, last)
    at += gap
    if ((k && !gap) || at >= from + span) throw RangeError('An input outside its span.')
    list.push([at, value])
    last = value
  }
  return [span, list]
}

/**
 * A whole drive as bytes, for records. `inputs` holds one word per tick. A
 * record must repeat exactly, so inputs finer than the wire keep every bit.
 */
export function putDrive(inputs) {
  const s = stream(REST)
  let fine = 0
  for (let t = 0; t < inputs.length; t++) {
    s.set(t, inputs[t] >>> 0)
    if (coarse(inputs[t] >>> 0) !== inputs[t] >>> 0) fine = 1
  }
  const out = writer(1024).byte(fine)
  if (!fine) return putSpan(out, s, 0, inputs.length).done()
  out.int(inputs.length).int(s.ticks.length)
  s.ticks.forEach((tick, k) => {
    out.int(k ? tick - s.ticks[k - 1] : tick)
    // The word relative to the one before, low bits first: steering changes most.
    out.int((s.words[k] ^ (k ? s.words[k - 1] : REST)) >>> 0)
  })
  return out.done()
}
export function takeDrive(bytes, most = LIMIT) {
  const src = reader(bytes)
  let span
  let list = []
  if (!src.byte()) [span, list] = takeSpan(src, 0, REST, most)
  else {
    span = src.int()
    const count = src.int()
    if (span > most || count > span + 1) throw RangeError('Too many inputs.')
    for (let k = 0, at = 0, value = REST; k < count; k++) {
      const gap = src.int()
      at += gap
      value = (value ^ src.int()) >>> 0
      if ((k && !gap) || at >= span) throw RangeError('An input outside its span.')
      list.push([at, value])
    }
  }
  if (src.left) throw RangeError('Bytes after the drive.')
  const inputs = new Uint32Array(span).fill(REST)
  list.forEach(([tick, value], k) => inputs.fill(value, tick, list[k + 1]?.[0] ?? span))
  return inputs
}

// The line of a ghost, 30 poses a second: [x, y, z, yaw, pitch, roll, progress].
// Millimetres and angles as differences to the pose before, so 14 bytes a pose.
const TURN = 10430 // steps per radian: pi fits into 16 bits
const ROUND = Math.round(2 * Math.PI * TURN)
const SCALE = [1000, 1000, 1000, TURN, TURN, TURN, 1000]
export function putPath(path) {
  const view = new DataView(new ArrayBuffer(28 + path.length * 14))
  const last = SCALE.map((k, i) => Math.round((path[0]?.[i] ?? 0) * k))
  last.forEach((v, i) => view.setInt32(i * 4, v, true))
  path.forEach((pose, n) =>
    SCALE.forEach((k, i) => {
      let step = Math.round(pose[i] * k) - last[i]
      if (k === TURN) step -= Math.round(step / ROUND) * ROUND
      view.setInt16(28 + n * 14 + i * 2, Math.max(-32767, Math.min(32767, step)), true)
      // What the reader has, so that a jump beyond the range closes by itself.
      last[i] += view.getInt16(28 + n * 14 + i * 2, true)
    }),
  )
  return new Uint8Array(view.buffer)
}
export function takePath(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const last = SCALE.map((_, i) => view.getInt32(i * 4, true))
  return Array.from({ length: (bytes.length - 28) / 14 }, (_, n) =>
    SCALE.map((k, i) => (last[i] += view.getInt16(28 + n * 14 + i * 2, true)) / k),
  )
}

// ---- protocol 1: 30 frames a second, four ticks each ----
export const FRAME = 4
export function frame1(round, frame, hash, words) {
  const view = new DataView(new ArrayBuffer(13 + words.length * 4))
  view.setUint8(0, 1)
  view.setUint32(1, round, true)
  view.setUint32(5, frame, true)
  view.setUint32(9, hash, true)
  words.forEach((v, i) => view.setUint32(13 + 4 * i, v, true))
  return new Uint8Array(view.buffer)
}
export function snapshot1(round, frame, save) {
  const out = new Uint8Array(9 + save.length)
  const view = new DataView(out.buffer)
  view.setUint8(0, 2)
  view.setUint32(1, round, true)
  view.setUint32(5, frame, true)
  out.set(save, 9)
  return out
}
export function history1(round, from, words) {
  const view = new DataView(new ArrayBuffer(9 + words.length * 4))
  view.setUint8(0, 3)
  view.setUint32(1, round, true)
  view.setUint32(5, from, true)
  words.forEach((v, i) => view.setUint32(9 + 4 * i, v, true))
  return new Uint8Array(view.buffer)
}
export function input1(round, value) {
  const view = new DataView(new ArrayBuffer(9))
  view.setUint8(0, 4)
  view.setUint32(1, round, true)
  view.setUint32(5, value, true)
  return new Uint8Array(view.buffer)
}
/** The check that travels in a frame: it sits inside every snapshot. */
export const checkOf = save =>
  new DataView(save.buffer, save.byteOffset, save.byteLength).getUint32(8, true)
