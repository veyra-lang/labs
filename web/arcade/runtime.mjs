// Browser and Node use the same compiled Veyra module. Rendering sees the
// typed view declared by the compiler. Transport only sends presentation state.
const wireFields = new Set(['player', 'fizz', 'event', 'collectible', 'banner', 'beacon'])
const counters = [
  'clock',
  'duration',
  'goal',
  'result',
  'wave',
  'nextWave',
  'scoreA',
  'scoreB',
  'carrier',
  'fuse',
  'charge',
  'vent',
  'active',
  'sequence',
  'winner',
  'population',
  'itemCount',
]
const magic = 0x46525a31
export function machine(bytes) {
  const wasm = bytes instanceof WebAssembly.Module ? bytes : new WebAssembly.Module(bytes)
  const info = JSON.parse(
    new TextDecoder().decode(WebAssembly.Module.customSections(wasm, 'veyra')[0]),
  )
  const e = new WebAssembly.Instance(wasm, { math: Math }).exports
  const a = {},
    s = {},
    memory = e.memory.buffer
  const wire = []
  for (const field of info.arrays) {
    const [table, column] = field.name.split('.')
    const Type =
      field.storage === 'byte' ? Uint8Array : field.ty === 'real' ? Float32Array : Int32Array
    const values = new Type(memory, field.offset, field.size)
    if (column) (a[table] ??= {})[column] = values
    else a[table] = values
    if (wireFields.has(table)) wire.push(new Uint8Array(memory, field.offset, field.bytes))
  }
  for (const { name, ty } of info.globals)
    if (e[name])
      Object.defineProperty(s, name, {
        get: () => (ty === 'bool' ? !!e[name].value : e[name].value),
      })
  const header = (counters.length + 2) * 4
  const bytesCount = header + wire.reduce((sum, row) => sum + row.byteLength, 0)
  function snapshot(round) {
    const data = new Uint8Array(bytesCount)
    const words = new Int32Array(data.buffer, 0, header / 4)
    words[0] = magic
    words[1] = round
    counters.forEach((name, i) => (words[i + 2] = s[name]))
    let at = header
    for (const row of wire) {
      data.set(row, at)
      at += row.length
    }
    return data
  }
  function apply(data, round) {
    if (data.length !== bytesCount) return false
    const copy = data.byteOffset % 4 === 0 ? data : data.slice()
    const words = new Int32Array(copy.buffer, copy.byteOffset, header / 4)
    if (
      words[0] !== magic ||
      words[1] !== round ||
      words[2] < s.clock ||
      words[17] !== s.population ||
      words[18] > 32
    )
      return false
    counters.forEach((name, i) => {
      e[name].value = words[i + 2]
    })
    let at = header
    for (const row of wire) {
      row.set(copy.subarray(at, at + row.length))
      at += row.length
    }
    return true
  }
  function packet(seq, input) {
    const n = e.packetOut(
      seq,
      input.forward,
      input.side,
      input.yaw,
      input.pitch,
      input.keys,
      input.gun,
    )
    return a.Stick_bytes.slice(0, n)
  }
  function accept(id, data) {
    if (!(data instanceof Uint8Array) || data.length !== a.Stick_bytes.length) return false
    a.Stick_bytes.set(data)
    return !!e.packetIn(id, data.length)
  }
  function start(o, arena) {
    if (o.boss === 1 && o.mode === 5) {
      if (!e.beginBottler(o.level, o.seconds, o.seed)) throw Error('Bottler initialization failed')
      return
    }
    if (o.map >= 4) loadArena(e, a, arena[o.map] ?? arena)
    if (!e.begin(o.map, o.mode, o.level, o.count, o.seconds, o.seed))
      throw Error('Map initialization failed')
  }
  return { e, a, s, start, packet, accept, snapshot, apply, bytesCount }
}

export function loadArena(e, a, arena) {
  if (!arena?.grid) throw Error('The bonus level is missing')
  const { nx, nz, cell, x0, z0, offsets, spans } = arena.grid
  if (
    !e.beginImport(nx, nz, cell, x0, z0) ||
    offsets.length !== nx * nz + 1 ||
    spans.length !== offsets[offsets.length - 1] * 2 ||
    spans.length > a.spans.length
  )
    throw Error('Unsupported map grid')
  a.offsets.set(offsets)
  a.spans.set(spans)
  if (!e.indexWorld()) throw Error('Unsupported map openings')
  for (const p of arena.spawns) e.addSpawn(...p)
  arena.sites.slice(0, 5).forEach((p, i) => e.setSite(i, ...p))
  e.setSite(5, ...(arena.bombSite ?? arena.sites[3]))
  for (const [x, y, z, dx = 0, dy = 14, dz = 0] of arena.pads ?? []) e.pad(x, y, z, dx, dy, dz)
  for (const p of arena.ladders ?? []) e.ladder(...p)
  for (const p of arena.links ?? []) e.connect(...p)
  for (const p of arena.pickups ?? []) e.pickup(...p)
}

export async function allArenas(readArena) {
  const [a, b] = await Promise.all([readArena(4), readArena(5)])
  return { 4: a, 5: b, identity: a.identity + '-' + b.identity + '-tap1' }
}
export function options(input = {}, maxMap = 5) {
  const int = (k, min, max, d) =>
    Number.isInteger(input[k]) ? Math.min(max, Math.max(min, input[k])) : d
  const boss = input.mode === 5 && input.boss === 1
  return {
    ...(boss ? { boss: 1 } : {}),
    map: boss ? 0 : int('map', 0, maxMap, 0),
    mode: int('mode', 0, 7, 0),
    level: int('level', 0, 2, 0),
    count: boss ? 2 : int('count', 2, 12, 6),
    seconds: int('seconds', 60, 480, 150),
    seed: int('seed', 1, 2147483640, 713),
  }
}
export function equipment(input = {}) {
  const skin = Number.isInteger(input.skin) && input.skin >= 0 && input.skin < 10 ? input.skin : 0
  const gun = Number.isInteger(input.gun) && input.gun >= 0 && input.gun < 6 ? input.gun : 0
  return { skin, gun, team: input.team === 0 || input.team === 1 ? input.team : -1 }
}
