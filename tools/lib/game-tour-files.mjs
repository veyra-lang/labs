import assert from 'node:assert/strict'

// Read only files produced by this tour via the browser's download surface.
export async function saved({ page, tap }, selector, ext) {
  const [file] = await Promise.all([page.waitForEvent('download'), tap(selector)])
  const name = file.suggestedFilename()
  assert.ok(name.endsWith('.' + ext), name)
  const stream = await file.createReadStream()
  const chunks = []
  for await (const chunk of stream) chunks.push(chunk)
  const bytes = Buffer.concat(chunks)
  assert.ok(bytes.length > 0)
  return { bytes, name }
}

export async function wav(ui, selector) {
  const { name, bytes } = await saved(ui, selector, 'wav')
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF')
  assert.equal(bytes.readUInt32LE(4), bytes.length - 8)
  assert.equal(bytes.toString('ascii', 8, 16), 'WAVEfmt ')
  assert.equal(bytes.readUInt32LE(16), 16)
  assert.equal(bytes.readUInt16LE(20), 1)
  assert.equal(bytes.readUInt16LE(22), 1)
  assert.equal(bytes.readUInt32LE(24), 24000)
  assert.equal(bytes.readUInt32LE(28), 48000)
  assert.equal(bytes.readUInt16LE(32), 2)
  assert.equal(bytes.readUInt16LE(34), 16)
  assert.equal(bytes.toString('ascii', 36, 40), 'data')
  assert.equal(bytes.readUInt32LE(40), bytes.length - 44)
  const pcm = new Int16Array((bytes.length - 44) / 2)
  for (let i = 0; i < pcm.length; i++) pcm[i] = bytes.readInt16LE(44 + 2 * i)
  return { name, pcm, frames: pcm.length }
}

export async function gauge({ el, at }, selector, portion) {
  const rect = await el(selector).boundingBox()
  assert.ok(rect.width >= 20, selector + ' has no usable track')
  await at(rect.x + rect.width * portion, rect.y + rect.height * 0.5)
}
