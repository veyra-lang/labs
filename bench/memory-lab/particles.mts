// The TypeScript implementation and both Wasm targets run in fresh Node
// processes with one common line protocol. Only GC checkpoints call gc().
import { readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'

const LIMIT = 1048600
const [mode, kind, filename] = process.argv.slice(2)
const fixed = mode === 'fixed'
const empty = new Int32Array(0)
let pool: Int32Array = empty
let used = 0,
  requests = 0,
  resizes = 0,
  retired = 0,
  bytes = 0

function acquire(n: number) {
  if (n <= pool.length) return
  const room = Math.min(LIMIT, Math.max(n, pool.length * 2, 8))
  const larger = new Int32Array(room)
  if (pool.length) {
    larger.set(pool.subarray(0, used))
    retired++
  }
  pool = larger
  requests++
  bytes += pool.byteLength
}
function emit(amount: number, first: number, lifetime: number) {
  if (amount < 0 || amount > (LIMIT - used) / 8 || lifetime < 1) return 0
  acquire(used + 8 * amount)
  for (let i = 0; i < amount; i++) {
    const id = first + i
    pool[used++] = id
    pool[used++] = (id * 197 + 31) & 65535
    pool[used++] = (id * 113 + 8191) & 65535
    pool[used++] = ((id * 43) & 1023) - 512
    pool[used++] = ((id * 61) & 1023) - 512
    pool[used++] = lifetime
    pool[used++] = (id * 17 + 97) & 4095
    pool[used++] = (id * 131 + 171) & 65535
  }
  return 1
}
function advance(wind: number, gravity: number, tick: number) {
  let j = 0
  for (let k = 0; k < used; k += 8) {
    const ttl = pool[k + 5] - 1
    if (ttl <= 0) continue
    const id = pool[k]
    const vx = pool[k + 3] + wind + ((id + tick) & 3) - 1
    let vy = pool[k + 4] - gravity
    const x = (pool[k + 1] + vx) & 65535
    let y = pool[k + 2] + vy
    if (y < 0) {
      y = -y
      vy = Math.trunc((-vy * 3) / 4)
    }
    if (y > 65535) {
      y = 131070 - y
      vy = -Math.trunc((vy * 3) / 4)
    }
    const energy = (pool[k + 6] + (x & 63) + (y & 31)) & 4095
    const colour = (pool[k + 7] + energy + tick) & 65535
    pool[j++] = id
    pool[j++] = x
    pool[j++] = y
    pool[j++] = vx
    pool[j++] = vy
    pool[j++] = ttl
    pool[j++] = energy
    pool[j++] = colour
  }
  used = j
}
function fingerprint() {
  let hash = 16568
  for (let i = 0; i < used; i++) hash = (Math.imul(hash, 33) ^ pool[i]) & 2147483647
  return hash
}
function typed(op: number, a: number, b: number, c: number) {
  if (op === 1 && fixed) acquire(LIMIT)
  if (op === 2) return emit(a, b, c)
  if (op === 3) advance(a, b, c)
  if (op === 4) used = 0
  if (op === 5 || op === 7) {
    used = 0
    if (op === 5 && fixed) pool.fill(0)
    else {
      if (pool.length) retired++
      pool = empty
    }
  }
  return 1
}

type Kernel = Record<string, (...args: number[]) => number> & { memory: WebAssembly.Memory }
const module = kind === 'typescript' ? null : new WebAssembly.Module(readFileSync(filename))
let vm: Kernel | null = null
function instantiate() {
  if (!module) throw Error('Missing module')
  vm = new WebAssembly.Instance(module, {}).exports as unknown as Kernel
}
function rust(op: number, a: number, b: number, c: number) {
  if (op === 0) return 1
  if (op === 1) instantiate()
  if (!vm) throw Error('Missing Rust instance')
  const ok = vm.pool_op(op, a, b, c)
  requests = vm.pool_alloc()
  resizes = vm.pool_resize()
  retired = vm.pool_free()
  bytes = vm.pool_requested()
  if (op === 5 && !fixed) {
    instantiate()
    if (vm.pool_op(1, 0, 0, 0) !== 1) throw Error('Cannot restart Rust instance')
  }
  if (op === 7) vm = null
  return ok
}
function veyra(op: number, a: number, b: number, c: number) {
  // Wasm exposes pages rather than a native heap allocator. Allocation
  // counters are unavailable. The parent records page deltas separately.
  requests = resizes = retired = bytes = -1
  if (op === 0) return 1
  if (op === 1) instantiate()
  if (!vm) throw Error('Missing Veyra instance')
  if (op === 2) return vm.emit(a, b, c)
  if (op === 3) vm.advance(a, b, c)
  if (op === 4) vm.clearPool()
  if (op === 5) {
    if (fixed) {
      vm.clearPool()
      new Uint8Array(vm.memory.buffer).fill(0)
    } else instantiate()
  }
  if (op === 7) vm = null
  return 1
}
const input = createInterface({ input: process.stdin, crlfDelay: Infinity })
input.on('line', line => {
  const [op, a, b, c] = line.split(' ').map(Number)
  requests = resizes = retired = bytes = 0
  if (op === 6) {
    if (!globalThis.gc) throw Error('Use node --expose-gc')
    globalThis.gc()
  }
  const ok =
    kind === 'typescript'
      ? typed(op, a, b, c)
      : kind === 'rust'
        ? rust(op, a, b, c)
        : veyra(op, a, b, c)
  const memory = vm?.memory.buffer.byteLength ?? (module ? 0 : -1)
  const live = vm ? (kind === 'rust' ? vm.pool_live() : vm.countLive()) : used / 8
  const capacity = vm ? (kind === 'rust' ? vm.pool_capacity() : vm.capacity()) : pool.length
  const hash = vm ? (kind === 'rust' ? vm.pool_fingerprint() : vm.fingerprint()) : fingerprint()
  const stats = process.memoryUsage()
  process.stdout.write(
    [
      ok,
      live,
      capacity,
      hash,
      requests,
      resizes,
      retired,
      bytes,
      memory,
      stats.heapUsed,
      stats.heapTotal,
      stats.arrayBuffers,
      stats.external,
    ].join(' ') + '\n',
  )
})
