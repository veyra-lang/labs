import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import {
  compactor,
  packed,
  packBytes,
  readBytes,
  readState,
  previews,
  packLine,
  publicLine,
} from '../web/rover-server/archive.mjs'
import { CODEC, MAX_LINE, pathBytes, plane } from '../web/rover-pack/ghost-line.mjs'
import { putDrive, takeDrive, putPath, fromText } from '../web/rover-pack/wire.mjs'

test('Archive migrates incrementally, verifies every byte and skips rows already packed', () => {
  const db = new DatabaseSync(':memory:')
  try {
    db.exec(
      'CREATE TABLE runs(id INTEGER PRIMARY KEY, inputs BLOB, time REAL);CREATE TABLE careers(player INTEGER PRIMARY KEY,state TEXT);CREATE TABLE career_history(player INTEGER,rev INTEGER,state TEXT,PRIMARY KEY(player,rev)) WITHOUT ROWID;',
    )
    const raw = putDrive(Uint32Array.from({ length: 3777 }, (_, k) => (k % 4) * 17 + 6))
    const state = JSON.stringify({ name: 'Весна', time: 59.797, a: Array(140).fill('input') })
    db.prepare('INSERT INTO runs VALUES(1,?,59.797)').run(raw)
    db.prepare('INSERT INTO runs VALUES(2,?,14.54)').run(Uint8Array.of(1, 2))
    db.prepare('INSERT INTO careers VALUES(11,?)').run(state)
    db.prepare('INSERT INTO career_history VALUES(11,4,?)').run(state)
    const first = compactor(db)
    assert.equal(first.step(), true)
    assert.equal(first.metrics().converted, 1)
    assert.equal(db.prepare('SELECT state FROM careers').get().state, state)
    const second = compactor(db)
    while (second.step()) {}
    assert.equal(second.metrics().converted, 2)
    for (const table of ['careers', 'career_history']) {
      const { state: body } = db.prepare('SELECT state FROM ' + table).get()
      assert.ok(packed(body))
      assert.equal(JSON.stringify(readState(body, 8192)), state)
    }
    const { inputs, time } = db.prepare('SELECT inputs,time FROM runs WHERE id=1').get()
    assert.equal(time, 59.797)
    assert.ok(inputs.byteLength < raw.length * 0.5)
    assert.deepEqual(takeDrive(readBytes(inputs, 131072)), takeDrive(raw))
    assert.throws(() => readBytes(inputs, 100))
    assert.equal(packBytes(raw.subarray(0, 4)).length, 4)
  } finally {
    db.close()
  }
})
test('A long lap, wrapped turns and body movement retain their exact bits across browser versions', async () => {
  const path = putPath(
    Array.from({ length: 10799 }, (_, k) => [
      32 * Math.sin(k * 0.005),
      0.001 * k,
      32 * Math.cos(k * 0.005),
      k % 2 ? 3.14 : -3.14,
      0.003 * k,
      0.04 * Math.sin(k * 0.01),
      k * 0.145,
    ]),
  )
  assert.deepEqual(plane(plane(path), true), path)
  const packed = await packLine(path)
  const row = { ...packed, meta: { time: 359.96 } }
  const compressed = publicLine(row, CODEC)
  assert.equal(compressed.encoding, CODEC)
  assert.ok(compressed.path.length < path.length * 0.5)
  assert.deepEqual(await pathBytes(fromText(compressed.path), compressed.encoding), path)
  assert.deepEqual(fromText(publicLine(row).path), path)
  assert.throws(() => plane(new Uint8Array(MAX_LINE + 1)))
})
test('Ghost cache drops least recently viewed data by bytes, account removal and age', () => {
  let now = 100
  const cache = previews(() => now, 1100, 10, 500)
  const entry = n => ({ data: new Uint8Array(200), meta: { tag: n } })
  cache.set(1, entry('A'))
  cache.set(2, entry('B'))
  cache.get(1)
  cache.set(3, entry('C'))
  assert.ok(cache.bytes <= 1100)
  assert.ok(cache.get(1))
  assert.equal(cache.get(2), undefined)
  cache.forget('C')
  assert.equal(cache.length, 1)
  now += 501
  assert.equal(cache.get(1), undefined)
  assert.equal(cache.bytes, 0)
})
