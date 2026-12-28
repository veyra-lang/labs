import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { compile, instantiate } from '../src/index.mjs'
import { voyageSummary, ringGoal } from '../gallery/islands/wind-roads.mjs'
import { leg, writeVoyage, readVoyage } from '../gallery/islands/voyage-log.mjs'
import { route, pilot, finishLeg } from '../tools/lib/voyage.mjs'

const source = compile(read('gallery/islands/sim.vey', 'utf8'))
const ru = r => r,
  en = (r, e) => e
const readout = (vm, tr) => voyageSummary(name => vm.exports[name].value, tr)

test('Skyloam: pause and restored flights include progress before the next landing', () => {
  const vm = instantiate(source),
    copy = instantiate(source)
  const e = vm.exports,
    landed = []
  e.beginVoyage(902)
  for (let stage = 0; stage < 3; stage++) {
    assert.match(readout(vm, ru), new RegExp('^' + stage * 3 + ' из 9 колец'))
    route(vm)
    assert.equal(e.launch(), 1)
    for (let i = 0; i < 2000 && e.collected.value < 2; i++) pilot(vm)
    assert.equal(e.voyage.value, 2)
    assert.equal(e.collected.value, 2)
    const n = stage * 3 + 2
    const time = (e.journeyTime.value + e.flightTime.value).toFixed(2)
    assert.equal(readout(vm, en), n + ' of 9 rings   ·   ' + time + ' s   ·   Rewound 0.0 s')
    assert.equal(readout(vm, ru), n + ' из 9 колец   ·   ' + time + ' с   ·   Перемотка 0.0 с')
    readVoyage(copy, writeVoyage(vm, landed))
    assert.equal(readout(copy, ru), readout(vm, ru))
    assert.equal(copy.exports.pullBack(), 1)
    assert.match(readout(copy, ru), new RegExp('^' + (n - 1) + ' из 9 колец'))
    finishLeg(vm)
    const done = readout(vm, en)
    assert.equal(
      done,
      n + 1 + ' of 9 rings   ·   ' + e.journeyTime.value.toFixed(2) + ' s   ·   Rewound 0.0 s',
    )
    landed.push(leg(vm))
    e.unload()
    assert.equal(readout(vm, en), done)
  }
  assert.equal(e.voyage.value, 5)
  readVoyage(copy, writeVoyage(vm, landed))
  assert.equal(readout(copy, en), readout(vm, en))
})

test('Skyloam: the ring total and minimum are separate even after exceeding the target', () => {
  assert.equal(ringGoal(3, 1, ru), 'Кольца 3/3 · нужно 1')
  assert.equal(ringGoal(2, 2, en), 'Rings 2/3 · need 2')
})
