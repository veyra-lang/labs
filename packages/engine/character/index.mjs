import { characterKernel, startingRules, bytecode } from './source.mjs'
import {
  readCharacter,
  sampleCharacter,
  characterNodes,
  characterOptions,
  poses,
} from './project.mjs'
import { easings, playback } from '../motion.mjs'
export { characterKernel, startingRules }
export {
  readCharacter,
  sampleCharacter,
  characterOptions,
  characterNodes,
  toStudio,
  defaultLook,
  defaultOptions,
  characterFormat,
  palettes,
  knobs,
  poses,
} from './project.mjs'
export const characterHz = 120
export const buttons = Object.freeze({ jump: 1, run: 2, crouch: 4, glide: 8, track: 16, world: 32 })
const axes = ['none', 'x', 'y', 'z']
const radians = Math.PI / 180
const maximum = 36000
const maxInput = 6000
let stock
export function characterSource(rules = startingRules) {
  if (typeof rules !== 'string' || rules.length > maxInput)
    throw TypeError('Expected control rules of up to 6000 characters')
  return characterKernel + '\n' + rules.trimEnd() + '\n'
}
function configure(invoke, project) {
  const { scene, controls: c } = project
  invoke('body', c.height, c.radius, c.low, c.step)
  invoke('movement', c.speed, c.run, c.jump, c.gravity, c.acceleration, c.brake, scene.fall)
  invoke('glider', c.cruise, c.sink, c.crosswind)
  invoke('orbit', c.yaw * radians, c.pitch * radians, c.distance, c.padding, c.spring, c.avoid)
}
function layOut(invoke, project, list) {
  invoke('clearCourse')
  configure(invoke, project)
  for (const [i, n] of list.entries()) {
    invoke('place', n.kindId, n.parentId, n.x, n.y, n.z, n.width, n.height, n.depth)
    if (n.riseX || n.riseZ || n.channel || n.kind === 'pad')
      invoke('shape', i, n.riseX, n.riseZ, n.channel, n.force)
    if (n.axis !== 'none')
      invoke('oscillate', i, axes.indexOf(n.axis), n.travel, n.duration, n.phase)
    if (n.track)
      for (const k of n.track.keys)
        invoke(
          'keyPose',
          i,
          k.frame,
          k.x,
          k.y,
          k.z,
          easings.indexOf(k.ease),
          playback.indexOf(n.track.mode),
        )
  }
}
function fixed(n, limit = 1) {
  if (!Number.isFinite(n)) throw TypeError('Input must be finite')
  return Math.fround(Math.max(-limit, Math.min(limit, n)))
}
const blank = Object.freeze({})
export function characterCommand(input = blank) {
  let mask = 0
  const world = input.x !== undefined || input.z !== undefined
  for (const [key, value] of Object.entries(buttons)) if (input[key]) mask |= value
  if (world) mask |= buttons.world
  return [
    fixed((world ? input.x : input.right) ?? 0),
    fixed((world ? input.z : input.forward) ?? 0),
    fixed(input.turn ?? 0, 6.28),
    fixed(input.pitch ?? 0, 6.28),
    mask,
  ]
}
export function readRecording(record) {
  if (
    !record ||
    record.format !== 'veyra.character.take.1' ||
    !Array.isArray(record.segments) ||
    record.segments.length > maximum
  )
    throw TypeError('Expected a character take')
  const project = readCharacter(record.project)
  let length = 0
  const segments = record.segments.map(row => {
    if (!Array.isArray(row) || row.length !== 6 || !row.every(Number.isFinite))
      throw TypeError('Invalid input row')
    const [ticks, x, z, turn, pitch, mask] = row
    length += ticks
    if (
      !Number.isInteger(ticks) ||
      ticks < 1 ||
      length > maximum ||
      Math.abs(x) > 1 ||
      Math.abs(z) > 1 ||
      Math.abs(turn) > 6.29 ||
      Math.abs(pitch) > 6.29 ||
      !Number.isInteger(mask) ||
      mask < 0 ||
      mask > 63
    )
      throw RangeError('Invalid input values')
    return row.slice()
  })
  return { format: record.format, project, segments, length }
}
function rows(api, manifest) {
  const s = Object.create(null),
    a = Object.create(null)
  for (const g of manifest.globals) {
    if (!api[g.name] || g.name.startsWith('$')) continue
    const ref = api[g.name]
    Object.defineProperty(s, g.name, {
      enumerable: true,
      get: g.ty === 'bool' ? () => !!ref.value : () => ref.value,
    })
  }
  for (const r of manifest.arrays) {
    const [label, key] = r.name.split('.')
    const Type =
      r.storage === 'byte'
        ? Uint8Array
        : r.ty === 'real'
          ? Float32Array
          : r.ty === 'double'
            ? Float64Array
            : Int32Array
    const values = new Type(api.memory.buffer, r.offset, r.size)
    if (key) (a[label] ??= Object.create(null))[key] = values
    else a[label] = values
  }
  return { s, a }
}
function instantiate(input) {
  const module =
    input instanceof WebAssembly.Module
      ? input
      : input instanceof Uint8Array
        ? new WebAssembly.Module(input)
        : input?.module
  if (!module) throw TypeError('Compile characterSource() including metadata')
  const section = WebAssembly.Module.customSections(module, 'veyra')[0]
  if (!section) throw TypeError('Compile characterSource() including metadata')
  const metadata = JSON.parse(new TextDecoder().decode(section))
  if (!metadata.arrays || metadata.growth) throw TypeError('Use a fixed character program')
  const api = input?.exports ?? new WebAssembly.Instance(module, { math: Math }).exports
  if (!api.resetPilot || !api.advance || !api.orbit) throw TypeError('Expected a character program')
  return { api, module, ...rows(api, metadata) }
}
function stockProgram() {
  stock ??= new WebAssembly.Module(Uint8Array.from(atob(bytecode), c => c.charCodeAt(0)))
  return stock
}
/** The default module never executes rules in an imported JSON file. */
export function createCharacter(scene = sampleCharacter(), controls = blank) {
  const project = readCharacter(scene)
  project.controls = characterOptions({ ...project.controls, ...controls })
  project.program = startingRules
  return bindCharacter(stockProgram(), project)
}
export function bindCharacter(program, scene = sampleCharacter()) {
  const project = readCharacter(scene),
    nodes = characterNodes(project)
  const { api, module, s, a } = instantiate(program)
  const grant = () => {
    if (api.$fuel) api.$fuel.value = 1200000
  }
  const call = (name, ...args) => {
    grant()
    return api[name](...args)
  }
  layOut(call, project, nodes)
  if (!call('resetPilot')) throw RangeError('Move the spawn to open ground')
  const segments = []
  let truncated = false
  function advance(x, z, turn, pitch, mask, record = true) {
    grant()
    api.advance(x, z, turn, pitch, mask)
    if (record) {
      if (s.tick <= maximum && !truncated) {
        const prev = segments.at(-1)
        if (
          prev &&
          prev[1] === x &&
          prev[2] === z &&
          prev[3] === turn &&
          prev[4] === pitch &&
          prev[5] === mask
        )
          prev[0]++
        else segments.push([1, x, z, turn, pitch, mask])
      } else truncated = true
    }
    return s
  }
  function step(input = blank) {
    return advance(...characterCommand(input))
  }
  function recording() {
    if (truncated) throw RangeError('A take covers up to five minutes at 120 Hz')
    return {
      format: 'veyra.character.take.1',
      project: readCharacter(project),
      segments: segments.map(row => row.slice()),
    }
  }
  function point() {
    return {
      x: s.px,
      y: s.py,
      z: s.pz,
      heading: s.heading,
      pose: poses[s.poseCode],
      grounded: s.grounded,
    }
  }
  function camera() {
    return {
      x: s.lensX,
      y: s.lensY,
      z: s.lensZ,
      target: { x: s.aimX, y: s.aimY, z: s.aimZ },
      distance: s.lensTravel,
      obstacle: nodes[s.lensHit]?.id ?? null,
      fov: project.controls.fov,
    }
  }
  function route() {
    const out = []
    for (let j = s.routeLeft - 1; j >= 0; j--) {
      const i = a.route[j]
      out.push({ x: a.waypoint.x[i], y: a.waypoint.y[i], z: a.waypoint.z[i] })
    }
    return out
  }
  function preview(input = blank, count = 240, stride = 8) {
    if (
      !Number.isInteger(count) ||
      count < 0 ||
      count > 1200 ||
      !Number.isInteger(stride) ||
      stride < 1
    )
      throw RangeError('Preview up to ten seconds')
    // An isolated instance samples exactly the same motor, including
    // user-defined state, without touching history, inputs or active pose.
    const copy = bindCharacter(module, project)
    if (copy.api.memory.buffer.byteLength !== api.memory.buffer.byteLength)
      throw RangeError('Character layout changed')
    new Uint8Array(copy.api.memory.buffer).set(new Uint8Array(api.memory.buffer))
    for (const key of Object.keys(s)) {
      const ref = copy.api[key]
      if (ref instanceof WebAssembly.Global && ref.value !== api[key].value)
        ref.value = api[key].value
    }
    const result = [copy.point()]
    for (let i = 0; i < count; i++) {
      copy.step(typeof input === 'function' ? input(i, copy.s) : input)
      if ((i + 1) % stride === 0 || i + 1 === count) result.push(copy.point())
    }
    return result
  }
  return {
    api,
    s,
    a,
    module,
    project,
    nodes,
    step,
    point,
    camera,
    route,
    preview,
    recording,
    floorAt: (x, z, ceiling) => call('floorAt', x, z, ceiling),
    showPose(mode) {
      const id = poses.indexOf(mode)
      if (id < 0) throw RangeError('Use a named character pose')
      call('showPose', id)
    },
    get state() {
      return s
    },
    get pose() {
      return poses[s.poseCode]
    },
    get truncated() {
      return truncated
    },
    get memory() {
      return api.memory.buffer.byteLength
    },
    restart() {
      return bindCharacter(module, project)
    },
  }
}
export function replayCharacter(take, { module = null, until = maximum } = {}) {
  const { project, segments } = readRecording(take)
  if (!Number.isInteger(until) || until < 0) throw RangeError('Use a nonnegative tick')
  if (!module && project.program !== startingRules)
    throw Error('Compile the saved control rules explicitly before replay')
  const rig = bindCharacter(module ?? stockProgram(), project)
  let left = until
  for (const [n, x, z, turn, pitch, mask] of segments) {
    const count = Math.min(n, left)
    const command = { right: x, forward: z, turn, pitch }
    for (const [name, flag] of Object.entries(buttons)) command[name] = !!(mask & flag)
    for (let i = 0; i < count; i++) rig.step(command)
    left -= count
    if (left === 0) break
  }
  return rig
}
const integerFields = {
  place: [0, 1],
  shape: [0, 3],
  oscillate: [0, 1],
  keyPose: [0, 1, 5, 6],
  advance: [4],
}
const decimal = n => (/[eE.]/.test(String(n)) ? String(n) : String(n) + '.0')
function statement(name, args) {
  const values = args.map((v, i) =>
    typeof v === 'boolean' || integerFields[name]?.includes(i) ? String(v) : decimal(v),
  )
  return name + '(' + values.join(', ') + ')'
}
/** A self-contained Veyra program, with no imported text in object names. */
export function standaloneCharacter(input = sampleCharacter()) {
  const take = input?.format === 'veyra.character.take.1' ? readRecording(input) : null
  const project = take?.project ?? readCharacter(input)
  const lines = [characterSource(project.program), 'pub fn startCharacter() -> bool {']
  layOut(
    (name, ...args) => lines.push('    ' + statement(name, args)),
    project,
    characterNodes(project),
  )
  lines.push('    return resetPilot()', '}')
  if (take) {
    if (take.segments.length > 4096) throw RangeError('Use a shorter take for a source listing')
    lines.push('', 'pub fn performTake() -> int {', '    if !startCharacter() { return -1 }')
    for (const [count, ...args] of take.segments)
      lines.push('    repeat ' + count + ' { ' + statement('advance', args) + ' }')
    lines.push('    return tick', '}')
  }
  return lines.join('\n') + '\n'
}
