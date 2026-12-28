import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { load, compile, prepareCompute } from '../src/index.mjs'

test('dual target, generated WGSL and explicit CPU path with tail', async () => {
  for (const simd of [false, true]) {
    const v = load(read('examples/compute.vey', 'utf8'), { simd })
    const meta = v.manifest.compute[0]
    assert.equal(meta.kind, 'each')
    assert.deepEqual(meta.groups, [513, 1, 1])
    assert.match(meta.wgsl, /workgroup_size\(128\)/)
    const runner = await prepareCompute(v, 'advance', { backend: 'wasm' })
    assert.equal(runner.backend, 'wasm')
    await runner.repeat(100)
    assert.equal(v.arrays['star.y'][0], v.arrays['star.y'].at(-1))
    assert.ok(v.arrays['star.y'][0] > 0.7)
    await assert.rejects(runner.repeat(0))
    await assert.rejects(runner.run(NaN))
    runner.dispose()
    await assert.rejects(runner.run(1))
  }
})
test('matrix kernel layout, auto fallback and dependency checks', async () => {
  const v = load('tensor a[13,3] tensor b[3,17] tensor c[13,17] kernel fn mul(){matmul(a,b,c)}')
  v.arrays.a.fill(2)
  v.arrays.b.fill(0.25)
  const k = await prepareCompute(v, 'mul', { backend: 'auto' })
  await k.run()
  assert.deepEqual(v.manifest.compute[0].groups, [3, 2, 1])
  assert.ok(v.arrays.c.every(x => x === 1.5))
  k.dispose()
  const rejected = [
    'state x=0 kernel fn f(){x+=1}',
    'field a[16]{z:real} kernel fn f(){each p in a {p.z=a[0].z+1}}',
    'field a[16]{z:real} buffer b:real[14] kernel fn f(){each p in a {p.z=b[p.index]}}',
  ]
  for (const prog of rejected) assert.throws(() => compile(prog), SyntaxError)
  const v2 = load(rejected.at(-1).replace('kernel ', 'pub '))
  assert.throws(() => v2.call('f'), WebAssembly.RuntimeError)
})

test('a prepared runner uploads and downloads current columns after unrelated collection growth', async t => {
  // A transfer-only test double makes detachment checks available on hosts
  // without WebGPU. tools/gpu-check.mjs repeats the sequence on a real device.
  for (const [key, value] of [
    ['GPUBufferUsage', { STORAGE: 1, COPY_DST: 2, COPY_SRC: 4, MAP_READ: 8 }],
    ['GPUMapMode', { READ: 1 }],
  ]) {
    if (key in globalThis) continue
    globalThis[key] = value
    t.after(() => delete globalThis[key])
  }
  const created = [],
    uploads = []
  const device = {
    limits: { maxStorageBufferBindingSize: 64, maxBufferSize: 64 },
    createBuffer({ size }) {
      const buffer = new ArrayBuffer(size)
      const ref = {
        buffer,
        size,
        destroyed: false,
        destroy() {
          this.destroyed = true
        },
        mapAsync: async () => {},
        getMappedRange: () => buffer,
        unmap() {},
      }
      created.push(ref)
      return ref
    },
    createShaderModule: () => ({}),
    createComputePipelineAsync: async () => ({ getBindGroupLayout: () => ({}) }),
    createBindGroup: ({ entries }) => entries[0].resource.buffer,
    queue: {
      writeBuffer(target, offset, values) {
        uploads.push([...values])
        new Uint8Array(target.buffer, offset, values.byteLength).set(
          new Uint8Array(values.buffer, values.byteOffset, values.byteLength),
        )
      },
      submit() {},
    },
    createCommandEncoder() {
      return {
        beginComputePass() {
          let memory
          return {
            setPipeline() {},
            setBindGroup(_index, group) {
              memory = group.buffer
            },
            dispatchWorkgroups() {
              const cells = new Float32Array(memory, 16, 4)
              for (let i = 0; i < cells.length; i++) cells[i]++
            },
            end() {},
          }
        },
        copyBufferToBuffer(from, off, dst, at, bytes) {
          new Uint8Array(dst.buffer, at, bytes).set(new Uint8Array(from.buffer, off, bytes))
        },
        finish() {
          return {}
        },
      }
    },
  }
  const vm = load(`buffer prefix: int[4]
list entries: int[] limit 100000
field points[4] {x:real}
kernel fn step(){each p in points {p.x+=1.0}}
pub fn expand(n:int)->bool=entries.reserve(n)`)
  assert.equal(vm.call('expand', 20000), true)
  const k = await prepareCompute(vm, 'step', { backend: 'webgpu', device })
  assert.equal(k.backend, 'webgpu')
  assert.deepEqual(
    created.map(b => b.size),
    [32, 16],
  )
  const prior = vm.arrays['points.x']
  await k.run()
  assert.deepEqual([...prior], [1, 1, 1, 1])
  assert.equal(vm.call('expand', 100000), true)
  assert.equal(prior.length, 0)
  vm.arrays['points.x'].set([2, 4, 6, 8])
  await k.run()
  assert.deepEqual(uploads, [
    [0, 0, 0, 0],
    [2, 4, 6, 8],
  ])
  assert.deepEqual([...vm.arrays['points.x']], [3, 5, 7, 9])
  k.dispose()
  assert.ok(created.every(b => b.destroyed))
})
