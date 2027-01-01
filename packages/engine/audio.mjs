import { events, ordered } from './stage-layout.mjs'
import { stepRate } from './motion.mjs'
import { audioLink } from './audio/link.mjs'
import { readSounds, level } from './audio/settings.mjs'
import { gains, sample, sampleAt, sampleRate } from './audio/pcm.mjs'
import { webAudio } from './audio/output.mjs'
export { webAudio, renderPCM } from './audio/output.mjs'
export { effects, stageSounds } from './audio/settings.mjs'
export { sampleRate, sampleAt, sample, voiceLimit } from './audio/pcm.mjs'

function plan(project, sounds) {
  const stage = project.format === 'veyra.scene.1'
  if (!stage && project.format !== 'veyra.game.1')
    throw TypeError('Expected a scene or game project.')
  const names = stage ? events : project.events.map(e => e.id)
  const settings = readSounds(sounds ?? { cues: {} }, names, stage ? 6 : project.width / 2)
  const map = names.map(event => {
    const v = Object.hasOwn(settings.cues, event) ? settings.cues[event] : null
    if (!v) return null
    return { event, effect: typeof v === 'string' ? v : v.effect, volume: v.volume ?? 1 }
  })
  const player = stage ? ordered(project).findIndex(n => n.kind === 'player') : -1
  return { stage, map, settings, player, hz: stage ? stepRate : project.hz }
}

// A standalone player calls step only after a successful simulation call.
// The built-in Stage and Game wrappers do this automatically via connectAudio.
export function createAudio(project, { sounds = project.sounds, output = webAudio() } = {}) {
  const { stage, map, settings, player, hz } = plan(project, sounds)
  const width = project.width,
    height = project.height
  const prefix = stage ? 'messages.' : 'playMessage.'
  const timeKey = stage ? 'tick' : 'playTick'
  const countKey = stage ? 'messageCount' : 'playCount'
  let active = false,
    closed = false,
    failure = null,
    epoch = 0,
    volume = settings.volume
  let previous,
    last = -1,
    cursor = 0
  function fail(error) {
    if (failure) return
    failure = error instanceof Error ? error : new Error('Audio output failed.')
    active = false
    epoch++
    call('clear')
  }
  // An output is presentation only. A throwing or rejected callback must
  // never turn a successful simulation step into a failed recording.
  function call(method, ...args) {
    try {
      const answer = output[method]?.(...args)
      if (answer?.then)
        return Promise.resolve(answer).catch(error => {
          fail(error)
          return false
        })
      return answer
    } catch (error) {
      fail(error)
      return false
    }
  }
  const audio = {
    get error() {
      return failure
    },
    get enabled() {
      return active
    },
    get volume() {
      return volume
    },
    set volume(v) {
      volume = level(v)
      if (!v && !closed) call('clear')
    },
    async resume() {
      if (closed || failure) return false
      const request = ++epoch
      const answer = call('resume')
      const ready = answer?.then ? await answer : answer
      if (epoch === request) active = ready !== false
      return active
    },
    pause() {
      if (closed) return
      ++epoch
      active = false
      call('clear')
    },
    sync(vm) {
      if (closed) return
      previous = vm
      last = vm.exports[timeKey].value
      cursor = vm.exports[countKey].value
      call('clear')
    },
    step(vm) {
      if (closed) return
      const a = vm.arrays,
        e = vm.exports,
        tick = e[timeKey].value,
        count = e[countKey].value
      if (vm === previous && tick === last) return
      if ((previous && previous !== vm) || (last >= 0 && tick !== last + 1) || count < cursor) {
        audio.sync(vm)
        return
      }
      previous = vm
      last = tick
      const first = cursor
      cursor = count
      if (!active || !volume || first === count) return
      const codes = a[prefix + 'kind'],
        at = a[prefix + (stage ? 'at' : 'tick')]
      const capacity = codes.length
      for (let serial = Math.max(first, count - capacity); active && serial < count; serial++) {
        const i = serial % capacity
        if (at[i] !== tick) continue
        const binding = map[codes[i]]
        if (!binding || !binding.volume) continue
        let dx = 0,
          dy = 0,
          dz = 0
        if (stage) {
          const n = a['messages.node'][i]
          if (n !== player && n >= 0 && n < e.nodeCount.value) {
            dx = a['item.x'][n] - e.playerX.value
            dy = a['item.y'][n] - e.playerY.value
            dz = a['item.z'][n] - e.playerZ.value
          }
        } else {
          dx = a['playMessage.x'][i] - width / 2
          dy = a['playMessage.y'][i] - height / 2
        }
        const [left, right] = gains(settings, volume * binding.volume, dx, dy, dz)
        if (left || right)
          call(
            'play',
            Object.freeze({
              tick,
              serial,
              event: binding.event,
              effect: binding.effect,
              frame: sampleAt(tick, hz),
              left,
              right,
            }),
          )
      }
    },
    dispose() {
      if (closed) return
      active = false
      closed = true
      epoch++
      previous = null
      call('dispose')
    },
  }
  return audio
}

export function connectAudio(game, options) {
  const audio = createAudio(game.level ?? game.project, options)
  const dispose = audio.dispose
  const off = game.loop[audioLink]((method, vm) => audio[method](vm))
  audio.sync(game.vm)
  audio.dispose = () => {
    off()
    dispose()
  }
  return audio
}

// Desktop exports carry only the samples referenced by the project.
// The interleaved stereo mixer reads signed little-endian mono sources.
export function audioBank(project, base64) {
  if (!project.sounds) return undefined
  const { map, settings, player } = plan(project, project.sounds)
  const samples = new Map()
  const bindings = map.map(v => {
    if (!v) return null
    if (!samples.has(v.effect)) {
      const pcm = sample(v.effect)
      const bytes = new Uint8Array(pcm.length * 2),
        view = new DataView(bytes.buffer)
      for (let k = 0; k < pcm.length; k++) view.setInt16(2 * k, pcm[k], true)
      samples.set(v.effect, { index: samples.size, data: base64(bytes) })
    }
    return { clip: samples.get(v.effect).index, volume: v.volume }
  })
  if (!samples.size) return undefined
  const { volume, stereo, distance } = settings
  return {
    rate: sampleRate,
    player,
    volume,
    stereo,
    distance,
    bindings,
    clips: [...samples.values()].map(s => s.data),
  }
}
