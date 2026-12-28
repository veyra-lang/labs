import { test } from 'node:test'
import assert from 'node:assert/strict'
import { terms, describe, references } from '../src/reference.mjs'
import { guide } from '../src/guide.mjs'
import { projectInfo, documentInfo, completions } from '../src/language-service.mjs'
import { load, compile } from '../src/index.mjs'
import { volumeMembers, volumeMethods } from '../src/volume.mjs'
import { veyraCode } from '../web/lab/highlight.mjs'

test('local variable names do not acquire a misleading operation card', () => {
  const text = `mask flags[3]
list queue:int[] limit 160
pub fn main(limit: int=2)->int{
 let count=count(flags)
 for index in 0..limit { queue.push(index) }
 return count+queue.len
}`
  assert.equal(load(text).call('main'), 2)
  const map = references(text)
  const help = word => [...map.values()].filter(info => info.token === word).map(info => info.key)
  assert.deepEqual(help('limit'), ['limit'])
  assert.deepEqual(help('count'), ['count'])
  assert.deepEqual(help('index'), [])
  assert.deepEqual(help('push'), ['seq.push'])
  assert.equal(map.get(text.indexOf('count(flags)')).key, 'count')
  assert.equal(map.has(text.indexOf('count=')), false)
  assert.equal((veyraCode(text).match(/data-v="count"/g) ?? []).length, 1)
  assert.equal(documentInfo(text).hover({ line: 2, character: 13 }), 'parameter limit: int')
  assert.match(documentInfo(text).hover({ line: 3, character: 14 }), /mask/)
})

test('a network only supplies meanings for its own argument labels', () => {
  const text = `net Pilot[1]{1 linear}
fn scale(rate:real)->real=rate
pub fn main()->real{
 Pilot.train(rate:0.1)
 return scale(rate:1.0)
}`
  assert.equal(load(text).call('main'), 1)
  const map = references(text)
  assert.equal(map.get(text.indexOf('rate:0')).key, 'net.rate')
  assert.equal(map.has(text.indexOf('rate:1')), false)
  assert.equal(map.has(text.indexOf('rate:real')), false)
  assert.equal(map.get(text.indexOf('linear')).key, 'linear')
})

test('material IDs, packet payloads and field properties have their own context', () => {
  const text = `packet Move[17]{limit:int, value:real}
world Sea[4,4,4] chunk 4 {air,reef}
field boats[3]{reach:real}
pub fn main()->real{
 let n = Move.pack(7,2.0)
 Move.unpack(n)
 each boat in boats{boat.reach=Move.value}
 return boats[0].reach+real(Sea.reef)
}`
  assert.equal(load(text).call('main'), 3)
  const map = references(text)
  assert.equal(map.get(text.indexOf('limit')).key, 'packet.field')
  assert.equal(map.get(text.lastIndexOf('value')).context, 'Move.value · real')
  assert.equal(map.get(text.lastIndexOf('reef')).context, 'Sea.reef · 1')
  for (const entry of text.matchAll(/reach/g))
    assert.equal(map.get(entry.index).key, 'field.column')
})

test('linked document hovers resolve members declared in earlier files', () => {
  const docs = projectInfo([
    { name: 'terrain.vey', source: 'volume Cave[12,12,12] chunk 4 {air,rock}' },
    { name: 'scene.vey', source: 'pub fn main()->int{Cave.clear() return Cave.material(2,2,2)}' },
  ])
  const scene = docs.get('scene.vey')
  assert.deepEqual(scene.diagnostics, [])
  assert.match(scene.hover({ line: 0, character: 25 }), /Empty the volume/)
  assert.match(scene.hover({ line: 0, character: 46 }), /palette ID/)
  for (const member of [...volumeMembers, ...volumeMethods])
    assert.ok(terms['volume.' + member], member)
  for (const member of ['chunkX', 'filled', 'nx', 'nz', 'hitX', 'hitY', 'hitZ', 'distance'])
    assert.ok(terms['world.' + member], member)
})

test('help distinguishes type aliases, literal suffixes and explicit conversions', () => {
  for (const [alias, type] of [
    ['i32', 'int'],
    ['f32', 'real'],
    ['f64', 'double'],
  ]) {
    const card = guide(alias)
    assert.ok(card.meaning.includes(type + '(x)'))
    assert.equal(load('pub fn main()->' + alias + '=' + type + '(3)').call('main'), 3)
    assert.throws(() => compile('pub fn main()->' + alias + '=' + alias + '(3)'), /Unknown name/)
  }
  for (const item of completions.filter(item => !item.insertText)) {
    assert.equal(item.detail, terms[item.label].meaning)
  }
  for (const name of ['limit', 'samples', 'matmul', 'attention', 'argmax', 'tau', 'chunk'])
    assert.ok(completions.some(item => item.label === name))
})

test('the offline guide accepts public operation names and disambiguates a bare method', () => {
  assert.equal(guide('net.train').key, 'net.train')
  assert.equal(guide('train').key, 'net.train')
  assert.equal(guide('plot').key, 'view.plot')
  assert.equal(guide('list.push').meaning, guide('seq.push').meaning)
  assert.equal(guide('ring.shift').meaning, guide('seq.shift').meaning)
  assert.equal(guide('text.append').meaning, guide('seq.append').meaning)
  assert.equal(describe('list.shift'), undefined)
  assert.equal(describe('text.push'), undefined)
  assert.equal(describe('ring.append'), undefined)
  assert.throws(() => guide('clear'), /seq.clear.*volume.clear/)
  const code = guide('packet').examples.packet
  const vm = load(code, { tests: true })
  assert.ok(code.includes('Move.pack('))
  assert.ok(!code.includes('Move_pack'))
  assert.equal(vm.call('encode'), 19)
  for (const test of vm.manifest.tests) vm.call(test.name)
})
