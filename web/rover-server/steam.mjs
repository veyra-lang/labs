// Valve's publisher Web API is only reached from this server, never
// from Electron. A browser can't select the AppID or the verifier.
// https://partner.steamgames.com/doc/webapi/ISteamUserAuth
import { createHash } from 'node:crypto'
import { levelOf } from '../rover-pack/driver.mjs'
export const STEAM_ORIGIN = 'rover://app'
const endpoint = 'https://partner.steam-api.com/'
export const STEAM_IDENTITY = 'rover-rally'
export function steamVerifier({ appId, publisherKey, request = fetch, clock = Date.now } = {}) {
  if (!appId && !publisherKey) return null
  if (
    !Number.isSafeInteger(appId) ||
    appId <= 0 ||
    appId > 4294967295 ||
    appId === 480 ||
    typeof publisherKey !== 'string' ||
    !/^[A-Za-z0-9_-]{16,128}$/.test(publisherKey)
  )
    throw Error('Complete the Steam publisher configuration before enabling the desktop edition.')
  let pending = 0
  async function read(method, fields, signal) {
    const url = new URL(method, endpoint)
    for (const [k, v] of Object.entries({ ...fields, appid: String(appId) }))
      url.searchParams.set(k, v)
    const res = await request(url, {
      method: 'GET',
      headers: { 'x-webapi-key': publisherKey, Accept: 'application/json' },
      redirect: 'error',
      cache: 'no-store',
      signal,
    })
    if (!res.ok || Number(res.headers?.get?.('content-length')) > 32768) return null
    const value = await res.text()
    return value.length <= 32768 ? JSON.parse(value) : null
  }
  return {
    async authenticate(ticket) {
      if (
        typeof ticket !== 'string' ||
        ticket.length < 64 ||
        ticket.length > 8192 ||
        ticket.length % 2 ||
        !/^[0-9a-f]+$/.test(ticket) ||
        pending >= 8
      )
        return null
      pending++
      try {
        const signal = AbortSignal.timeout(8500)
        const user = await read(
          'ISteamUserAuth/AuthenticateUserTicket/v1/',
          { ticket, identity: STEAM_IDENTITY },
          signal,
        )
        const verified = user?.response?.params
        const id = verified?.steamid
        if (
          verified?.result !== 'OK' ||
          typeof id !== 'string' ||
          !/^[1-9][0-9]{16,19}$/.test(id) ||
          BigInt(id) > 0xffffffffffffffffn ||
          verified.publisherbanned === true
        )
          return null
        const owner = await read('ISteamUser/CheckAppOwnership/v4/', { steamid: id }, signal)
        // Family Sharing and free weekends use the current player, not
        // the subscriber who owns the license. Never merge the two profiles.
        if (owner?.appownership?.ownsapp !== true) return null
        return {
          id,
          stamp: createHash('sha256').update('rover/steam/').update(ticket).digest('hex'),
          expires: clock() + 5 * 60 * 1000,
        }
      } catch {
        return null
      } finally {
        pending--
      }
    },
  }
}
export function steamAchievements(player, book, published) {
  const out = []
  if (book?.feats?.finish > 0 || player.wins > 0) out.push('FIRST_FINISH')
  if (book?.stats?.wins > 0 || player.wins > 0) out.push('FIRST_WIN')
  if (
    Object.values(book?.tops ?? {}).some(n => n > 0) ||
    book?.today?.medal > 0 ||
    Object.values(book?.dailyMedal ?? {}).some(n => n > 0)
  )
    out.push('FIRST_MEDAL')
  if (published > 0) out.push('FIRST_PUBLISH')
  if (player.rated > 0) out.push('FIRST_RANKED')
  if (levelOf(book?.xp ?? 0).level >= 10) out.push('LEVEL_10')
  return out
}
