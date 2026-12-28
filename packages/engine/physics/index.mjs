import { physicsKernel } from './source.mjs'
import { assemble } from './layout.mjs'
export { physicsKernel }
export { physicsLimits } from './layout.mjs'

// A string keeps this entry point usable in Node, a browser or a worker.
// Game code may call the same p2 functions directly from Veyra.
export function physicsSource(logic = '', limits = {}) {
  return assemble(physicsKernel, logic, limits)
}

const all = 0x7fffffff
const modes = ['bar', 'rope', 'strut']
function integer(value, name, min, max) {
  if (!Number.isInteger(value) || value < min || value > max)
    throw RangeError(name + ' must be an integer from ' + min + ' through ' + max + '.')
  return value
}
function scalar(value, name, min = -100000, max = 100000) {
  if (!Number.isFinite(value) || value < min || value > max)
    throw RangeError(name + ' must be finite and in [' + min + ', ' + max + '].')
  return value
}
function material({ friction = 0.35, restitution = 0, layer = 1, accepts = all }) {
  return [
    scalar(friction, 'friction', 0, 4),
    scalar(restitution, 'restitution', 0, 1),
    integer(layer, 'layer', 0, all),
    integer(accepts, 'accepts', 0, all),
  ]
}
function read(arrays, field, index, keys) {
  const row = {}
  for (const key of keys) row[key] = arrays[field + '.' + key][index]
  return row
}
const pointKeys = ['x', 'y', 'vx', 'vy', 'radius', 'friction', 'layer', 'accepts', 'hits']
const jointKeys = [
  'a',
  'b',
  'rest',
  'compliance',
  'strain',
  'stress',
  'load',
  'excess',
  'delay',
  'brokenAt',
  'radius',
]
const contactKeys = ['point', 'a', 'b', 'link', 'along', 'nx', 'ny', 'depth', 'closing', 'normal']

export function bindPhysics(vm) {
  const e = vm?.exports,
    a = vm?.arrays
  if (typeof e?.p2Step !== 'function' || !a?.['p2Point.x'] || !a['p2Link.a'] || !a['p2Hit.depth'])
    throw TypeError('Expected an instantiated Veyra physics module with metadata.')
  const get = key => e[key].value
  const body = id => integer(id, 'particle index', 0, get('p2Points') - 1)
  const joint = id => integer(id, 'joint index', 0, get('p2Links') - 1)
  const vector = (fn, id, x, y) => !!fn(body(id), scalar(x, 'x'), scalar(y, 'y'))
  const capacity = Object.freeze({
    particles: a['p2Point.x'].length,
    joints: a['p2Link.a'].length,
    contacts: a['p2Hit.depth'].length,
  })

  return {
    capacity,
    get tick() {
      return get('p2Tick')
    },
    get rate() {
      return get('p2Rate')
    },
    get particleCount() {
      return get('p2Points')
    },
    get jointCount() {
      return get('p2Links')
    },
    get contactCount() {
      return get('p2Hits')
    },
    get overflow() {
      return !!get('p2Overflow')
    },
    reset() {
      e.p2Reset()
    },
    configure({
      hz = get('p2Rate'),
      substeps = get('p2Parts'),
      iterations = get('p2Passes'),
      gravityX = get('p2GX'),
      gravityY = get('p2GY'),
      drag = get('p2Drag'),
    } = {}) {
      e.p2Configure(
        integer(hz, 'hz', 30, 1000),
        integer(substeps, 'substeps', 1, 8),
        integer(iterations, 'iterations', 1, 32),
        scalar(gravityX, 'gravityX'),
        scalar(gravityY, 'gravityY'),
        scalar(drag, 'drag', 0, 100),
      )
    },
    particle(options) {
      const { x, y, mass = 1, radius = 0, vx = 0, vy = 0 } = options
      const contacts = material(options)
      scalar(vx, 'vx')
      scalar(vy, 'vy')
      scalar(mass, 'mass', 0)
      if (mass !== 0 && mass < 0.0001)
        throw RangeError('Use zero for an anchor or mass of at least 0.0001.')
      if (mass === 0 && (vx !== 0 || vy !== 0))
        throw RangeError('Fixed particles cannot have velocity.')
      const id = e.p2Particle(scalar(x, 'x'), scalar(y, 'y'), mass, scalar(radius, 'radius', 0))
      if (id < 0) throw RangeError('Particle capacity exhausted.')
      e.p2Material(id, ...contacts)
      if (vx || vy) e.p2Velocity(id, vx, vy)
      return id
    },
    joint(a, b, options = {}) {
      const {
        rest = 0,
        compliance = 0,
        mode = 'bar',
        tension = 0,
        compression = 0,
        delay = 1,
        radius = 0,
      } = options
      const contacts = material(options)
      if (!modes.includes(mode)) throw RangeError('Choose a bar, rope or strut.')
      scalar(tension, 'tension', 0)
      scalar(compression, 'compression', 0)
      scalar(radius, 'radius', 0)
      integer(delay, 'delay', 1, 100000)
      if (get('p2Links') === capacity.joints) throw RangeError('Joint capacity exhausted.')
      const id = e.p2Joint(
        body(a),
        body(b),
        scalar(rest, 'rest', 0),
        scalar(compliance, 'compliance', 0, 100),
        modes.indexOf(mode),
      )
      if (id < 0)
        throw RangeError(
          'Use two different points and a nonzero measured or specified rest length.',
        )
      e.p2Limit(id, tension, compression, delay)
      e.p2Surface(id, radius, ...contacts)
      return id
    },
    move: (id, x, y) => vector(e.p2Move, id, x, y),
    velocity: (id, x, y) => vector(e.p2Velocity, id, x, y),
    impulse: (id, x, y) => vector(e.p2Impulse, id, x, y),
    force: (id, x, y) => vector(e.p2Force, id, x, y),
    cut: id => !!e.p2Cut(joint(id)),
    step() {
      e.p2Step()
      return get('p2Tick')
    },
    point(id) {
      const i = body(id)
      const inverse = a['p2Point.inverse'][i]
      return {
        id: i,
        ...read(a, 'p2Point', i, pointKeys),
        mass: inverse ? 1 / inverse : 0,
        restitution: a['p2Point.bounce'][i],
      }
    },
    link(id) {
      const i = joint(id)
      return {
        id: i,
        ...read(a, 'p2Link', i, jointKeys),
        mode: modes[a['p2Link.mode'][i]],
        active: !!a['p2Link.active'][i],
      }
    },
    contacts() {
      return Array.from({ length: get('p2Hits') }, (_, i) => read(a, 'p2Hit', i, contactKeys))
    },
    fractures() {
      return Array.from(a.p2Fracture.subarray(0, get('p2Breaks')))
    },
  }
}
