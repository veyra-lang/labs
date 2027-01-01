// MediaRecorder has no timestamped input queue. Preparing a tiny sound
// buffer only after drawing its corresponding image makes the audio run
// late after even a single slow frame. Render ahead and schedule continuous
// chunks on one Web Audio clock, independently of video redraws.
import { SAMPLE_RATE as rate } from './sound.mjs'

const CHUNK = 2
const pause = () => new Promise(resolve => setTimeout(resolve, 0))

// Keep the long tail in transferable blobs until playback. Three chunks
// of stereo Float32 are under 2.3 MiB, even for several minutes of replay.
export async function soundtrack(context, target, settings, draw, mix, check, progress) {
  const { frames, fps } = settings
  const count = rate / fps
  const chunks = []
  let audio,
    offset = 0,
    span = 0
  let yielded = performance.now()
  for (let i = 0; i < frames; i++) {
    check()
    if (!offset) {
      span = Math.min(frames - i, fps * CHUNK) * count
      audio = new Int16Array(2 * span)
    }
    const sound = mix(draw(i, true), count, i + 1 === frames)
    for (let k = 0; k < count; k++) {
      audio[offset + k] = Math.round(sound[k] * 32767)
      audio[span + offset + k] = Math.round(sound[count + k] * 32767)
    }
    offset += count
    if (offset === span) {
      chunks.push(new Blob([audio]))
      offset = 0
      audio = null
    }
    if (performance.now() - yielded > 35) {
      progress(i + 1, frames)
      await pause()
      yielded = performance.now()
    }
  }
  check()
  async function source(i) {
    const raw = new Int16Array(await chunks[i].arrayBuffer())
    chunks[i] = null
    const length = raw.length / 2
    const buffer = context.createBuffer(2, length, rate)
    for (let channel = 0; channel < 2; channel++) {
      const data = buffer.getChannelData(channel)
      for (let k = 0; k < length; k++) data[k] = raw[k + channel * length] / 32767
    }
    const node = context.createBufferSource()
    node.buffer = buffer
    node.connect(target)
    node.onended = () => node.disconnect()
    return node
  }
  let made = 0
  const head = []
  while (made < Math.min(3, chunks.length)) head.push(await source(made++))
  let origin
  return {
    start() {
      // Two render quanta give the audio thread time to accept the first buffer.
      origin = context.currentTime + 256 / rate
      head.forEach((node, i) => node.start(origin + i * CHUNK))
      head.length = 0
    },
    elapsed: () => Math.max(0, context.currentTime - origin),
    async ahead() {
      const t = origin + made * CHUNK
      if (made === chunks.length || t > context.currentTime + CHUNK * 2) return
      const node = await source(made++)
      check()
      if (context.currentTime >= t)
        throw Error('Try a shorter clip or close other tabs to keep audio in sync.')
      node.start(t)
    },
  }
}
