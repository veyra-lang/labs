// Make every published solution use the same commands as the editor.
export const courses = {
  orchard: [
    [2, 89],
    [18, 100],
    [2, 177],
  ],
  crossing: [
    [2, 54],
    [4, 112],
    [8, 103],
    [2, 227],
    [4, 16],
    [20, 90],
    [6, 2],
  ],
  midnight: [
    [2, 85],
    [18, 90],
    [2, 15],
    [18, 90],
    [2, 3],
    [18, 53],
  ],
  empty: [[2, 150]],
}

// Links created by earlier Studio releases can include an extra two-letter
// segment between the project and its run or tick. Leave draft IDs intact.
export function studioRoute(fragment) {
  const parts = fragment.replace(/^#/, '').split('/')
  if (parts[0] !== 'draft' && /^[a-z]{2}$/.test(parts[1])) parts.splice(1, 1)
  return parts
}

const storage = 'veyra-studio-take:'
export function sendTake(id, words) {
  if (!/^[a-z0-9]+$/.test(id) || words.length > 36000)
    throw RangeError('Keep a run under 36,000 ticks.')
  const token = Array.from(crypto.getRandomValues(new Uint8Array(12)), b =>
    b.toString(16).padStart(2, '0'),
  ).join('')
  // Scope the hand-off to this tab. The editor always loads a built-in
  // template and accepts integer commands only.
  const key = storage + 'v1'
  sessionStorage.setItem(key, JSON.stringify({ id, token, commands: Array.from(words) }))
  return token
}
export function receiveTake(id, hash, buttons = false) {
  if (hash.length !== 3 || hash[0] !== id || hash[1] !== 'run' || !/^[a-f0-9]{24}$/.test(hash[2]))
    return
  const key = storage + 'v1'
  const raw = sessionStorage.getItem(key)
  if (!raw || raw.length > 500000) return
  const record = JSON.parse(raw)
  if (record?.id !== id || record.token !== hash[2] || !Array.isArray(record.commands)) return
  const data = record.commands
  const low = buttons ? 0 : -2147483648,
    high = buttons ? 31 : 2147483647
  if (
    !data.length ||
    data.length > 36000 ||
    !data.every(n => Number.isInteger(n) && n >= low && n <= high)
  )
    return
  sessionStorage.removeItem(key)
  history.replaceState(null, '', '#' + id)
  return buttons ? Uint8Array.from(data) : Int32Array.from(data)
}

export async function fillTimeline(game, commands) {
  let index = 0
  while (index < commands.length) {
    const from = performance.now()
    do {
      if (!game.step(commands[index])) throw Error('Replay ended before tick ' + (index + 1) + '.')
      index++
    } while (index < commands.length && performance.now() - from < 10)
    if (index < commands.length) await new Promise(resolve => requestAnimationFrame(resolve))
  }
}
