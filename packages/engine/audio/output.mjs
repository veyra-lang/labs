import { sample, sampleRate, voiceLimit } from './pcm.mjs'

// A context belongs to this output unless the caller supplied one. The
// audio graph exists only after resume, typically from a pointer gesture.
export function webAudio(context) {
  let ctx = context,
    bus,
    origin
  const voices = new Set()
  // An offline graph can contain many future events. Only overlapping
  // voices participate in stealing. Keep that search bounded as well.
  const active = new Set()
  const buffers = new Map()
  function release(voice) {
    if (!voices.delete(voice)) return
    active.delete(voice)
    voice.source.onended = null
    voice.source.disconnect()
    voice.left.disconnect()
    voice.right.disconnect()
  }
  function stop(voice) {
    try {
      voice.source.stop()
    } finally {
      release(voice)
    }
  }
  function clear() {
    origin = undefined
    for (const voice of voices) stop(voice)
  }
  return {
    resume() {
      if (!ctx) {
        const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext
        if (!Audio) return false
        ctx = new Audio({ latencyHint: 'interactive' })
      }
      if (!bus) {
        bus = ctx.createChannelMerger(2)
        bus.connect(ctx.destination)
      }
      if (ctx.state === 'suspended' && !ctx.startRendering) return ctx.resume()
      return true
    },
    play(cue) {
      if (!bus || (ctx.state !== 'running' && !ctx.startRendering)) return
      let buffer = buffers.get(cue.effect)
      if (!buffer) {
        const pcm = sample(cue.effect)
        buffer = ctx.createBuffer(1, pcm.length, sampleRate)
        const channel = buffer.getChannelData(0)
        for (let i = 0; i < pcm.length; i++) channel[i] = pcm[i] / 32768
        buffers.set(cue.effect, buffer)
      }
      // Preserve the spacing between ticks batched in one display frame.
      // Discard clock drift after a pause instead of creating a backlog.
      const offset = cue.frame / sampleRate,
        now = ctx.currentTime
      if (ctx.startRendering) origin = 0
      else if (origin === undefined || origin + offset < now || origin + offset > now + 0.125)
        origin = now + 0.01 - offset
      const start = Math.max(now, origin + offset)
      for (const voice of active) if (voice.end <= start) active.delete(voice)
      if (active.size >= voiceLimit) {
        const oldest = active.values().next().value
        oldest.source.stop(start)
        active.delete(oldest)
      }
      const source = ctx.createBufferSource(),
        left = ctx.createGain(),
        right = ctx.createGain()
      source.buffer = buffer
      left.gain.value = cue.left / 32768
      right.gain.value = cue.right / 32768
      source.connect(left)
      source.connect(right)
      left.connect(bus, 0, 0)
      right.connect(bus, 0, 1)
      const voice = { source, left, right, end: start + buffer.duration }
      voices.add(voice)
      active.add(voice)
      source.onended = () => release(voice)
      source.start(start)
    },
    clear,
    dispose() {
      clear()
      buffers.clear()
      bus?.disconnect()
      bus = null
      if (ctx && !context) return ctx.close()
    },
  }
}

// Render an ordered stream into signed 16-bit interleaved stereo. Match
// the desktop mixer's voice stealing, integer gains and final saturation.
export function renderPCM(cues, frames) {
  if (!Number.isSafeInteger(frames) || frames < 0 || frames > sampleRate * 301)
    throw RangeError('Use at most five minutes of sample frames plus one second of decay.')
  const output = new Int16Array(frames * 2)
  const samples = new Map()
  const voices = []
  let cursor = 0
  function render(end) {
    while (cursor < end && voices.length) {
      let left = 0,
        right = 0
      for (let j = voices.length - 1; j >= 0; j--) {
        const v = voices[j],
          k = cursor - v.frame
        const n = v.clip[k]
        left += Math.trunc((n * v.left) / 32768)
        right += Math.trunc((n * v.right) / 32768)
        if (k + 1 === v.clip.length) voices.splice(j, 1)
      }
      output[2 * cursor] = Math.min(32767, Math.max(-32768, left))
      output[2 * cursor + 1] = Math.min(32767, Math.max(-32768, right))
      cursor++
    }
    cursor = end
  }
  for (const cue of cues) {
    const { frame, effect, left, right } = cue
    if (
      !Number.isSafeInteger(frame) ||
      frame < cursor ||
      ![left, right].every(n => Number.isSafeInteger(n) && n >= 0 && n <= 32768)
    )
      throw RangeError(
        'Use ordered sound cues with nonnegative frames and 15-bit fractional gains.',
      )
    if (frame >= frames) break
    render(frame)
    if (!samples.has(effect)) samples.set(effect, sample(effect))
    if (voices.length >= voiceLimit) voices.shift()
    voices.push({ frame, left, right, clip: samples.get(effect) })
  }
  render(frames)
  return output
}
