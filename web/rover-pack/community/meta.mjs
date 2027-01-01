// The optional message is literal text. Never turn it into HTML or live links.
import { invitation, shareSource } from '../mini/identity.mjs'
export const MAX_NOTE = 150
export const noteOf = value =>
  typeof value === 'string'
    ? value
        .normalize('NFC')
        .replace(/[\p{Cc}\u061c\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]+/gu, ' ')
        .replace(/\s+/gu, ' ')
        .trim()
    : ''
export const mapNumber = value => {
  const s = String(value ?? '')
  return /^[1-9][0-9]{3,12}$/.test(s) && Number(s) <= 2 ** 40 ? Number(s) : 0
}
export const driverTag = tag => (typeof tag === 'string' && /^[A-Z2-9]{5}$/.test(tag) ? tag : '')
export function invite(address, id, challenge = '') {
  const n = mapNumber(id)
  if (!n) return ''
  const mini = invitation('map', n, challenge)
  if (mini) return mini
  const url = new URL(shareSource(address))
  url.username = url.password = url.search = url.hash = ''
  url.searchParams.set('map', String(n))
  if (driverTag(challenge)) url.searchParams.set('challenge', challenge)
  return url.href
}
export function shared(address) {
  const url = new URL(address)
  const id =
    mapNumber(url.searchParams.get('map')) ||
    mapNumber(/[#&]world=(\d+)(?:$|&)/.exec(url.hash)?.[1])
  const challenge = id ? driverTag(url.searchParams.get('challenge')) : ''
  const code = /[#&]circuit=([\w-]+)/.exec(url.hash)?.[1]
  if (!id && !code) return null
  url.searchParams.delete('map')
  url.searchParams.delete('challenge')
  return { id, challenge, code, clean: url.pathname + url.search }
}
