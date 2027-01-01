import { CallArgumentError } from './arguments.mjs'
import { growthBytes } from './growth.mjs'
import { compile, instantiate, supportsSIMD } from './index.mjs'

const diagnosticControls = new Set([
  '$collectionFault',
  '$randomFault',
  '$bigFault',
  '$integerFault',
  '$runtimeFault',
  '$faultLeft',
  '$faultRight',
  '$faultLeftHigh',
  '$faultRightHigh',
])

// Column offsets can move. A larger named column accepts old contents,
// but attempting that copy in reverse could strand a count, cursor or
// object ID beyond the restored capacity. Never infer usage from zeros.
function compatibility(old, next) {
  const resized = []
  function check(list, kind, accept, key = 'name') {
    const byName = new Map((next[list] ?? []).map(x => [x[key], x]))
    for (const a of old[list] ?? []) {
      if (list === 'globals' && diagnosticControls.has(a.name)) continue
      const b = byName.get(a[key])
      if (!b || !accept(a, b)) throw TypeError('Incompatible ' + kind + ' ' + a[key])
    }
  }
  check(
    'functions',
    'function',
    (a, b) =>
      a.result === b.result &&
      (a.result !== 'record' ||
        (a.results.length === b.results.length &&
          a.results.every(
            (field, i) => field.type === b.results[i].type && field.name === b.results[i].name,
          ))) &&
      a.params.length === b.params.length &&
      a.params.every(
        (v, i) =>
          v.type === b.params[i].type &&
          (!(v.name.includes('.') || b.params[i].name.includes('.')) ||
            v.name === b.params[i].name) &&
          (v.default === undefined || b.params[i].default !== undefined),
      ),
  )
  check('compute', 'compute kernel', (a, b) => a.kind === b.kind)
  check('curves', 'curve', () => true)
  check(
    'views',
    'view',
    (a, b) =>
      a.kind === b.kind &&
      a.width === b.width &&
      a.height === b.height &&
      JSON.stringify(a.channels) === JSON.stringify(b.channels),
    'title',
  )
  check('streams', 'random stream', (a, b) => a.algorithm === b.algorithm)
  for (const entry of next.streams ?? []) {
    if (
      (old.globals ?? []).some(g => g.name === entry.name) &&
      !(old.streams ?? []).some(s => s.name === entry.name)
    )
      throw TypeError('Incompatible random stream ' + entry.name)
  }
  check('globals', 'state', (a, b) => a.ty === b.ty && a.enum === b.enum)
  check('arrays', 'buffer', (a, b) => {
    // Decimal variables have separate, fixed spans verified below.
    // Extra literal banks or a new variable do not resize an old one.
    if (!a.name.startsWith('_wide_') && a.size < b.size)
      resized.push(Object.freeze({ name: a.name, kind: a.kind, before: a.size, after: b.size }))
    return (
      a.ty === b.ty &&
      a.kind === b.kind &&
      a.enum === b.enum &&
      (a.name === '_wide_data' || a.size <= b.size) &&
      a.storage === b.storage &&
      JSON.stringify(a.shape) === JSON.stringify(b.shape)
    )
  })
  for (const [list, kind] of [
    ['enums', 'enum'],
    ['packets', 'packet'],
    ['worlds', 'world'],
    ['volumes', 'volume'],
    ['big', 'big integer'],
    ['networks', 'network'],
    ['collections', 'collection'],
  ])
    check(list, kind, (a, b) => JSON.stringify(a) === JSON.stringify(b))
  return Object.freeze({
    state: resized.length ? 'before-edit' : 'current',
    resized: Object.freeze(resized),
  })
}
function transfer(from, to) {
  const internal = new Set()
  for (const s of from.manifest.collections ?? [])
    if (s.room) {
      internal.add(s.start)
      internal.add(s.room)
      const reserve = to.exports[s.reserve]
      if (!reserve) continue
      const oldFuel = to.exports.$fuel.value
      to.exports.$fuel.value = 2147483647
      try {
        if (!reserve(from.exports[s.room].value)) throw Error('Storage unavailable for ' + s.name)
      } finally {
        to.exports.$fuel.value = oldFuel
      }
    }
  for (const { name } of from.manifest.globals)
    if (
      !internal.has(name) &&
      name !== '$fuel' &&
      !diagnosticControls.has(name) &&
      to.exports[name]
    ) {
      to.exports[name].value = from.exports[name].value
    }
  for (const a of from.manifest.arrays) {
    if (a.name === '_wide_data') {
      // Literals after the mutable banks belong to the replacement program.
      const count = Math.min(from.manifest.big.length, to.manifest.big?.length ?? 0)
      const last = from.manifest.big[count - 1]
      if (to.arrays[a.name] && last)
        to.arrays[a.name].set(from.arrays[a.name].subarray(0, last.offset + 2 * last.span))
      continue
    }
    const dst = to.arrays[a.name]
    if (!dst) continue
    const src = from.arrays[a.name]
    if (a.kind === 'mask') {
      const n = Math.min(a.size, to.manifest.arrays.find(d => d.name === a.name).size)
      // The physical row can contain alignment padding beyond its last bit.
      dst.set(src.subarray(0, Math.ceil(n / 32)))
      if (n % 32) dst[n >>> 5] &= -1 >>> (32 - (n % 32))
    } else dst.set(src.subarray(0, dst.length))
  }
}
function checkpoint(vm) {
  const globals = vm.manifest.globals.map(g => vm.exports[g.name])
  const values = new Float64Array(globals.length)
  const n = vm.manifest.arrays.reduce((last, a) => Math.max(last, a.offset + a.bytes), 0)
  const dynamic = vm.manifest.growth
  const memory = !dynamic && n ? new Uint8Array(vm.exports.memory.buffer, 0, n) : null
  let backup = new Uint8Array(dynamic ? 0 : n),
    used = 0
  return {
    save() {
      if (dynamic) {
        used = growthBytes(vm.manifest, vm.exports)
        if (backup.length < used) backup = new Uint8Array(used)
        backup.set(new Uint8Array(vm.exports.memory.buffer, 0, used))
      } else if (memory) backup.set(memory)
      for (let i = 0; i < globals.length; i++) values[i] = globals[i].value
    },
    restore() {
      if (dynamic) {
        new Uint8Array(vm.exports.memory.buffer, 0, used).set(backup.subarray(0, used))
      } else if (memory) memory.set(backup)
      for (let i = 0; i < globals.length; i++) globals[i].value = values[i]
    },
  }
}

function synchronous(result, name) {
  if (result != null && typeof result.then === 'function') {
    // Surface the contract error synchronously. A later rejection must
    // not become a second, unhandled failure after the call has aborted.
    Promise.resolve(result).catch(() => {})
    throw TypeError(name + ' must finish synchronously.')
  }
}

export class LiveCallError extends Error {
  constructor(cause, rollback) {
    const text = rollback.progressReverted
      ? 'Rolled back. Restored the state from before the edit. '
      : rollback.reverted
        ? 'Rolled back. Kept the last successful state. '
        : 'Call aborted. '
    super(text + (cause?.message ?? String(cause)), { cause })
    this.name = 'LiveCallError'
    this.reverted = rollback.reverted
    this.progressReverted = rollback.progressReverted
    this.rollback = rollback
  }
}

const callOnly = Object.freeze({
  trigger: 'call',
  state: 'before-call',
  reverted: false,
  progressReverted: false,
  discardedCalls: 0,
  resized: Object.freeze([]),
})

export class LiveModule {
  #options
  #previous = null
  #active
  #busy = false
  #lastRollback = null
  #accepted = 0
  constructor(
    source,
    {
      budget = 50000,
      maxBytes = 1 << 20,
      simd = supportsSIMD(),
      optimize = true,
      checked = false,
      probe,
      validate,
    } = {},
  ) {
    if (!Number.isInteger(budget) || budget < 1 || budget > 2147483647)
      throw RangeError('Invalid execution budget')
    for (const [name, fn] of Object.entries({ probe, validate })) {
      if (
        fn != null &&
        (typeof fn !== 'function' ||
          [
            '[object AsyncFunction]',
            '[object GeneratorFunction]',
            '[object AsyncGeneratorFunction]',
          ].includes(Object.prototype.toString.call(fn)))
      )
        throw TypeError(name + ' must be a synchronous function.')
    }
    this.#options = { budget, maxBytes, simd, optimize, checked, probe, validate }
    this.#active = this.#stage(source)
  }
  get vm() {
    return this.#active.vm
  }
  get source() {
    return this.#active.source
  }
  get bytes() {
    return this.#active.artifact.bytes
  }
  get canUndo() {
    return !!this.#previous
  }
  get undoInfo() {
    return this.#previous ? this.#active.undo : null
  }
  get lastRollback() {
    return this.#lastRollback
  }
  #stage(source) {
    // An editor can reuse its mutable list of documents. A failed edit
    // must not change the text associated with either compiled generation.
    if (Array.isArray(source))
      source = Object.freeze(
        source.map(unit => Object.freeze({ name: unit?.name, source: unit?.source })),
      )
    const { budget, maxBytes, simd, optimize, checked, probe } = this.#options
    const artifact = compile(source, { maxBytes, simd, optimize, checked, fuel: true })
    const undo = this.#active ? compatibility(this.vm.manifest, artifact.manifest) : null
    const vm = instantiate(artifact)
    if (this.#active) transfer(this.vm, vm)
    if (probe) {
      // Probing is isolated; test writes never reach the live generation.
      const copy = instantiate(vm.module)
      transfer(vm, copy)
      copy.exports.$fuel.value = budget
      synchronous(probe(copy), 'probe')
    }
    return { vm, artifact, source, snapshot: checkpoint(vm), undo }
  }
  replace(source) {
    if (this.#busy) throw Error('Cannot replace during an active call')
    this.#busy = true
    try {
      const candidate = this.#stage(source)
      // Save the state now, after the last accepted call. The ordinary
      // checkpoint still contains the state from before that call.
      this.#active.snapshot.save()
      this.#previous = this.#active
      this.#active = candidate
      this.#lastRollback = null
      this.#accepted = 0
      return candidate.vm
    } finally {
      this.#busy = false
    }
  }
  #revert(trigger) {
    const previous = this.#previous
    if (!previous) {
      if (trigger === 'call') this.#lastRollback = callOnly
      return false
    }
    const plan = this.#active.undo
    previous.snapshot.restore()
    let state = plan.state,
      transferError
    if (state === 'current') {
      try {
        transfer(this.vm, previous.vm)
      } catch (error) {
        // Reserving a dynamic region can fail after other regions moved.
        // Never install a partially copied generation.
        previous.snapshot.restore()
        transferError = error?.message ?? String(error)
        state = 'before-edit'
      }
    }
    this.#active = previous
    this.#previous = null
    const progressReverted = state === 'before-edit'
    this.#lastRollback = Object.freeze({
      trigger,
      state,
      reverted: true,
      progressReverted,
      discardedCalls: progressReverted ? this.#accepted : 0,
      resized: plan.resized,
      ...(transferError === undefined ? {} : { transferError }),
    })
    this.#accepted = 0
    return true
  }
  undo() {
    if (this.#busy) throw Error('Cannot undo during an active call')
    return this.#revert('undo')
  }
  call(name, ...args) {
    if (this.#busy) throw Error('Reentrant call')
    if (typeof this.vm.exports[name] !== 'function') throw TypeError('Unknown export ' + name)
    const { vm, snapshot } = this.#active
    this.#busy = true
    try {
      snapshot.save()
      vm.exports.$fuel.value = this.#options.budget
      let returned = false
      try {
        const value = vm.call(name, ...args)
        returned = true
        if (typeof value === 'number' && !Number.isFinite(value))
          throw RangeError('Non-finite return from ' + name)
        if (this.#options.validate) synchronous(this.#options.validate(vm, name, value), 'validate')
        if (this.#previous) this.#accepted++
        return value
      } catch (error) {
        snapshot.restore()
        if (!returned && error instanceof CallArgumentError) throw error
        this.#revert('call')
        throw new LiveCallError(error, this.#lastRollback)
      }
    } finally {
      this.#busy = false
    }
  }
}
