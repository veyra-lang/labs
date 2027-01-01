import { releasePath } from '../version.mjs'
// Startup belongs to the foreground vehicle, never thumbnails or parked neighbours.
// The same crank, pipes and timing of combustion as on the road. Send one short
// control curve to the audio thread, then leave its last cylinder cycle running.
import { crank, aim } from './crank.mjs'
import { AT } from './layout.mjs'
import { engineOf } from './engines.mjs'

// Time turning on the starter, opening the throttle, pedal travel, lift.
// A bigger flywheel needs a longer turn. The small four catches quickly.
const turns = {
  petrol: [0.38, 0.24, 0.54, 0.24],
  diesel: [0.78, 0.45, 0.58, 0.37],
  v6: [0.46, 0.28, 0.59, 0.24],
  v8: [0.55, 0.32, 0.62, 0.29],
  v10: [0.39, 0.23, 0.64, 0.2],
  v12: [0.56, 0.36, 0.57, 0.32],
}
const smooth = x => (x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x))
const HZ = 120
export function ignition(build, tone, warm = false) {
  const motor = crank(build)
  const e = motor.engine
  if (e.electric) return null
  const [start, rise, open, fall] = turns[e.id]
  const car = { speed: 0, drive: 0, brake: 0 }
  const where = {
    gain: 0,
    far: 1.72,
    ground: 0.0006,
    body: (tone?.body ?? 0) / 100,
    edge: (tone?.edge ?? 0) / 100,
    crackle: (tone?.crackle ?? 0) / 100,
  }
  const voice = motor.at
  const settle = start + rise + fall + 0.1
  const size = warm ? 1 : Math.ceil((settle + 7 * e.down) * HZ) + 1
  const curve = new Float32Array(size * AT.AIM)
  if (!warm) motor.start(0, start)
  for (let i = 0; i < size; i++) {
    const t = i / HZ
    const firing = t - start
    // The engine catches into one blip. No second press after the automatic flare.
    const pedal = warm
      ? 0
      : open * smooth(firing / rise) * (1 - smooth((firing - rise - 0.1) / fall))
    motor.step(1 / HZ, car, null, pedal)
    // The starter's small gear is quieter than ignition. Leave air in the
    // mix for menu clicks and stay in the background once the oil settles.
    where.gain = warm
      ? 0.36
      : 0.78 - 0.14 * smooth(firing / 0.09) - 0.28 * smooth((t - settle) / 1.35)
    if (i === size - 1) {
      voice.rpm = e.idle
      voice.revs = e.idle / e.top
      voice.throttle = 0.06
      voice.overrun = voice.surge = voice.cut = voice.load = 0
    }
    aim(curve, i, AT, voice, where)
  }
  return { voice, where, curve, hz: HZ }
}

// Only decode the foreground installation. The game never loads all of the
// starters to populate a grid, a portrait, a ranking or a parked row.
export const keyTrack = name => 'pack/ignition-' + name + '.mp3'
const LOOP_START = 3.2,
  LOOP_END = 7.36
export function displayEngine(host, pack, rack, desk, tone, prepare) {
  const doc = host.ui?.ownerDocument
  let target = null,
    slot = -1,
    defer,
    seen = '',
    context,
    started = 0,
    tracker = null,
    tab = '',
    cached = null,
    loading = null
  const off = () => {
    clearTimeout(defer)
    defer = undefined
    loading?.abort()
    loading = null
    if (slot >= 0) rack.drop(slot, tracker.bus)
    if (tracker?.source) {
      const { source, output, filter } = tracker
      const t = source.context.currentTime
      output.gain.cancelScheduledValues(t)
      output.gain.setTargetAtTime(0, t, 0.021)
      source.onended = () => {
        source.disconnect()
        filter.disconnect()
        output.disconnect()
      }
      source.stop(t + 0.12)
    }
    slot = -1
    tracker = null
  }
  const allowed = () =>
    target &&
    context?.state === 'running' &&
    !doc?.hidden &&
    !host.settings().muted &&
    (host.settings().motors ?? 1) > 0
  async function load(id, ctx, signal) {
    if (cached?.id === id) return cached.data
    const name = keyTrack(id)
    try {
      const response = await fetch(globalThis.RoverFiles?.[name] ?? releasePath(name), { signal })
      if (!response.ok) return null
      const data = await ctx.decodeAudioData(await response.arrayBuffer())
      if (
        signal.aborted ||
        data.duration < LOOP_END ||
        data.duration > 8.2 ||
        data.numberOfChannels !== 1
      )
        return null
      cached = { id, data }
      return data
    } catch {
      return null
    }
  }
  async function fire() {
    defer = undefined
    if (!allowed() || tracker || loading) return
    const { id, build } = target
    const ctx = context
    const ctl = (loading = new AbortController())
    const { engine, stage = 0 } = build
    let timer
    const data = await Promise.race([
      load(engine, ctx, ctl.signal),
      new Promise(resolve => {
        timer = setTimeout(resolve, 1150, null)
      }),
    ])
    clearTimeout(timer)
    if (loading !== ctl) return
    loading = null
    if (!allowed() || target.id !== id || ctx !== context || (!data && !rack.ready)) return
    const warm = seen === id
    const shape = tone(build)
    const kick = ignition(build, shape, warm)
    if (!kick) return
    const bus = desk()?.trialBus
    if (!bus) return
    prepare()
    const owner = { id, bus, kick, warm, at: ctx.currentTime }
    if (data) {
      // A live, quiet bank of cylinders underneath the recorded exhaust
      // carries the fitted block and the player's own sound adjustments.
      for (let i = AT.A_GAIN; i < kick.curve.length; i += AT.AIM) kick.curve[i] *= 0.21
      kick.where.gain *= 0.21
      const source = ctx.createBufferSource()
      const filter = ctx.createBiquadFilter()
      const output = ctx.createGain()
      source.buffer = data
      source.loop = true
      source.loopStart = LOOP_START
      source.loopEnd = LOOP_END
      const rate = 1 + (stage - 1) * 0.014
      source.playbackRate.value = rate
      filter.type = 'lowshelf'
      filter.frequency.value = 165
      filter.gain.value = 1.15 + (shape?.body ?? 0) * 0.021
      output.gain.value = 0
      source.connect(filter).connect(output).connect(bus)
      const t = ctx.currentTime
      output.gain.setTargetAtTime(0.66, t, warm ? 0.046 : 0.009)
      source.start(t, warm ? LOOP_START : 0)
      Object.assign(owner, { source, filter, output, at: t })
    }
    if (rack.ready)
      slot = rack.take(owner, build, bus, kick.voice, kick.where, true, warm ? null : kick)
    if (slot < 0 && !owner.source) return
    if (!warm) started++
    tracker = owner
    seen = id
  }
  function refresh() {
    if (!allowed()) return off()
    if (tracker) prepare()
    else if (!loading && defer === undefined) defer = setTimeout(fire, tab === 'rover' ? 170 : 62)
  }
  function show(id, build) {
    const cfg = engineOf(build)
    const key = cfg.electric ? '' : id + '/' + cfg.id + '/' + cfg.stage
    if (!key || target?.id !== key) off()
    target = key ? { id: key, build } : null
    if (!key) seen = ''
    refresh()
  }
  function page(name) {
    tab = name
    if (tab === 'home' || tab === 'garage') show(pack.garage?.current, pack.garage?.own?.build)
    else if (tab !== 'rover') {
      off()
      target = null
      if (tab === 'race' || tab === 'replay' || tab === 'loading') {
        seen = ''
        cached = null
      }
    }
  }
  function wake(next) {
    if (context !== next) {
      off()
      context?.removeEventListener?.('statechange', refresh)
      context = next
      context?.addEventListener?.('statechange', refresh)
    }
    refresh()
  }
  doc?.addEventListener?.('visibilitychange', refresh)
  doc?.defaultView?.addEventListener?.('pagehide', off)
  doc?.defaultView?.addEventListener?.('pageshow', refresh)
  return {
    wake,
    page,
    refresh,
    select(id, build) {
      if (tab === 'rover') show(id, build)
    },
    stop() {
      page('race')
    },
    status() {
      if (!tracker) return { started, engine: null, rpm: 0 }
      const { curve, hz, voice } = tracker.kick
      const index = Math.min(
        curve.length / AT.AIM - 1,
        Math.max(0, Math.floor((context.currentTime - tracker.at) * hz)),
      )
      return {
        started,
        engine: voice.engine,
        rpm: Math.round(curve[index * AT.AIM + AT.A_REV] * 60),
        recorded: !!tracker.source,
        warm: tracker.warm,
        starter: curve[index * AT.AIM + AT.A_CRANK] > 0,
      }
    },
  }
}
