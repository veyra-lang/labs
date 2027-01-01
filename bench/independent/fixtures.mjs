import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync as read } from 'node:fs'
import { join } from 'node:path'
import { names, suite } from './suite.mjs'

export const inputs = ['random', 'ramp', 'runs']
export const controls = ['zero', 'limits', 'alternating', 'second', ...inputs]
export const ids = ['veyra', 'checked', 'cpp', 'rust', 'js']
export const rounds = 40
export const warmup = 10
export const digest = data => createHash('sha256').update(data).digest('hex')
export const bytes = name => read(new URL(name, import.meta.url))
const inNames = ['a', 'e', 'x', 'y', 't']
const outNames = ['b', 'c', 'z']
const planeNames = [...inNames, ...outNames]
const n = 16384
const raw = view => Buffer.from(view.buffer, view.byteOffset, view.byteLength)
export const hashes = files => Object.fromEntries(files.map(file => [file, digest(bytes(file))]))
export const sources = () =>
  hashes([
    'protocol.md',
    'suite.vey',
    'suite.cpp',
    'suite.rs',
    'suite.mjs',
    'fixtures.mjs',
    'build.mjs',
    'run.mjs',
    'stats.mjs',
  ])

export function fixture(kind) {
  assert.ok(controls.includes(kind))
  let state = kind === 'random' ? 917021 : kind === 'runs' ? 632867 : 846741
  const take = () => {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    return state >>> 0
  }
  const { a, e, x, y, t } = suite().planes
  for (let i = 0; i < n;) {
    if (kind === 'zero') break
    if (kind === 'ramp') {
      a[i] = ((i % 257) - 128) * 127
      e[i] = (128 - ((i * 13) % 257)) * 127
      x[i] = (i % 256) / 8
      y[i] = ((i * 5) % 256) / 8
      t[i] = i & 255
      i++
    } else if (kind === 'limits' || kind === 'alternating') {
      const inverse = kind === 'alternating' && i & 1
      a[i] = inverse ? -16384 : 16383
      e[i] = inverse ? 16383 : -16384
      x[i] = inverse ? 0 : 32 - 2 ** -19
      y[i] = inverse ? 32 - 2 ** -19 : 0
      t[i] = kind === 'limits' ? 255 : [44, 34, 44, 92, 34, 34, 44, 0][i & 7]
      i++
    } else {
      const length = kind === 'runs' ? 1 + (take() >>> 27) : 1
      const end = Math.min(n, i + length)
      a.fill((take() >>> 17) - 16384, i, end)
      e.fill((take() >>> 17) - 16384, i, end)
      x.fill((take() >>> 8) / 524288, i, end)
      y.fill((take() >>> 8) / 524288, i, end)
      t.fill(take() >>> 24, i, end)
      i = end
    }
  }
  return { a, e, x, y, t }
}

export function engines(directory, record) {
  return ids.map(id => {
    const data = id === 'js' ? bytes('suite.mjs') : read(join(directory, id + '.wasm'))
    assert.equal(digest(data), record[id].sha256)
    assert.equal(data.length, record[id].bytes)
    if (id === 'js') return { id, ...suite() }
    const mod = new WebAssembly.Module(data)
    assert.deepEqual(WebAssembly.Module.imports(mod), [])
    const { exports: instance } = new WebAssembly.Instance(mod)
    const section = WebAssembly.Module.customSections(mod, 'veyra')[0]
    assert.equal(!!section, id === 'veyra' || id === 'checked')
    const layout = section && JSON.parse(new TextDecoder().decode(section))
    const planes = {}
    for (const [i, key] of planeNames.entries()) {
      const offset = layout ? layout.arrays.find(row => row.name === key).offset : instance.place(i)
      const view = key === 't' ? Uint8Array : 'xyz'.includes(key) ? Float32Array : Int32Array
      planes[key] = new view(instance.memory.buffer, offset, n)
      for (const other of Object.values(planes))
        if (other !== planes[key])
          assert.ok(
            other.byteOffset + other.byteLength <= offset ||
              offset + planes[key].byteLength <= other.byteOffset,
          )
    }
    const tasks = names.map((_, i) => instance['task' + i])
    assert.ok(tasks.every(t => typeof t === 'function'))
    return { id, planes, tasks }
  })
}

export function reset({ planes }, data) {
  for (const key of inNames) planes[key].set(data[key])
  // Poison every unused slot. In particular this distinguishes the last write
  // of a variable-length result from zero-filled memory.
  for (let i = 0; i < n; i++) {
    planes.b[i] = ~i
    planes.c[i] = i ^ 0x59599eac
    planes.z[i] = -i / 8
  }
}
function checkWords(input, planes) {
  for (let lag = 0; lag < 8; lag++) {
    let sum = 0n
    for (let i = 0; i < 2048; i++) sum += BigInt(input.a[i]) * BigInt(input.e[i + lag])
    assert.equal(planes.b[lag], Number(BigInt.asIntN(32, sum)))
    assert.equal(planes.c[lag], Number(sum >> 32n))
  }
}

export function check(all) {
  const records = []
  for (const kind of controls) {
    const data = fixture(kind)
    const fingerprint = digest(Buffer.concat(inNames.map(key => raw(data[key]))))
    const results = []
    for (const [i, name] of names.entries()) {
      for (const vm of all) reset(vm, data)
      let expected
      let output
      for (let call = 0; call < 2; call++) {
        for (const vm of all) {
          const value = vm.tasks[i]()
          const info = [name, kind, vm.id, call].join(' ')
          assert.ok(Number.isFinite(value), info)
          for (const key of inNames)
            assert.ok(raw(vm.planes[key]).equals(raw(data[key])), info + ' changed ' + key)
          const after = Buffer.concat(outNames.map(key => raw(vm.planes[key])))
          if (!output) {
            expected = value
            output = after
          }
          assert.equal(value, expected, info)
          if (!output.equals(after)) {
            const byte = output.findIndex((v, j) => v !== after[j])
            assert.fail(info + ' output byte ' + byte)
          }
          if (i === 8 && call === 0) checkWords(data, vm.planes)
        }
      }
      results.push({ value: expected, output: digest(output) })
    }
    records.push({ kind, input: fingerprint, results })
  }
  return records
}
