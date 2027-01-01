import { releasePath } from '../version.mjs'
import { Exhaust } from './exhaust.mjs'

// A single 96 KiB PCM table shared by the player, sound lab and export.
// No decoding or network activity on the audio thread.
let stored
export function recordings() {
  if (stored) return stored
  const name = 'pack/exhaust.wav'
  const ctl = new AbortController()
  const timeout = setTimeout(() => ctl.abort(), 4000)
  const task = Promise.resolve()
    .then(() => fetch(globalThis.RoverFiles?.[name] ?? releasePath(name), { signal: ctl.signal }))
    .then(r => (r.ok ? r.arrayBuffer() : null))
    .then(buf => buf && Exhaust.read(buf))
    .catch(() => null)
    .finally(() => clearTimeout(timeout))
  stored = task
  return task
}
