// The site marks the release available only after an unauthenticated
// exact-version check, an integrity comparison and the clean consumer test.
import { readFileSync as read, existsSync } from 'node:fs'
import { configs, manifest, release } from './manifests.mjs'
import { nativeRegistryReady } from './native-status.mjs'

const load = name => JSON.parse(read(name))
export function registryVerified(checked, archives) {
  if (!Array.isArray(archives) || checked?.kit !== release.kit || !Array.isArray(checked?.packages))
    return false
  return (
    archives.length === configs.length &&
    checked.packages.length === configs.length &&
    configs.every(config => {
      const { name, version } = manifest(config)
      const a = archives.find(record => record.name === name)
      const b = checked.packages.find(record => record.name === name)
      return (
        a?.version === version &&
        b?.version === version &&
        a.integrity === b.integrity &&
        /^sha512-[A-Za-z0-9+/]{86}==$/.test(a.integrity)
      )
    })
  )
}
export function registryReady() {
  const file = 'results/registry-' + release.kit + '.json'
  const snapshot = 'results/packages-' + release.kit + '.json'
  return existsSync(file) && existsSync(snapshot) && registryVerified(load(file), load(snapshot))
}
const peers = load(new URL('../../package.json', import.meta.url)).devDependencies
const names = new Map(configs.map(c => [c.id, manifest(c)]))
export function installationInfo() {
  const items = {}
  for (const [id, pkg] of names) {
    const requires = Object.keys(pkg.dependencies ?? {})
      .filter(key => key.startsWith('@veyra-lang/'))
      .map(name => name.split('/')[1])
    // The Engine runtime and Studio don't need the CLI's optional
    // browser and bundler. Include those only in CLI workflows.
    const relevant = Object.keys(pkg.peerDependencies ?? {}).filter(
      key =>
        !key.startsWith('@types/') &&
        !(id === 'engine' && pkg.peerDependenciesMeta?.[key]?.optional),
    )
    items[id] = {
      name: pkg.name,
      version: pkg.version,
      requires,
      peers: Object.fromEntries(relevant.map(name => [name, peers[name]])),
    }
  }
  return {
    kit: release.kit,
    registry: registryReady(),
    nativeRegistry: nativeRegistryReady(),
    items,
  }
}
