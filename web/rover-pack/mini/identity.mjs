// The build passes the authenticated WebView through a private closure. No
// bearer token is put on RoverPack, window, localStorage or a share URL.
const context = typeof ROVER_MINI === 'object' ? ROVER_MINI : null
export const localPreview = context?.platform === 'preview'
export const clientAccount = localPreview ? null : context
export const steam = clientAccount?.platform === 'steam'
export const platformName = steam ? 'Steam' : 'Telegram'
export const miniSlot = localPreview
  ? 'preview-local'
  : clientAccount
    ? clientAccount.platform + '-' + clientAccount.id + '-' + clientAccount.tag
    : ''
// The packaged app's custom scheme is local to this device. Anything
// deliberately copied to another player must be an ordinary web link.
export const shareSource = url =>
  steam || localPreview ? 'https://veyra-lang.github.io/veyra/games/rover-rally/' : url
export const appURL = 'https://t.me/rovers_game?startapp'
export function invitation(kind, code, challenge = '') {
  if (clientAccount?.platform !== 'telegram') return ''
  if (kind === 'room' && !/^[A-Z2-9]{5}$/.test(code)) return ''
  if (kind === 'map' && !/^[1-9]\d{3,12}$/.test(code)) return ''
  return (
    appURL +
    '=' +
    kind +
    '_' +
    code +
    (kind === 'map' && /^[A-Z2-9]{5}$/.test(challenge) ? '_' + challenge : '')
  )
}

// Only the server's signed start_param reaches this decoder. A route can
// open a confirmation screen, never join a room or change a profile.
export function destination(start) {
  if (typeof start !== 'string') return null
  const room = /^room_([a-z2-9]{5})$/i.exec(start)
  if (room) return { room: room[1].toUpperCase() }
  const map = /^map_([1-9]\d{3,12})(?:_([a-z2-9]{5}))?$/i.exec(start)
  if (!map || Number(map[1]) > 2 ** 40) return null
  return { map: map[1], ...(map[2] && { challenge: map[2].toUpperCase() }) }
}
