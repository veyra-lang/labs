import { createHash } from 'node:crypto'
import { writeFileSync as write } from 'node:fs'
import assert from 'node:assert/strict'
import { nativePackages, nativeReceipt, nativeRegistryVerified } from './native-status.mjs'

const options = process.argv.slice(2)
assert.ok(options.length === 0 || (options.length === 1 && options[0] === '--record'))
const origin = 'https://registry.npmjs.org/'
const get = url => fetch(url, { redirect: 'error', signal: AbortSignal.timeout(20000) })
const { version, revision } = nativePackages
const packages = []
for (const item of nativePackages.packages) {
  const { name, integrity, archive, bytes, sha256 } = item
  assert.match(name, /^@veyra-lang\/cli(?:-(?:win32|darwin|linux)-(?:arm64|x64))?$/)
  const response = await get(origin + name.replace('/', '%2F') + '/' + version)
  if (response.status === 404) {
    console.log(name, version, 'not public')
    continue
  }
  assert.ok(response.ok, name + ' HTTP ' + response.status)
  const metadata = await response.json()
  assert.equal(metadata.name, name)
  assert.equal(metadata.version, version)
  assert.equal(metadata.dist.integrity, integrity)
  const url = new URL(metadata.dist.tarball)
  assert.equal(url.origin + '/', origin)
  assert.equal(url.href, origin + name + '/-/' + archive.replace('veyra-lang-', ''))
  const download = await get(url)
  assert.ok(download.ok, name + ' HTTP ' + download.status)
  const body = Buffer.from(await download.arrayBuffer())
  assert.equal(body.length, bytes)
  assert.equal(createHash('sha256').update(body).digest('hex'), sha256)
  assert.equal('sha512-' + createHash('sha512').update(body).digest('base64'), integrity)
  packages.push({ name, version, integrity, sha256, bytes })
  console.log(name, version, bytes, 'registry bytes verified')
}
const record = { kit: version, revision, verified: new Date().toISOString(), packages }
if (!nativeRegistryVerified(record)) process.exitCode = 2
else if (options.includes('--record')) write(nativeReceipt, JSON.stringify(record, null, 2) + '\n')
