// Check public, unauthenticated visibility and byte identity for the exact release.
import { readFileSync as read, writeFileSync as write, mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { release } from './manifests.mjs'
import { registryVerified } from './choices.mjs'
import { verify } from './fixture.mjs'

const record = process.argv.includes('--record')
if (record && !process.argv.includes('--install'))
  throw Error('Use --record with --install to check the published tarballs first.')
const packages = JSON.parse(read('dist/npm/manifest.json'))
const available = []
for (const item of packages) {
  const url = 'https://registry.npmjs.org/' + item.name.replace('/', '%2F') + '/' + item.version
  const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(15000) })
  if (res.status === 404) {
    console.log(item.name, item.version, 'not public')
    continue
  }
  if (!res.ok) throw Error(item.name + ' HTTP ' + res.status)
  const { name, version, dist } = await res.json()
  if (name !== item.name || version !== item.version || dist?.integrity !== item.integrity)
    throw Error('Registry tarball does not match local release for ' + item.name)
  available.push(name + '@' + version)
  console.log(name, version, 'registry integrity matches')
}
if (available.length !== packages.length) process.exitCode = 2
else if (process.argv.includes('--install')) {
  const metadata = packages.map(({ name, version, integrity }) => ({ name, version, integrity }))
  if (!registryVerified({ kit: release.kit, packages: metadata }, packages))
    throw Error('Package list or versions differ from this checkout.')
  const root = mkdtempSync(join(tmpdir(), 'veyra-registry-consumer-'))
  await verify(root, available, { post: true })
  console.log('Verified all packages from the public registry')
  if (record) {
    const checked = {
      kit: release.kit,
      verified: new Date().toISOString(),
      packages: metadata,
    }
    if (!registryVerified(checked, packages))
      throw Error('The published packages do not match this checkout.')
    write('results/packages-' + release.kit + '.json', JSON.stringify(packages, null, 2) + '\n')
    write('results/registry-' + release.kit + '.json', JSON.stringify(checked, null, 2) + '\n')
  }
}
