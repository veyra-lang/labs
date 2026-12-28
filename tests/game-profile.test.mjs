import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync as read } from 'node:fs'
import { parseProfile, combine } from '../web/benchmarks/profile.mjs'
import { indexPictures, pictureBlob } from '../web/benchmarks/pictures.mjs'

const game = JSON.parse(read('results/game-frames.json')).games.find(g => g.id === 'tidepost')
const one = game.runs[0]
const metadata = { simulation: 2014, board: 69344, drawingCache: 65536 }

test('Game profiles retain optional memory counts and reject different storage in paired passes', () => {
  const withData = { ...one, storage: metadata }
  assert.deepEqual(combine([withData, withData]).storage, metadata)
  const { storage, ...old } = withData
  assert(!('storage' in parseProfile(old)))
  for (const storage of [null, 0, [], false, ''])
    assert.throws(() => parseProfile({ ...one, storage }), /memory counts/)
  assert.throws(() => combine([old, withData]), /different workloads/)
  for (const field of Object.keys(metadata)) {
    for (const value of [-1, 0.5, NaN, null, Infinity, 24 * 1024 * 1024 + 1]) {
      assert.throws(() => parseProfile({ ...one, storage: { ...metadata, [field]: value } }))
    }
  }
  assert.throws(() => parseProfile({ ...one, storage: { ...metadata, board: 0 } }))
  assert.throws(() => parseProfile({ ...one, storage: { ...metadata, simulation: 0 } }))
})
test('Local profile pictures are bound to a specific tick, resolution and file contents', async () => {
  const image = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
  )
  const digest = createHash('sha256').update(image).digest('hex')
  const images = one.samples.map(() => digest)
  const capture = parseProfile({ ...one, width: 1, height: 1, images })
  const file = new File([image], String(one.samples[0].tick).padStart(6, '0') + '.png')
  const photos = indexPictures(capture, [file])
  assert.equal(photos.size, 1)
  assert.deepEqual(Buffer.from(await (await pictureBlob(capture, photos, 0)).arrayBuffer()), image)
  assert.throws(() => indexPictures(one, [file]), /--capture/)
  assert.throws(() => indexPictures(capture, [file, file]), /Two pictures/)
  assert.throws(() => indexPictures(capture, [new File([image], '000000.png')]), /only the PNG/)
  await assert.rejects(pictureBlob(capture, photos, 1), /Open run/)
  await assert.rejects(pictureBlob({ ...capture, height: 2 }, photos, 0), /Expected/)
  await assert.rejects(
    pictureBlob(capture, indexPictures(capture, [new File([image, '!'], file.name)]), 0),
    /does not match/,
  )
  for (const bad of [{}, '', null, [digest], images.map(() => 0), images.map(() => digest + '/')]) {
    assert.throws(() => parseProfile({ ...one, images: bad }), /checksum/)
  }
  assert.throws(
    () => combine([capture, { ...capture, images: images.map(() => 'a'.repeat(64)) }]),
    /different workloads/,
  )
})
