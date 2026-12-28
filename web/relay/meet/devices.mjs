import { virtualCamera } from './postcard.mjs'

const bits = [1, 2, 4]
const liveTrack = source => source?.stream.getTracks()[0] ?? null

// A successful permission prompt still needs a room grant. Losing the room
// or a grant stops capture. No device is opened by a reconnect or a mute lift.
export function createDevices({ send, update, notice }) {
  let slots = [null, null, null],
    self = null,
    pending = -1,
    busy = false,
    epoch = 0,
    timer
  function stop(lane) {
    const source = slots[lane]
    slots[lane] = null
    if (source) source.stop()
  }
  function release() {
    epoch++
    clearTimeout(timer)
    busy = false
    pending = -1
    self = null
    for (let i = 0; i < 3; i++) stop(i)
  }
  function announce() {
    const mask = slots.reduce((value, item, i) => (item ? value | bits[i] : value), 0)
    pending = mask
    clearTimeout(timer)
    if (!send({ type: 'media', value: mask })) {
      release()
      update()
      return
    }
    timer = setTimeout(() => {
      if (pending < 0) return
      release()
      send({ type: 'media', value: 0 })
      notice('unreachable')
      update()
    }, 8000)
    update()
  }
  function sync(state, denied = false) {
    const person = state && !state.paused ? state.people.find(p => p.id === state.you) : null
    if (!person?.online) {
      release()
      return
    }
    self = person
    if (denied || pending === person.media) {
      clearTimeout(timer)
      pending = -1
    }
    if (person.muted) stop(0)
    if (pending < 0) for (let i = 0; i < 3; i++) if (!(person.media & bits[i])) stop(i)
  }
  async function toggle(lane, virtual = false, scene = 0) {
    if (!self || busy || pending >= 0) return
    if (lane === 0 && self.muted) {
      notice('muted')
      return
    }
    if (slots[lane] && (!virtual || slots[lane].virtual)) {
      stop(lane)
      announce()
      return
    }
    const request = ++epoch
    busy = true
    update()
    try {
      let source
      if (virtual) source = virtualCamera(scene)
      else {
        const devices = navigator.mediaDevices
        if (!devices || !(lane === 2 ? devices.getDisplayMedia : devices.getUserMedia))
          throw Error('unsupported')
        const stream =
          lane === 2
            ? await devices.getDisplayMedia({ video: true, audio: false })
            : await devices.getUserMedia(
                lane === 0
                  ? { audio: true, video: false }
                  : {
                      audio: false,
                      video: {
                        width: { ideal: 960 },
                        height: { ideal: 600 },
                        frameRate: { ideal: 24 },
                      },
                    },
              )
        source = {
          stream,
          stop() {
            for (const track of stream.getTracks()) track.stop()
          },
        }
      }
      if (request !== epoch || !self || (lane === 0 && self.muted)) {
        source.stop()
        return
      }
      const track = liveTrack(source)
      if (!track || track.readyState === 'ended') {
        source.stop()
        throw Error('capture')
      }
      source.virtual = virtual
      track.addEventListener(
        'ended',
        () => {
          if (slots[lane] !== source) return
          stop(lane)
          if (self) announce()
        },
        { once: true },
      )
      stop(lane)
      slots[lane] = source
      announce()
    } catch (error) {
      if (request === epoch)
        notice(
          error.message === 'unsupported'
            ? 'unsupported'
            : virtual
              ? 'virtual'
              : lane === 2
                ? 'screen'
                : 'device',
        )
    } finally {
      if (request === epoch) {
        busy = false
        update()
      }
    }
  }
  return {
    sync,
    toggle,
    release,
    stream: lane => slots[lane]?.stream ?? null,
    tracks: () => slots.map(liveTrack),
    get busy() {
      return busy || pending >= 0
    },
    get virtual() {
      return !!slots[1]?.virtual
    },
  }
}
