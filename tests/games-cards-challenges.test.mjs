import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync as read } from 'node:fs'
import { compile, instantiate } from '../src/index.mjs'
import {
  Campaign,
  compareCampaigns,
  courtBytes,
  courtLimit,
  courtProgram,
  readCampaign,
} from '../gallery/cards/record.mjs'
import { solution } from './games-cards-player.mjs'

const source = read(new URL('../gallery/cards/sim.vey', import.meta.url), 'utf8')
const module = compile(source)
const scalar = compile(source, { optimize: false, simd: false })
const newCourt = () => new Campaign(instantiate(module))

test('Every numbered challenge has a legal victory replayed through the scalar compiler', () => {
  const player = instantiate(module),
    court = newCourt(),
    other = new Campaign(instantiate(scalar))
  const openings = new Set(),
    laws = new Set(),
    wins = new Set(),
    tapes = new Set()
  for (let n = 1; n <= 1000; n++) {
    const choices = solution(player, n)
    assert(choices, 'No path found in challenge ' + n)
    court.start(n)
    other.start(n)
    const start = court.result()
    assert(!start.hand.includes(5))
    laws.add(start.edict)
    openings.add([start.edict, ...start.hand.toSorted(), start.intent, start.power].join())
    const turns = []
    for (const choice of choices) {
      const current = court.result()
      if (current.points === 3) {
        assert.equal(new Set(current.hand).size, 4)
        assert(current.hand.includes(3) || current.hand.includes(0))
        if (current.act === 2 && current.roundNo === 1) assert(current.hand.includes(5))
        turns.push([current.act, current.roundNo, ...current.hand, current.intent, current.power])
      }
      court.act(...choice)
      other.act(...choice)
    }
    const result = court.capture()
    assert.equal(result.result.outcome, 2)
    assert.equal(result.result.act, 2)
    assert.equal(result.result.foe, 0)
    assert(result.result.hp > 0)
    assert.deepEqual(result, other.capture())
    assert.deepEqual(readCampaign(court.vm, JSON.stringify(result)), result)
    wins.add(result.result.turns)
    tapes.add(JSON.stringify(turns))
  }
  assert.equal(laws.size, 3)
  assert(openings.size >= 65)
  assert(wins.size >= 4)
  assert.equal(tapes.size, 1000)
})

test('Extra time in an earlier audience does not shift later hands or plans', () => {
  const player = instantiate(module),
    a = newCourt(),
    b = newCourt()
  const choices = solution(player, 2)
  a.start(2)
  b.start(2)
  const victory = choices.findIndex(v => v[0] === 'seal') - 1
  assert(victory > 0)
  for (const move of choices.slice(0, victory)) {
    a.act(...move)
    b.act(...move)
  }
  const last = choices[victory]
  a.act(...last)
  assert.equal(a.e.outcome.value, 1)
  b.act('finish')
  while (b.e.outcome.value === 0 && b.e.turns.value < 9) {
    for (const id of [3, 0, 4]) {
      const i = b.vm.arrays.hand.indexOf(id)
      if (i >= 0 && b.e.reason(i) === 0) b.act('play', i, id)
    }
    if (!b.e.outcome.value) b.act('finish')
  }
  assert.equal(b.e.outcome.value, 1)
  assert.notEqual(a.e.turns.value, b.e.turns.value)
  a.act('seal', 3, 1)
  b.act('seal', 3, 1)
  for (let round = 0; round < 2; round++) {
    for (const key of ['hand', 'intent', 'power', 'seed', 'draws', 'rival'])
      assert.deepEqual(a.result()[key], b.result()[key])
    a.act('finish')
    b.act('finish')
  }
})

test('A rewind restores three random streams, a failed import keeps the active run and history', () => {
  const play = newCourt()
  play.start(137)
  play.act('finish')
  const before = play.capture()
  play.act('finish')
  const after = play.capture()
  assert(play.undo())
  assert.deepEqual(play.capture(), before)
  play.act('finish')
  assert.deepEqual(play.capture(), after)
  for (const change of [
    p => p.commands.unshift(['play', -1, 2]),
    p => p.commands.unshift(['play', 0, 4]),
    p => p.commands.unshift(['edict', 0, 3]),
    p => p.commands.unshift(['finish', true]),
    p => p.commands.unshift(['seal', 3, 0]),
    p => p.commands.push(new Array(4)),
    p => p.commands.push(null),
    p => p.commands.push(['<script>']),
    p => (p.trial = 0),
    p => (p.trial = 1001),
    p => (p.trial = 83.5),
    p => (p.actor = 'unverified'),
    p => p.result.hp++,
    p => p.result.hand.reverse(),
    p => p.result.rival++,
    p => (p.result.outcome = 2),
    p => (p.commands = Array(courtLimit + 1).fill(['finish'])),
  ]) {
    const altered = structuredClone(after)
    change(altered)
    assert.throws(() => play.restore(JSON.stringify(altered)))
    assert.deepEqual(play.capture(), after)
  }
  assert.throws(() => play.restore(' '.repeat(courtBytes + 1)))
  assert(play.undo())
  assert.deepEqual(play.capture(), before)
  play.restore(JSON.stringify(after))
  assert.deepEqual(play.capture(), after)
  assert(play.undo())
  assert.deepEqual(play.capture(), before)
  play.start()
  assert.deepEqual(play.capture(), newCourt().capture())
})

test('An imported result cannot introduce a move after the crown. The exported Veyra checks the observed end state', () => {
  const play = newCourt(),
    player = instantiate(module)
  play.start(83)
  for (const choice of solution(player, 83)) play.act(...choice)
  const now = play.capture()
  const altered = structuredClone(now)
  altered.commands.push(['finish'])
  assert.throws(() => readCampaign(play.vm, JSON.stringify(altered)))
  const program = courtProgram(source, now)
  for (const optimize of [true, false]) {
    const artifact = compile(program, { tests: true, optimize })
    const t = artifact.manifest.tests.at(-1)
    assert.equal(t.title, 'recorded audience and final hand')
    const vm = instantiate(artifact)
    vm.call(t.name)
    assert.equal(vm.exports.courtReplay(), now.result.hp)
  }
  now.result.hp--
  const changed = compile(courtProgram(source, now), { tests: true })
  assert.throws(() => instantiate(changed).call(changed.manifest.tests.at(-1).name))
})

test('A court comparison uses the same challenge, first different choice, turns then health', () => {
  const a = newCourt(),
    other = newCourt(),
    player = instantiate(module)
  a.start(1)
  other.start(1)
  for (const choice of solution(player, 1)) a.act(...choice)
  const win = a.capture()
  assert.deepEqual(compareCampaigns(win, win), { first: -1, rank: 0 })
  assert.equal(compareCampaigns(win, other.capture()).rank, null)
  other.start(2)
  assert.equal(compareCampaigns(win, other.capture()), null)
  const rival = structuredClone(win)
  rival.commands.splice(3, 1)
  rival.result.turns++
  assert.deepEqual(compareCampaigns(win, rival), { first: 3, rank: 1 })
  rival.result.turns--
  rival.result.hp++
  assert.deepEqual(compareCampaigns(win, rival), { first: 3, rank: -1 })
})
