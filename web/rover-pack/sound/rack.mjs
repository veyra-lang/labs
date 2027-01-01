// The rack holds one audio node that plays the motors of all rovers. It gives
// each rover near the ear a slot, sends the numbers of all slots in one message
// per frame, and takes the slot back when the rover is far away.
import { spec } from './engines.mjs'
import { recordings } from './recordings.mjs'
import { aim } from './crank.mjs'
import { AT } from './layout.mjs'
import { releasePath } from '../version.mjs'

const GARAGE = AT.V - 1
const FULL = 3 // so many rovers get every pipe and valve, the others a simpler one

export function rack({ full = () => FULL } = {}) {
  let context = null
  let node = null
  const aims = new Float32Array(AT.V * AT.AIM)
  const slots = Array.from({ length: AT.V }, () => null)
  const free = new Float64Array(AT.V) // when a slot has gone quiet
  const far = new Float32Array(AT.V)
  const heads = Array.from({ length: AT.V }, () => ({ crank: null, where: null }))
  let sent = 0

  const post = message => node?.port.postMessage(message)
  let primed
  function soundOf(build, allowed) {
    if (!allowed || !build?.engine || build.engine === 'electric') return null
    if (primed !== node) {
      const current = (primed = node)
      void recordings().then(pcm => {
        if (pcm && node === current) post({ pcm })
      })
    }
    return build.engine
  }

  /** Loads the program once per audio context. Until then rovers keep their old motor. */
  async function wake(next) {
    if (context === next) return
    context = next
    node = null
    slots.fill(null)
    free.fill(0)
    if (!next.audioWorklet) return
    try {
      const files = globalThis.RoverFiles
      const [bytes] = await Promise.all([
        fetch(files?.['pack/motors.wasm'] ?? releasePath('pack/motors.wasm')).then(r => {
          if (!r.ok) throw Error('motors.wasm: ' + r.status)
          return r.arrayBuffer()
        }),
        next.audioWorklet.addModule(files?.['pack/motors.js'] ?? releasePath('pack/motors.js')),
      ])
      if (context !== next) return
      node = new AudioWorkletNode(next, 'rover-motors', {
        numberOfInputs: 0,
        numberOfOutputs: AT.V * 2,
        outputChannelCount: Array(AT.V * 2).fill(1),
        processorOptions: { bytes },
      })
      node.onprocessorerror = () => {
        node = null
        slots.fill(null)
      }
    } catch (error) {
      console.warn('Motors: the simple sound stays.', error)
    }
  }

  /** Play a build into a node. Returns the slot, or -1 when there is no place. */
  function take(owner, build, to, crank, where, garage = false, start = null) {
    if (!node) return -1
    let v = garage ? GARAGE : -1
    if (!garage) {
      const now = context.currentTime
      for (let k = 0; k < GARAGE && v < 0; k++) if (!slots[k] && free[k] <= now) v = k
      if (v < 0) return -1
    }
    slots[v] = owner
    far[v] = where.far
    heads[v].crank = crank
    heads[v].where = where
    aim(aims, v, AT, crank, where)
    node.connect(to, v)
    heads[v].to = to
    heads[v].road = where.roadTo
    if (where.roadTo) node.connect(where.roadTo, v + AT.V)
    post({
      voice: v,
      build: spec(build, AT, context.sampleRate),
      aim: aims.slice(v * AT.AIM, (v + 1) * AT.AIM),
      exhaust: soundOf(build, where.focus || (garage && !owner?.kick)),
      ...(start ? { curve: start.curve, hz: start.hz } : {}),
    })
    return v
  }
  function set(v, crank, where) {
    far[v] = where.far
    let nearer = 0
    for (let k = 0; k < GARAGE; k++) if (slots[k] && k !== v && far[k] < where.far) nearer++
    where.lite = v !== GARAGE && !where.focus && nearer >= full() ? 1 : 0
    heads[v].crank = crank
    heads[v].where = where
  }
  /** Fades out in a tenth of a second. The caller then takes its own nodes away. */
  function drop(v, to, seconds = 0.13) {
    if (v < 0 || !node) return
    post({ voice: v, off: true })
    slots[v] = null
    free[v] = context.currentTime + seconds + 0.05
    const old = node
    const road = heads[v].road
    heads[v].to = heads[v].crank = heads[v].where = heads[v].road = null
    setTimeout(() => {
      try {
        // A second garage preview can reuse the same bus before this
        // fade ends. Keep the replacement connected.
        if (old !== node || heads[v].to !== to) old.disconnect(to, v)
        if (road && (old !== node || heads[v].road !== road)) old.disconnect(road, v + AT.V)
      } catch {
        /* The graph is gone already. */
      }
    }, seconds * 1000)
  }
  return {
    wake,
    take,
    close() {
      post({ close: true })
      node?.disconnect()
      node = context = primed = null
      slots.fill(null)
    },
    // A new engine, without recreating the audio graph. Useful while
    // comparing builds on the listening bench.
    refit(v, build, crank, where) {
      if (!node || v < 0 || !slots[v]) return
      heads[v].crank = crank
      heads[v].where = where
      aim(aims, v, AT, crank, where)
      post({
        voice: v,
        exhaust: soundOf(build, true),
        build: spec(build, AT, context.sampleRate),
        aim: aims.slice(v * AT.AIM, (v + 1) * AT.AIM),
      })
    },
    set,
    drop,
    bang: (v, power) => v >= 0 && post({ voice: v, bang: power }),
    send() {
      if (!node) return
      sent++
      // The place of a far rover may be a few frames old, its revs are not.
      for (let v = 0; v < AT.V; v++) if (slots[v]) aim(aims, v, AT, heads[v].crank, heads[v].where)
      node.port.postMessage(aims)
    },
    get ready() {
      return !!node
    },
    get context() {
      return context
    },
    get sent() {
      return sent
    },
    count: () => slots.filter(Boolean).length,
    GARAGE,
  }
}
