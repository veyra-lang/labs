// One-use device migration. Only the players' browsers see the code and
// snapshot. The server matches a separate lookup digest and relays ciphertext.
import { fromText, toText } from './wire.mjs'

export const TRANSFER_TTL = 10 * 60_000
export const PART_BYTES = 96 * 1024
export const SNAPSHOT_BYTES = 64 * 1024 * 1024
export const SEALED_BYTES = 32 * 1024 * 1024

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const encode = s => new TextEncoder().encode(s)
const hash = async text => new Uint8Array(await crypto.subtle.digest('SHA-256', encode(text)))
export const freshCode = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(20)), n => alphabet[n % 32]).join('')
export const grouped = code => code.match(/.{1,4}/g)?.join('-') ?? ''
export function codeOf(text) {
  const code = String(text ?? '')
    .trim()
    .replace(/[\s-]/g, '')
    .toUpperCase()
  return /^[A-HJ-NP-Z2-9]{20}$/.test(code) ? code : null
}
// Older four-group codes point only to an online identity. Never accept
// them in place of a full transfer key, including in a link.
export function legacyCode(text) {
  const value = String(text ?? '')
    .trim()
    .toUpperCase()
    .replace(/[\s-]/g, '')
  return /^[A-HJ-NP-Z2-9]{16}$/.test(value) ? grouped(value) : null
}
export function transferLink(href, code) {
  const link = new URL(href)
  link.search = ''
  link.hash = 'driver=' + code
  return link.href
}
export function codeFromLink(href) {
  try {
    const url = new URL(href)
    return url.hash.startsWith('#driver=') ? codeOf(url.hash.slice(8)) : null
  } catch {
    return null
  }
}
export async function newDevice(existing) {
  const key = existing ?? toText(crypto.getRandomValues(new Uint8Array(32)))
  return { key, device: toText(await hash(key)) }
}
export const lookup = async code => toText(await hash('Rover Rally / lookup / 1 / ' + code))

async function cipher(code) {
  const bits = await hash('Rover Rally / snapshot / 1 / ' + code)
  return crypto.subtle.importKey('raw', bits, 'AES-GCM', false, ['encrypt', 'decrypt'])
}
const parameters = (iv, tag) => ({
  name: 'AES-GCM',
  iv,
  additionalData: encode('Rover Rally / 1 / ' + tag),
})
async function convert(bytes, stream, limit) {
  const read = new Blob([bytes]).stream().pipeThrough(stream).getReader()
  const chunks = []
  let length = 0
  for (;;) {
    const { done, value } = await read.read()
    if (done) break
    length += value.byteLength
    if (length > limit) {
      await read.cancel()
      throw Error('Save too large to transfer. Your progress is safe here.')
    }
    chunks.push(value)
  }
  const joined = new Uint8Array(length)
  let at = 0
  for (const part of chunks) {
    joined.set(part, at)
    at += part.length
  }
  return joined
}

export async function seal(save, code, tag) {
  const raw = encode(JSON.stringify(save))
  if (raw.length > SNAPSHOT_BYTES)
    throw Error('Save too large to transfer. Your progress is safe here.')
  const gzip = typeof CompressionStream === 'function' && typeof DecompressionStream === 'function'
  const body = gzip ? await convert(raw, new CompressionStream('gzip'), SEALED_BYTES) : raw
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const locked = await crypto.subtle.encrypt(parameters(iv, tag), await cipher(code), body)
  const bytes = new Uint8Array(13 + locked.byteLength)
  if (bytes.length > SEALED_BYTES)
    throw Error('Save too large to transfer. Your progress is safe here.')
  bytes[0] = gzip ? 1 : 0
  bytes.set(iv, 1)
  bytes.set(new Uint8Array(locked), 13)
  return bytes
}

export async function unseal(bytes, code, tag) {
  if (bytes.length < 30 || bytes.length > SEALED_BYTES || bytes[0] > 1) throw Error('Invalid save.')
  const unlocked = await crypto.subtle.decrypt(
    parameters(bytes.slice(1, 13), tag),
    await cipher(code),
    bytes.subarray(13),
  )
  let raw = new Uint8Array(unlocked)
  if (bytes[0]) {
    if (typeof DecompressionStream !== 'function')
      throw Error('Update this browser to open the save.')
    raw = await convert(raw, new DecompressionStream('gzip'), SNAPSHOT_BYTES)
  }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw))
}

// The small leaky bucket in the race protocol is kept for game messages.
// Pace file parts independently so they never queue behind a slow upload.
async function parts(size, onPart, advance, signal) {
  for (let start = 0; start < size; start += PART_BYTES) {
    signal?.throwIfAborted()
    const at = performance.now()
    const end = Math.min(size, start + PART_BYTES)
    await onPart(start / PART_BYTES, start, end)
    advance?.(end / size)
    if (end < size) {
      const ms = 120 - (performance.now() - at)
      if (ms > 0) await new Promise(done => setTimeout(done, ms))
    }
  }
  signal?.throwIfAborted()
}

export function sendParts(call, bytes, advance, signal) {
  return parts(
    bytes.byteLength,
    (index, start, end) => call('push', { index, data: toText(bytes.subarray(start, end)) }),
    advance,
    signal,
  )
}
export async function getParts(call, size, advance, signal) {
  if (!Number.isSafeInteger(size) || size < 30 || size > SEALED_BYTES) throw Error('Invalid size.')
  const bytes = new Uint8Array(size)
  await parts(
    size,
    async (index, start, end) => {
      const { data } = await call('pull', { index })
      const part = fromText(data)
      if (part.length !== end - start) throw Error('Incomplete save.')
      bytes.set(part, start)
    },
    advance,
    signal,
  )
  return bytes
}
