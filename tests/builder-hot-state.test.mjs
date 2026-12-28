import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync as write, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { veyraModule } from '../packages/build/lib/veyra.mjs'

// Import the actual development output with a minimal handoff between two
// ESM revisions. Browser integration exercises the real hot client as well.
async function session(t) {
  const root = mkdtempSync(join(tmpdir(), 'veyra-hot-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const file = name => join(root, name)
  write(
    file('page.mjs'),
    `
 export const hot={
    reloads:[],data:{},
    invalidate(reason){this.reloads.push(reason)},
    dispose(fn){this.save=fn}
 }
 `,
  )
  const { hot } = await import(pathToFileURL(file('page.mjs')))
  let revision = 0
  return {
    hot,
    async update(source) {
      const code = await veyraModule(source, 'state.vey', true)
      hot.save?.(hot.data)
      const path = file(++revision + '.mjs')
      write(path, "import {hot} from './page.mjs'\nimport.meta.hot=hot\n" + code)
      return import(pathToFileURL(path))
    },
  }
}

test('replacing a module restores growing storage, preserves both neighbours and updates decimal literals', async t => {
  const { update, hot } = await session(t)
  const initial = `
   big total[20]=5n
   buffer mark:int[2]
   list cart:int[] limit 100000
   text label[] limit 128
   pub fn tick()->int {
     label.append("x")
     cart.reserve(25000)
     cart.push(3)
     total += 111n
     mark[1] += 1
     return cart.len
   }
   pub fn check()->bool=total==338n && cart.len==2 && cart[0]==3 && cart[1]==7 &&
     label.equals("xx") && mark[1]==2
 `
  const first = await update(initial)
  const start = first.default.memory.buffer.byteLength
  assert.equal(first.tick(), 1)
  assert.ok(first.default.memory.buffer.byteLength > start)
  const current = await update(initial.replace('push(3)', 'push(7)').replace('111n', '222n'))
  assert.equal(current.default.memory.buffer.byteLength, first.default.memory.buffer.byteLength)
  assert.equal(current.tick(), 2)
  assert.equal(current.check(), 1)
  assert.equal(current.create().tick(), 1)
  assert.deepEqual(hot.reloads, [])
  assert.equal(hot.data.state, undefined)
})

test('changing a seed keeps the sequence but changing its algorithm reloads', async t => {
  const { update, hot } = await session(t)
  const source = 'rng dice=42 pub fn draw()->int=dice.next()'
  const a = await update(source)
  const reference = a.create()
  assert.equal(a.draw(), reference.draw())
  const b = await update(source.replace('42', '99'))
  assert.equal(b.draw(), reference.draw())
  assert.deepEqual(hot.reloads, [])
  const c = await update(source.replace('42', 'xorshift32(42)'))
  assert.equal(c.draw(), c.create().draw())
  assert.equal(hot.reloads.length, 1)
  assert.match(hot.reloads[0], /layout/)
  assert.equal(hot.data.state, undefined)
})

test('different decimal precisions can occupy identical bank sizes and still require a reload', async t => {
  const { update, hot } = await session(t)
  const source = 'big total[20]=5n pub fn digits()->int=total.digits'
  const a = await update(source)
  const b = await update(source.replace('[20]', '[19]'))
  assert.equal(a.default.memory.buffer.byteLength, b.default.memory.buffer.byteLength)
  assert.equal(hot.reloads.length, 1)
})

test('oversized live memory invalidates the page before taking a copy', async t => {
  const { update, hot } = await session(t)
  const a = await update('list data:int[] limit 4500000 pub fn grow()->bool=data.reserve(4300000)')
  assert.equal(a.grow(), 1)
  hot.save(hot.data)
  assert.match(hot.reloads[0], /16 MiB/)
  assert.equal(hot.data.state, undefined)
})
