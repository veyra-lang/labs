// One stereo room for all audible sources. It is a parallel effect: all
// muting, source positions and dry levels continue to work without it.
import { releasePath } from '../version.mjs'

const modules = new WeakMap()
async function load(context) {
  if (!context.audioWorklet || !globalThis.AudioWorkletNode) return false
  if (!modules.has(context)) {
    const path = 'pack/room.js'
    const url = globalThis.RoverFiles?.[path] ?? releasePath(path)
    modules.set(
      context,
      context.audioWorklet.addModule(url).then(
        () => true,
        () => false,
      ),
    )
  }
  return modules.get(context)
}

// On browsers without worklets keep the two nearest walls and damping.
// There is no need to emulate a late field on the main animation thread.
function pair(context, source, output) {
  if (!context.createDelay || !context.createStereoPanner) return null
  const filter = context.createBiquadFilter()
  filter.type = 'lowpass'
  filter.Q.value = -1
  source.connect(filter)
  const taps = [-1, 1].map(side => {
    const delay = context.createDelay(0.11)
    const gain = context.createGain()
    const pan = context.createStereoPanner()
    const feed = context.createGain()
    gain.gain.value = feed.gain.value = 0
    filter.connect(delay).connect(gain).connect(pan).connect(output)
    delay.connect(feed).connect(delay)
    return { delay, gain, pan, feed, side }
  })
  return {
    update(frame) {
      const t = context.currentTime
      filter.frequency.setTargetAtTime(frame.cut, t, 0.08)
      for (const { delay, gain, pan, feed, side } of taps) {
        const left = side < 0
        delay.delayTime.setTargetAtTime(left ? frame.left : frame.right, t, 0.11)
        pan.pan.setTargetAtTime(side * 0.72 * frame.side, t, 0.037)
        gain.gain.setTargetAtTime(
          ((left ? frame.l : frame.r) + frame.t * 0.32) * frame.amount,
          t,
          0.028,
        )
        feed.gain.setTargetAtTime(Math.min(0.43, 0.36 * frame.decay), t, 0.052)
      }
    },
    dispose() {
      source.disconnect(filter)
      filter.disconnect()
      for (const { delay, gain, pan, feed } of taps)
        for (const node of [delay, gain, pan, feed]) node.disconnect()
    },
  }
}

export function roomReturn(context, to, light = false) {
  const input = context.createGain()
  const output = context.createGain()
  output.gain.value = 0
  output.connect(to)
  let alive = true,
    processor = null,
    simple = null,
    frame = null
  let stamp = -1,
    open = false
  function gate(on) {
    if (on === open) return
    open = on
    output.gain.setTargetAtTime(on ? 1 : 0, context.currentTime, 0.014)
  }
  function post() {
    if (!frame || !alive) return
    if (processor) processor.port.postMessage(frame)
    else simple?.update(frame)
    stamp = context.currentTime
  }
  function fallback() {
    if (!alive) return
    if (processor) {
      input.disconnect(processor)
      processor.disconnect()
      processor.port.close()
      processor = null
    }
    simple ??= pair(context, input, output)
    post()
  }
  const ready = load(context)
    .then(ok => {
      if (!alive) return
      if (!ok) return fallback()
      processor = new AudioWorkletNode(context, 'rover-room', {
        channelCount: 2,
        channelCountMode: 'explicit',
        numberOfOutputs: 1,
        outputChannelCount: [2],
        processorOptions: { light },
      })
      processor.onprocessorerror = fallback
      input.connect(processor).connect(output)
      post()
    })
    .catch(fallback)
  return {
    input,
    ready,
    get kind() {
      return processor ? 'field' : simple ? 'pair' : 'dry'
    },
    update(next, enabled = true) {
      const changed = frame !== next || !open
      frame = next
      gate(enabled && !!next?.amount)
      if (open && (changed || context.currentTime - stamp >= (light ? 0.042 : 0.022))) post()
    },
    mute() {
      gate(false)
    },
    reset() {
      gate(false)
      stamp = -1
      frame = null
      processor?.port.postMessage({ reset: true })
    },
    dispose() {
      if (!alive) return
      alive = false
      if (processor) {
        processor.onprocessorerror = null
        processor.port.postMessage({ close: true })
        processor.disconnect()
        processor.port.close()
      }
      simple?.dispose()
      input.disconnect()
      output.disconnect()
    },
  }
}
