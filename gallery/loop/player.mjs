// The only entry point that opens Web Audio is the explicit Play handler.
// Editing a running buffer keeps its musical phase. A short gain ramp masks
// the boundary between the old and new copies.
export function audition({ loop, change, error }) {
  let context,
    voice,
    pending = false,
    generation = 0
  const voices = new Set()
  const rate = 24000

  function phase(time = context?.currentTime ?? 0) {
    if (!voice) return 0
    const elapsed = Math.max(0, time - voice.start) / voice.node.buffer.duration
    return loop ? elapsed % 1 : Math.min(1, elapsed)
  }

  function stop() {
    ++generation
    pending = false
    voice = null
    for (const entry of voices) {
      entry.node.onended = null
      entry.node.stop()
      entry.node.disconnect()
      entry.level.disconnect()
    }
    voices.clear()
    change(false)
  }

  function launch(samples) {
    const sample = context.createBuffer(1, samples.length, rate)
    sample.copyToChannel(samples, 0)
    const node = context.createBufferSource(),
      level = context.createGain()
    const time = context.currentTime,
      offset = phase(time) * sample.duration
    if (voice) {
      voice.level.gain.cancelScheduledValues(time)
      voice.level.gain.setValueAtTime(voice.level.gain.value, time)
      voice.level.gain.linearRampToValueAtTime(0, time + 0.008)
      voice.node.stop(time + 0.009)
    }
    level.gain.setValueAtTime(0, time)
    level.gain.linearRampToValueAtTime(0.8, time + 0.008)
    node.buffer = sample
    node.loop = loop
    node.connect(level).connect(context.destination)
    const entry = { node, level, start: time - offset }
    voice = entry
    voices.add(entry)
    node.onended = () => {
      voices.delete(entry)
      node.disconnect()
      level.disconnect()
      if (entry === voice) {
        voice = null
        change(false)
      }
    }
    node.start(time, offset)
    change(true)
  }

  function fail(err) {
    stop()
    error(err)
  }

  return {
    phase,
    get playing() {
      return !!voice
    },
    async toggle(samples) {
      if (voice || pending) {
        stop()
        return
      }
      pending = true
      const token = ++generation
      try {
        context ??= new AudioContext()
        if (context.state !== 'running') await context.resume()
        if (generation !== token) return
        pending = false
        launch(samples())
      } catch (err) {
        if (generation === token) fail(err)
      }
    },
    replace(samples) {
      if (!voice) return
      try {
        launch(samples)
      } catch (err) {
        fail(err)
      }
    },
    stop,
  }
}
