import { machine } from './runtime.mjs'
import { orders, ringIn } from './orders.mjs'
export const bookKey = 'fizz.counter.1.'
const deadline = 150 * 60
const stride = 20
const valid = ok => {
  if (!ok) throw Error('Use an unmodified Counter Run recording.')
}
const integer = (n, max) => Number.isInteger(n) && n >= 0 && n <= max
function base64(data) {
  let s = ''
  for (let i = 0; i < data.length; i += 4096)
    s += String.fromCharCode(...data.subarray(i, i + 4096))
  return btoa(s)
}
// Each row is a duration, a ten-bit button mask, an optional weapon,
// two stick directions and two view angles. Values reach the motor as
// the same 32-bit numbers on both playback and the original frame.
export function receipt(card, skin, gun) {
  const bytes = new Uint8Array(deadline * stride),
    view = new DataView(bytes.buffer)
  let at = -stride,
    length = 0
  function append(input) {
    valid(length < deadline && integer(input.keys, 1023) && integer(input.gun + 1, 6))
    const mask = input.keys | ((input.gun + 1) << 10)
    const f = Math.fround(input.forward),
      s = Math.fround(input.side),
      y = Math.fround(input.yaw),
      p = Math.fround(input.pitch)
    valid(Math.abs(f) <= 1.01 && Math.abs(s) <= 1.01 && Math.abs(y) <= 40 && Math.abs(p) <= 2)
    if (
      at >= 0 &&
      view.getUint16(at + 2, true) === mask &&
      view.getFloat32(at + 4, true) === f &&
      view.getFloat32(at + 8, true) === s &&
      view.getFloat32(at + 12, true) === y &&
      view.getFloat32(at + 16, true) === p
    ) {
      view.setUint16(at, view.getUint16(at, true) + 1, true)
    } else {
      at += stride
      view.setUint16(at, 1, true)
      view.setUint16(at + 2, mask, true)
      view.setFloat32(at + 4, f, true)
      view.setFloat32(at + 8, s, true)
      view.setFloat32(at + 12, y, true)
      view.setFloat32(at + 16, p, true)
    }
    length++
  }
  function encode() {
    return JSON.stringify([card.id, skin, gun, base64(bytes.subarray(0, at + stride))])
  }
  return {
    append,
    encode,
    get length() {
      return length
    },
  }
}
function unpack(card, raw) {
  valid(typeof raw === 'string' && raw.length > 0 && raw.length <= (deadline * stride * 4) / 3 + 64)
  const data = JSON.parse(raw)
  valid(Array.isArray(data) && data.length === 4)
  const [id, skin, gun, tape] = data
  valid(id === card.id && integer(skin, 9) && integer(gun, 5) && typeof tape === 'string')
  const bytes = Uint8Array.from(atob(tape), c => c.charCodeAt(0))
  valid(bytes.length >= stride && bytes.length % stride === 0 && bytes.length <= stride * deadline)
  const view = new DataView(bytes.buffer)
  let rows = 0
  for (let at = 0; at < bytes.length; at += stride) {
    const count = view.getUint16(at, true)
    rows += count
    valid(count > 0 && rows <= deadline)
  }
  let index = 0,
    remain = 0,
    input = null
  function next() {
    if (!remain) {
      valid(index < bytes.length)
      remain = view.getUint16(index, true)
      const mask = view.getUint16(index + 2, true)
      input = {
        keys: mask & 1023,
        gun: (mask >> 10) - 1,
        forward: view.getFloat32(index + 4, true),
        side: view.getFloat32(index + 8, true),
        yaw: view.getFloat32(index + 12, true),
        pitch: view.getFloat32(index + 16, true),
      }
      index += stride
    }
    remain--
    return input
  }
  return { skin, gun, rows, next }
}
export function ringTick(vm, input) {
  const ok = vm.e.command(
    0,
    vm.s.clock + 1,
    input.forward,
    input.side,
    input.yaw,
    input.pitch,
    input.keys,
    input.gun,
  )
  valid(ok && vm.s.result === -2)
  vm.e.tick()
}
export function verifyOrder(vm, card, raw) {
  const tape = unpack(card, raw)
  ringIn(vm, card, tape.skin, tape.gun)
  for (let i = 0; i < tape.rows; i++) ringTick(vm, tape.next())
  valid(vm.s.result === 0 && vm.s.clock === tape.rows && vm.s.scoreA === 6)
  return {
    raw,
    stars: vm.e.orderStars(),
    ticks: tape.rows,
    falls: vm.a.player.falls[0],
    pops: vm.a.player.pops[0],
  }
}
export function orderBook(program, store) {
  const scratch = machine(program),
    wins = []
  let permanent = !!store
  for (const card of orders) {
    let raw
    try {
      raw = store?.getItem(bookKey + card.id)
    } catch {
      permanent = false
      break
    }
    if (!raw) break
    try {
      wins.push(verifyOrder(scratch, card, raw))
    } catch {
      break
    }
  }
  const unlocked = () => Math.min(50, wins.length + 1)
  function start(vm, id, skin, gun, watch = false) {
    valid(integer(id, unlocked()) && id >= 1)
    const card = orders[id - 1]
    if (watch) {
      const tape = unpack(card, wins[id - 1]?.raw)
      ringIn(vm, card, tape.skin, tape.gun)
      return { card, tape, watch }
    }
    ringIn(vm, card, skin, gun)
    return { card, tape: receipt(card, skin, gun), watch: false }
  }
  function check(session) {
    const { card, tape, watch } = session
    valid(!watch && card.id <= unlocked())
    const original = wins[card.id - 1],
      run = verifyOrder(scratch, card, tape.encode())
    const better =
      !original ||
      run.stars > original.stars ||
      (run.stars === original.stars && run.ticks < original.ticks)
    if (better) {
      wins[card.id - 1] = run
      try {
        store?.setItem(bookKey + card.id, run.raw)
      } catch {
        permanent = false
      }
    }
    return { run, better }
  }
  return {
    get permanent() {
      return permanent
    },
    wins,
    unlocked,
    start,
    check,
  }
}
