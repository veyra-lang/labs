import { kernel, layout } from '../gen/relay.mjs'

export const CALL = 1,
  RESULT = 2,
  FAILURE = 3,
  CANCEL = 4
export const status = [
  'ok',
  'busy',
  'timeout',
  'cancelled',
  'unavailable',
  'handler',
  'duplicate',
  'invalid',
  'closed',
]
export const empty = new Uint8Array()
export const frameLimit = 24 + 32768
export const jsonLimit = 45056

export class RelayError extends Error {
  constructor(code, message = code) {
    super(message)
    this.name = 'RelayError'
    this.code = code
  }
}
function check(condition) {
  if (!condition) throw new RelayError('invalid', 'Invalid Veyra RPC frame')
}
function base64(bytes) {
  if (bytes.toBase64) return bytes.toBase64()
  if (typeof Buffer !== 'undefined')
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64')
  let out = ''
  for (let i = 0; i < bytes.length; i += 4096)
    out += String.fromCharCode(...bytes.subarray(i, i + 4096))
  return btoa(out)
}
function binary(value) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(value, { lastChunkHandling: 'strict' })
  check(/^[A-Za-z0-9+/]*={0,2}$/.test(value) && value.length % 4 === 0)
  if (typeof Buffer !== 'undefined') {
    const b = Buffer.from(value, 'base64')
    return new Uint8Array(b.buffer, b.byteOffset, b.byteLength)
  }
  return Uint8Array.from(atob(value), c => c.charCodeAt(0))
}

export const size = data => (typeof data === 'string' ? data.length : data.byteLength)
export function identical(a, b) {
  if (a === b) return true
  if (typeof a === 'string' || typeof b === 'string' || a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}
const i32 = x => Number.isInteger(x) && x >= -2147483648 && x <= 2147483647

export function wire(format = 'binary') {
  if (!['binary', 'json'].includes(format)) throw TypeError('Expected binary or json')
  const vm = kernel()
  const header = new Uint8Array(vm.memory.buffer, layout.Frame_bytes, 24)
  const json = format === 'json'
  function validate(op, service, seq, budget, count, width, data) {
    check(
      i32(op) &&
        i32(service) &&
        i32(seq) &&
        i32(budget) &&
        i32(count) &&
        i32(width) &&
        data instanceof Uint8Array &&
        data.length <= 32768 &&
        vm.valid(op, service, seq, budget, count, width, data.length),
    )
  }
  function encode(op, service, seq, budget, count = 0, width = 0, data = empty) {
    validate(op, service, seq, budget, count, width, data)
    if (json)
      return JSON.stringify({ v: 1, op, service, seq, budget, count, width, data: base64(data) })
    check(vm.Frame_pack(op, service, seq, budget, count, width) === 24)
    const out = new Uint8Array(24 + data.length)
    out.set(header)
    out.set(data, 24)
    return out
  }
  function decode(raw) {
    if (json) {
      check(typeof raw === 'string' && raw.length <= jsonLimit)
      const frame = JSON.parse(raw)
      check(frame?.v === 1 && typeof frame.data === 'string' && frame.data.length <= 43692)
      const { op, service, seq, budget, count, width } = frame
      const data = binary(frame.data)
      validate(op, service, seq, budget, count, width, data)
      return { op, service, seq, budget, count, width, data, raw }
    }
    if (raw instanceof ArrayBuffer) raw = new Uint8Array(raw)
    check(raw instanceof Uint8Array && raw.length >= 24 && raw.length <= frameLimit)
    header.set(raw.subarray(0, 24))
    check(vm.decode(raw.length - 24))
    return {
      op: vm.Frame_op.value,
      service: vm.Frame_service.value,
      seq: vm.Frame_seq.value,
      budget: vm.Frame_budget.value,
      count: vm.Frame_count.value,
      width: vm.Frame_width.value,
      data: raw.subarray(24),
      raw,
    }
  }
  return { vm, encode, decode }
}
