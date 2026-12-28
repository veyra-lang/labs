import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { compile, instantiate } from '../src/index.mjs'

const source = read(new URL('../gallery/stack/sim.vey', import.meta.url), 'utf8')
const module = compile(source)
const W = 720,
  H = 405,
  N = W * H * 4
const DX = [0, -1, 4, -4, 1, 6, -2, 3],
  DY = [0, 2, -2, 5, 1, -3, 4, 0]
const clip = (n, size) => Math.max(0, Math.min(size - 1, n))
function example(grain = 23) {
  const vm = instantiate(module),
    e = vm.exports,
    a = vm.arrays
  for (let j = 0; j < a.reference.length; j++)
    a.reference[j] = ((j * 67) ^ (j >> 4) ^ (Math.floor(j / 2880) * 13)) & 255
  e.synth(grain)
  e.register(8, 0)
  return vm
}
test('registration recovers all known shifts at low, medium and high grain', () => {
  const artifact = compile(source, { tests: true })
  for (const entry of artifact.manifest.tests) instantiate(artifact).call(entry.name)
  for (const grain of [5, 23, 44]) {
    const { exports: e, arrays: a } = example(grain)
    assert.deepEqual([...a['move.dx']], DX)
    assert.deepEqual([...a['move.dy']], DY)
    for (const frame of [0, 4, 7]) {
      e.anchor.value = frame
      e.stack(8, 1)
      assert.ok(e.rms.value < e.rawRms.value * 0.45)
      assert.ok(e.backgroundRms.value < e.rawBackgroundRms.value * 0.45)
      assert.equal(e.rawSubjectRms.value, e.subjectRms.value)
      assert.ok(e.marked.value > 2000 && e.cleaned.value > 10000)
    }
  }
})

test('the clean reference, subject, raw and fused errors follow the chosen exposure even with alignment off', () => {
  const { exports: e, arrays: a } = example()
  for (const anchor of [1, 6]) {
    e.anchor.value = anchor
    for (const aligned of [0, 1]) {
      e.stack(8, aligned)
      let total = 0,
        raw = 0,
        subject = 0,
        rawSubject = 0,
        area = 0
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const p = y * W + x,
            j = 4 * p
          const src = 4 * (clip(y - DY[anchor], H) * W + clip(x - DX[anchor], W))
          area += a.subject[p]
          for (let k = 0; k < 3; k++) {
            const target = a.truth[j + k]
            if (!a.subject[p])
              assert.equal(target, Math.floor((a.reference[src + k] * 209) / 255) + 23)
            const aa = (a.shots[anchor * N + j + k] - target) ** 2
            const bb = (a.composite[j + k] - target) ** 2
            total += bb
            raw += aa
            if (a.subject[p]) {
              subject += bb
              rawSubject += aa
            }
          }
        }
      const rms = (s, n) => Math.fround(Math.sqrt(s / (3 * n)))
      assert.equal(e.foreground.value, area)
      assert.equal(e.rms.value, rms(total, W * H))
      assert.equal(e.rawRms.value, rms(raw, W * H))
      assert.equal(e.subjectRms.value, rms(subject, area))
      assert.equal(e.rawSubjectRms.value, rms(rawSubject, area))
      assert.equal(e.backgroundRms.value, rms(total - subject, W * H - area))
      assert.equal(e.rawBackgroundRms.value, rms(raw - rawSubject, W * H - area))
      assert.equal(a.subject[e.balloonY(anchor) * W + e.balloonX(anchor)], 1)
      assert.equal(a.subject[e.balloonY(4) * W + e.balloonX(4)], 0)
    }
  }
})

test('every motion pixel is copied from the anchor and every other pixel averages only matching in-bounds donors', () => {
  const { exports: e, arrays: a } = example()
  const anchor = 4
  e.anchor.value = anchor
  e.freeze.value = 0
  e.stack(8, 1)
  const before = e.rms.value,
    blur = e.subjectRms.value
  e.freeze.value = 1
  e.stack(8, 1)
  assert.ok(e.rms.value < before * 0.7)
  assert.ok(e.subjectRms.value < blur * 0.2)
  let marked = 0,
    filtered = 0
  const sums = [0, 0, 0]
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x,
        j = p * 4
      const skip = a.rejected[Math.floor(y / 3) * (W / 3) + Math.floor(x / 3)]
      const flag = a.matte[j]
      assert.equal(skip & (1 << anchor), 0)
      assert.equal(a.matte[j + 1], flag)
      assert.equal(a.matte[j + 2], flag)
      assert.equal(a.matte[j + 3], 255)
      if (flag) {
        marked++
        assert.equal(flag, 255)
        for (let k = 0; k < 3; k++) assert.equal(a.composite[j + k], a.shots[anchor * N + j + k])
      } else {
        if (skip) filtered++
        let count = 0
        sums.fill(0)
        for (let i = 0; i < 8; i++) {
          if (skip & (1 << i)) continue
          const u = x + DX[i] - DX[anchor],
            v = y + DY[i] - DY[anchor]
          if (u < 0 || u >= W || v < 0 || v >= H) continue
          count++
          for (let k = 0; k < 3; k++) sums[k] += a.shots[N * i + 4 * (v * W + u) + k]
        }
        assert.ok(count >= 1)
        for (let k = 0; k < 3; k++)
          assert.equal(a.composite[j + k], Math.floor((sums[k] + count / 2) / count))
      }
    }
  assert.equal(e.marked.value, marked)
  assert.equal(e.cleaned.value, filtered)
})

test('frame count always includes a later selected anchor, local bursts report no invented error', () => {
  const { exports: e, arrays: a } = example()
  e.anchor.value = 7
  e.stack(3, 1)
  assert.deepEqual([...a.included], [1, 1, 0, 0, 0, 0, 0, 1])
  e.stack(1, 1)
  assert.equal(e.marked.value, 0)
  assert.equal(e.rawRms.value, e.rms.value)
  assert.deepEqual(a.composite, a.shots.subarray(7 * N, 8 * N))
  e.register(3, 1)
  e.stack(8, 1)
  assert.equal(e.anchor.value, 2)
  assert.equal(e.used.value, 3)
  for (const k of [
    'rms',
    'rawRms',
    'backgroundRms',
    'rawBackgroundRms',
    'subjectRms',
    'rawSubjectRms',
  ])
    assert.equal(e[k].value, -1)
})
