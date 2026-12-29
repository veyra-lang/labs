import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { buildStudioOffline } from '../web/studio/offline/build.mjs'
import { validateInventory } from '../web/studio/offline/download.mjs'
import {
  files,
  pages,
  storage,
  offlineURL,
  inventory,
  script,
} from '../web/studio/offline/files.mjs'
import { protect } from '../tools/policy.mjs'

const sha = data => createHash('sha256').update(data).digest('hex')
const prefix = 'https://example.test/veyra/studio/'
const keys = storage(prefix + 'start.html?theme=dark#draft/private/en')

test('Studio intercepts only its own editor navigations, manifest and icons', () => {
  assert.equal(keys.scope, prefix)
  assert.equal(keys.key, prefix + inventory)
  assert.notEqual(storage('https://example.test/other/studio/').database, keys.database)
  const resolve = (path, extras) =>
    offlineURL(
      {
        method: 'GET',
        mode: 'navigate',
        headers: new Headers(),
        url: new URL(path, prefix).href,
        ...extras,
      },
      keys,
    )
  for (const name of pages) assert.equal(resolve(name + '?x=2#draft/123/en'), name)
  assert.equal(resolve('./'), 'index.html')
  for (const path of [
    '../',
    '../studio-other/start.html',
    '../guide/studio.html',
    'https://another.test/veyra/studio/play.html',
    script,
    inventory,
    'draft.json',
    'manifest.json',
    'assets/play.html',
    '%70lay.html',
  ])
    assert.equal(resolve(path), undefined, path)
  for (const extras of [
    { method: 'HEAD' },
    { method: 'POST' },
    { headers: new Headers({ range: 'bytes=0-31' }) },
    { mode: 'same-origin', destination: '' },
    { mode: 'no-cors', destination: 'image' },
  ])
    assert.equal(resolve('play.html', extras), undefined)
  for (const name of files.slice(pages.length)) {
    const destination = name === 'manifest.json' ? 'manifest' : 'image'
    assert.equal(resolve(name, { mode: 'no-cors', destination }), name)
  }
})

test('Pages builds a deterministic opt-in Studio layer and retains its inline script restrictions', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'veyra-studio-offline-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const read = name => readFileSync(join(dir, name))
  const write = (name, body) => writeFileSync(join(dir, name), body)
  const html =
    '<html><head><meta charset="utf-8"></head><body><a id="manual"></a><script type="text/plain">credits</script><script>window.message = "Edge · ✧ · 🔭"</script></body></html>'
  const bytes = gzipSync(protect(html))
  for (const name of pages) {
    write(name, protect(html))
    write(name + '.gz', bytes)
  }
  const info = await buildStudioOffline(dir)
  assert.deepEqual(await validateInventory(JSON.parse(read(inventory))), info)
  assert.equal(
    info.bytes,
    files.reduce((sum, name) => sum + read(name).length, 0),
  )
  assert.deepEqual(
    info.files,
    files.map(name => ({ name, bytes: read(name).length, sha256: sha(read(name)) })),
  )
  for (const name of pages) {
    const text = read(name).toString()
    const original = text.replace(
      /<meta http-equiv="Content-Security-Policy"[^>]+><meta name="referrer" content="no-referrer">/,
      '',
    )
    assert.equal(
      text,
      protect(original).replace("default-src 'none';", "default-src 'none'; manifest-src 'self';"),
    )
    assert.match(text, /<link rel="manifest" href="\.\/manifest\.json">/)
    assert.equal(text.includes('id="offline"'), name === 'start.html')
    assert.equal(text.includes('navigator.serviceWorker'), name === 'start.html')
    assert.deepEqual(read(name + '.gz'), bytes)
  }
  const manifest = JSON.parse(read('manifest.json'))
  assert.equal(new URL(manifest.start_url, prefix).href, prefix + 'start.html')
  assert.equal(new URL(manifest.scope, prefix).href, prefix)
  assert.equal(manifest.display, 'standalone')
  assert.deepEqual(
    manifest.icons.map(icon => [icon.sizes, icon.purpose]),
    [
      ['180x180', 'any'],
      ['192x192', 'any'],
      ['512x512', 'any'],
      ['512x512', 'maskable'],
    ],
  )
  for (const icon of manifest.icons) {
    const image = read(icon.src)
    assert.equal(image.readUInt32BE(), 0x89504e47)
    assert.equal(image.readUInt32BE(16) + 'x' + image.readUInt32BE(20), icon.sizes)
  }
  assert.equal(
    Number(
      read('start.html')
        .toString()
        .match(/data-bytes="(\d+)"/)[1],
    ),
    info.bytes,
  )
  const worker = read(script)
  assert.deepEqual(await buildStudioOffline(dir), info)
  assert.deepEqual(read(script), worker)
  write('index.html', protect(html.replace('credits', 'changed')))
  const second = await buildStudioOffline(dir)
  assert.notEqual(second.revision, info.revision)
  assert.equal(second.files.filter((file, i) => file.sha256 !== info.files[i].sha256).length, 1)
  for (const mutate of [
    x => (x.version = 'changed'),
    x => (x.format = 'unknown'),
    x => x.bytes++,
    x => x.files.pop(),
    x => x.files.reverse(),
    x => (x.files[1].name = '../private'),
    x => (x.files[0].bytes = -1),
    x => (x.files[1].sha256 = '0'.repeat(64)),
    x => (x.revision = null),
  ]) {
    const candidate = structuredClone(info)
    mutate(candidate)
    await assert.rejects(validateInventory(candidate), /integrity/)
  }
  write('play.html', protect(html).replace("connect-src 'self'", 'connect-src https:'))
  await assert.rejects(buildStudioOffline(dir), /Unexpected Studio security policy/)
  assert.deepEqual(JSON.parse(read(inventory)), second)
})
