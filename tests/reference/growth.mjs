// Fixed arrays keep constant addresses. Growable collections occupy a packed
// suffix of the WebAssembly memory. The suffix stays empty until first use.
// On native targets each such collection owns a separate allocation instead.
export function planGrowth(declarations, collections) {
  const dynamic = collections.filter(c => c.room)
  if (!dynamic.length) return declarations
  const storage = new Set(dynamic.map(c => c.storage))
  const regular = [],
    moving = []
  for (const d of declarations) (storage.has(d.id.text) ? moving : regular).push(d)
  return regular.concat(moving)
}

export function linkGrowth(mod, collections) {
  const dynamic = collections.filter(c => c.room)
  if (!dynamic.length) return
  const regions = new Map(dynamic.map(c => [c.storage, c]))
  const data = mod.arrays.filter(a => regions.has(a.name))
  const start = data[0].offset
  mod.staticBytes = start
  mod.growth = data.map((a, i) => {
    const c = regions.get(a.name)
    const step = a.bytes / a.size
    const index = mod.states.find(g => g.name === c.start)
    const room = mod.states.find(g => g.name === c.room)
    const entry = { array: a, index, room, step }
    a.offset = start
    a.flex = { start: c.start, room: c.room, step, index: i }
    const fn = mod.funcs.find(f => f.name === c.reserve)
    fn.grow = entry
    return entry
  })
}

// Emit an internal reserve(required) -> bool. No write can fail after the
// existing spans move. memory.grow returns -1 on allocation failure, leaving
// both the contents and the recorded capacities intact.
export function emitReserve(mod, f, { op, i32, tmp, get, set, tee, increment }) {
  const entry = f.grow
  const { array: a, room, index, step } = entry
  const need = f.locals[0]
  const size = tmp('int'),
    delta = tmp('int'),
    end = tmp('int'),
    total = tmp('int'),
    pages = tmp('int')
  const rounded = (n, bytes) => {
    get(n)
    if (bytes > 1) {
      i32(Math.log2(bytes))
      op(0x74)
    }
    i32(15)
    op(0x6a)
    i32(-16)
    op(0x71)
  }
  const leaveIf = value => {
    op(0x04, 0x40)
    i32(value)
    op(0x0f, 0x0b)
  }
  // Reject negative requests and out-of-range externally supplied capacities.
  get(need)
  i32(a.size)
  op(0x4b)
  leaveIf(0)
  get(room)
  i32(a.size)
  op(0x4b)
  leaveIf(0)
  get(need)
  get(room)
  op(0x4d)
  leaveIf(1)
  get(room)
  i32(1)
  op(0x74)
  set(size)
  for (const lower of [8, need]) {
    if (typeof lower === 'number') i32(lower)
    else get(lower)
    get(size)
    if (typeof lower === 'number') i32(lower)
    else get(lower)
    get(size)
    op(0x4b, 0x1b)
    set(size)
  }
  get(size)
  i32(a.size)
  get(size)
  i32(a.size)
  op(0x49, 0x1b)
  set(size)
  rounded(size, step)
  rounded(room, step)
  op(0x6b)
  set(delta)
  get(index)
  i32(a.offset)
  op(0x6a)
  rounded(room, step)
  op(0x6a)
  set(end)
  const last = mod.growth.at(-1)
  get(last.index)
  i32(a.offset)
  op(0x6a)
  rounded(last.room, last.step)
  op(0x6a)
  set(total)
  get(total)
  get(end)
  op(0x49)
  leaveIf(0)
  get(total)
  i32(mod.bytes + 15)
  op(0x4b)
  leaveIf(0)
  get(total)
  get(delta)
  op(0x6a)
  i32(mod.bytes + 15)
  op(0x4b)
  leaveIf(0)
  get(total)
  get(delta)
  op(0x6a)
  i32(65535)
  op(0x6a)
  i32(16)
  op(0x76)
  op(0x3f, 0, 0x6b)
  tee(pages)
  i32(0)
  op(0x4a, 0x04, 0x40)
  get(pages)
  op(0x40, 0)
  i32(-1)
  op(0x46)
  leaveIf(0)
  op(0x0b)
  get(delta)
  op(0x04, 0x40)
  if (entry !== last) {
    get(end)
    get(delta)
    op(0x6a)
    get(end)
    get(total)
    get(end)
    op(0x6b)
    op(0xfc, 0x0a, 0x00, 0x00)
    for (const after of mod.growth.slice(a.flex.index + 1)) {
      get(after.index)
      get(delta)
      op(0x6a)
      set(after.index)
    }
  }
  get(end)
  i32(0)
  get(delta)
  op(0xfc, 0x0b, 0x00)
  op(0x0b)
  get(size)
  set(room)
  i32(1)
  op(0x0f)
}
