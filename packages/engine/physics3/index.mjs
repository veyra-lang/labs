import { instantiate } from '@veyra-lang/veyra'
import { loadState, saveState, stateHash, stateParts } from '../app/state.mjs'
import { physics3Kernel } from './source.mjs'
import { bytes } from './bytes.mjs'
import { assemble } from './layout.mjs'
export { physics3Kernel }
export { physics3Limits } from './layout.mjs'

/** The kernel with your capacities, followed by your own Veyra code. */
export function physics3Source(logic = '', limits = {}) {
  return assemble(physics3Kernel, logic, limits)
}

const all = 0x7fffffff,
  far = 1e6
const kinds = ['static', 'dynamic', 'kinematic'],
  shapes = ['none', 'sphere', 'capsule', 'box', 'plane'],
  links = ['none', 'ball', 'hinge', 'distance']
function integer(value, name, min, max) {
  if (!Number.isInteger(value) || value < min || value > max)
    throw RangeError(name + ' must be an integer from ' + min + ' through ' + max + '.')
  return value
}
function scalar(value, name, min = -far, max = far) {
  if (!Number.isFinite(value) || value < min || value > max)
    throw RangeError(name + ' must be a number from ' + min + ' through ' + max + '.')
  return value
}
function vector(value, name, size = 3) {
  if (!value || value.length !== size)
    throw TypeError(name + ' must be a list of ' + size + ' numbers.')
  for (let i = 0; i < size; i++) scalar(value[i], name)
  return value
}
const bodyKeys = [
  'position',
  'rotation',
  'mass',
  'kinematic',
  'sensor',
  'upright',
  'friction',
  'restitution',
  'layer',
  'accepts',
  'velocity',
  'spin',
  'linearDamping',
  'angularDamping',
  'gravityScale',
]
function known(options, names) {
  for (const key of Object.keys(options))
    if (!names.includes(key)) throw TypeError('Unknown option ' + key + '.')
}

export function bindPhysics3(vm) {
  const e = vm?.exports,
    a = vm?.arrays
  if (typeof e?.p3Step !== 'function' || !a?.['p3Body.x'] || !a['p3Pair.a'])
    throw TypeError('Expected an instantiated Veyra 3D physics module with metadata.')
  const parts = stateParts(vm)
  const get = key => e[key].value
  const lane = Object.fromEntries(
    Object.keys(a)
      .filter(key => key.startsWith('p3Body.'))
      .map(key => [key.slice(7), a[key]]),
  )
  const body = id => {
    integer(id, 'body', 0, lane.x.length - 1)
    if (id && !lane.alive[id]) throw RangeError('Body ' + id + ' does not exist.')
    return id
  }
  const joint = id => {
    integer(id, 'joint', 0, a['p3Joint.a'].length - 1)
    if (a['p3Joint.free'][id]) throw RangeError('Joint ' + id + ' does not exist.')
    return id
  }
  const did = (ok, message) => {
    if (!ok) throw RangeError(message)
  }
  const move = (fn, message) => (id, value) =>
    did(fn(body(id), ...vector(value, 'vector')), message)

  function shape(make, options, own) {
    known(options, [...bodyKeys, ...own])
    const {
      position = [0, 0, 0],
      rotation,
      mass = 1,
      kinematic = false,
      sensor = false,
      upright = false,
      friction = 0.6,
      restitution = 0,
      layer = 1,
      accepts = all,
      velocity,
      spin,
      linearDamping = 0,
      angularDamping = 0.05,
      gravityScale = 1,
    } = options
    vector(position, 'position')
    scalar(mass, 'mass', 0)
    scalar(friction, 'friction', 0, 10)
    scalar(restitution, 'restitution', 0, 1)
    integer(layer, 'layer', 0, all)
    integer(accepts, 'accepts', 0, all)
    scalar(linearDamping, 'linearDamping', 0, 1000)
    scalar(angularDamping, 'angularDamping', 0, 1000)
    scalar(gravityScale, 'gravityScale', -100, 100)
    if (rotation) {
      vector(rotation, 'rotation', 4)
      if (Math.hypot(...rotation) < 0.001) throw RangeError('rotation must not be zero.')
    }
    const id = make(position, mass)
    if (id < 0)
      throw RangeError(
        get('p3Overflow') ? 'Body capacity exhausted.' : 'Choose a size of at least 0.0001.',
      )
    e.p3Material(id, friction, restitution, layer, accepts)
    if (rotation) e.p3Turn(id, ...rotation)
    if (kinematic) e.p3Kinematic(id)
    if (sensor) e.p3Sensor(id, 1)
    if (upright) e.p3Upright(id)
    e.p3Damping(id, linearDamping, angularDamping)
    if (gravityScale !== 1) e.p3Gravity(id, gravityScale)
    if (velocity) world.setVelocity(id, velocity)
    if (spin) world.setSpin(id, spin)
    return id
  }
  function link(id, { strength = 0 }) {
    if (id < 0)
      throw RangeError('Join two different bodies, one of them dynamic, within the joint capacity.')
    if (strength) e.p3Strength(id, scalar(strength, 'strength', 0))
    return id
  }

  const world = {
    vm,
    /** Zero-copy arrays, indexed by body. */
    lanes: Object.freeze(lane),
    capacity: Object.freeze({
      bodies: lane.x.length,
      pairs: a['p3Pair.a'].length,
      joints: a['p3Joint.a'].length,
      events: a['p3Event.a'].length,
    }),
    get stats() {
      return {
        tick: get('p3Tick'),
        bodies: get('p3Count') - 1,
        awake: get('p3Awake'),
        joints: get('p3Joints'),
        pairs: get('p3Rows'),
        contacts: get('p3Contacts'),
        overflow: !!get('p3Overflow'),
      }
    },
    get hash() {
      return stateHash(vm, parts)
    },
    get energy() {
      return e.p3Energy()
    },
    reset() {
      e.p3Reset()
    },
    configure({
      hz = get('p3Rate'),
      substeps = get('p3Parts'),
      gravity = [get('p3GX'), get('p3GY'), get('p3GZ')],
    } = {}) {
      e.p3Configure(
        integer(hz, 'hz', 20, 1000),
        integer(substeps, 'substeps', 1, 16),
        ...vector(gravity, 'gravity'),
      )
    },
    sphere(options) {
      const radius = scalar(options.radius ?? 0.5, 'radius', 0)
      return shape((p, m) => e.p3Sphere(...p, radius, m), options, ['radius'])
    },
    capsule(options) {
      const radius = scalar(options.radius ?? 0.25, 'radius', 0)
      const height = scalar(options.height ?? 1, 'height', radius * 2)
      return shape((p, m) => e.p3Capsule(...p, radius, height / 2 - radius, m), options, [
        'radius',
        'height',
      ])
    },
    box(options) {
      const [w, h, d] = vector(options.size ?? [1, 1, 1], 'size')
      return shape((p, m) => e.p3Box(...p, w / 2, h / 2, d / 2, m), options, ['size'])
    },
    plane({ position = [0, 0, 0], normal = [0, 1, 0], ...rest } = {}) {
      vector(normal, 'normal')
      if (Math.hypot(...normal) < 0.001) throw RangeError('normal must not be zero.')
      return shape(p => e.p3Plane(...p, ...normal), { ...rest, position, mass: 0 }, [])
    },
    ball(from, to, { anchor, ...options }) {
      known(options, ['strength'])
      return link(e.p3Ball(body(from), body(to), ...vector(anchor, 'anchor')), options)
    },
    hinge(from, to, { anchor, axis, limits, motor, ...options }) {
      known(options, ['strength'])
      vector(anchor, 'anchor')
      vector(axis, 'axis')
      if (Math.hypot(...axis) < 0.001) throw RangeError('axis must not be zero.')
      const id = link(e.p3Hinge(body(from), body(to), ...anchor, ...axis), options)
      if (limits) world.setLimits(id, limits)
      if (motor) world.setMotor(id, motor)
      return id
    },
    distance(from, to, { start, end, length, min, max, hertz = 0, damping = 1, ...options }) {
      known(options, ['strength'])
      const p = start ? vector(start, 'start') : world.position(from)
      const q = end ? vector(end, 'end') : world.position(to)
      const now = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2])
      const lo = scalar(min ?? length ?? (max === undefined ? now : 0), 'min', 0)
      const hi = scalar(max ?? length ?? (hertz ? far - 1 : lo), 'max', lo, far - 1)
      const id = link(e.p3Distance(body(from), body(to), ...p, ...q, lo, hi), options)
      if (hertz) e.p3Spring(id, scalar(hertz, 'hertz', 0, 30), scalar(damping, 'damping', 0, 100))
      return id
    },
    setLimits(id, [lo, hi]) {
      did(e.p3Limit(joint(id), lo, hi), 'Use hinge limits in order within -3.1 and 3.1 radians.')
    },
    setMotor(id, { speed = 0, torque = 0 }) {
      did(
        e.p3Motor(joint(id), scalar(speed, 'speed'), scalar(torque, 'torque', 0, far - 1)),
        'Only a hinge has a motor.',
      )
    },
    joint(id) {
      const j = name => a['p3Joint.' + name][joint(id)]
      return {
        kind: links[j('kind')],
        a: j('a'),
        b: j('b'),
        load: j('load'),
        angle: j('angle'),
      }
    },
    hasJoint: id => a['p3Joint.free'][id] === 0,
    cut(id) {
      e.p3Cut(joint(id))
    },
    step(steps = 1) {
      integer(steps, 'steps', 1, 100000)
      for (let i = 0; i < steps; i++) vm.call ? vm.call('p3Step') : e.p3Step()
    },
    body(id) {
      body(id)
      return {
        shape: shapes[lane.shape[id]],
        kind: kinds[lane.kind[id]],
        mass: lane.mass[id],
        position: world.position(id),
        rotation: world.rotation(id),
        velocity: world.velocity(id),
        spin: world.spin(id),
        asleep: lane.sleep[id] > 0,
        touches: lane.hits[id],
        /** 1 on level ground, 0 at a wall, -1 without contact. */
        floor: lane.floor[id],
      }
    },
    position: id => [lane.x[body(id)], lane.y[id], lane.z[id]],
    rotation: id => [lane.qx[body(id)], lane.qy[id], lane.qz[id], lane.qw[id]],
    velocity: id => [lane.vx[body(id)], lane.vy[id], lane.vz[id]],
    spin: id => [lane.wx[body(id)], lane.wy[id], lane.wz[id]],
    place: move(e.p3Place, 'The world body cannot move.'),
    turn(id, rotation) {
      did(e.p3Turn(body(id), ...vector(rotation, 'rotation', 4)), 'rotation must not be zero.')
    },
    setVelocity: move(e.p3Velocity, 'A static body has no velocity.'),
    setSpin: move(e.p3Spin, 'A static body cannot spin.'),
    drive: move(e.p3Drive, 'Only a kinematic body can be driven.'),
    force: move(e.p3Force, 'Only a dynamic body takes a force.'),
    torque: move(e.p3Torque, 'Only a dynamic body takes a torque.'),
    kick(id, impulse, point) {
      vector(impulse, 'impulse')
      did(
        point
          ? e.p3KickAt(body(id), ...impulse, ...vector(point, 'point'))
          : e.p3Kick(body(id), ...impulse),
        'Only a dynamic body takes an impulse.',
      )
    },
    wake: id => e.p3Wake(body(id)),
    remove(id) {
      did(e.p3Remove(body(id)), 'The world body stays.')
    },
    ray(origin, direction, { reach = 1000, layers = all, skip = 0 } = {}) {
      const id = e.p3Ray(
        ...vector(origin, 'origin'),
        ...vector(direction, 'direction'),
        scalar(reach, 'reach', 0),
        integer(layers, 'layers', 0, all),
        body(skip),
      )
      if (id < 0) return null
      return {
        body: id,
        distance: get('p3HitDistance'),
        point: [get('p3HitX'), get('p3HitY'), get('p3HitZ')],
        normal: [get('p3HitNX'), get('p3HitNY'), get('p3HitNZ')],
      }
    },
    touching: (one, two) => !!e.p3Touching(body(one), body(two)),
    /** Touches that began in the last step. */
    events() {
      const v = name => a['p3Event.' + name]
      return Array.from({ length: get('p3Events') }, (_, i) => ({
        a: v('a')[i],
        b: v('b')[i],
        point: [v('x')[i], v('y')[i], v('z')[i]],
        normal: [v('nx')[i], v('ny')[i], v('nz')[i]],
        speed: v('speed')[i],
      }))
    },
    snapshot: () => saveState(parts),
    restore: saved => loadState(parts, saved),
  }
  return world
}

/** Capacities of createWorld3. Compile physics3Source for other sizes. */
export const world3Limits = Object.freeze({ bodies: 2048, pairs: 12288, joints: 256, events: 256 })
let module
/** A ready world for JavaScript games. Needs no compiler, also in a browser. */
export function createWorld3(options) {
  module ??= new WebAssembly.Module(Uint8Array.from(atob(bytes), c => c.charCodeAt(0)))
  const world = bindPhysics3(instantiate(module))
  world.reset()
  if (options) world.configure(options)
  return world
}
