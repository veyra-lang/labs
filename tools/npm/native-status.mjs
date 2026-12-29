import { existsSync, readFileSync as read } from 'node:fs'
import { release } from './manifests.mjs'

// A source archive, a local npm install and a public registry tarball are
// independent deliverables. Check all six platforms and the npm selector.
export const nativePackages = JSON.parse(
  read(new URL('../native-npm/releases/' + release.kit + '/packages.json', import.meta.url)),
)
export const nativeReceipt = new URL(
  '../../results/registry-native-' + release.kit + '.json',
  import.meta.url,
)
const platforms = ['darwin', 'linux', 'win32'].flatMap(os =>
  ['arm64', 'x64'].map(cpu => '@veyra-lang/cli-' + os + '-' + cpu),
)
const names = ['@veyra-lang/cli', ...platforms]
export function nativeRegistryVerified(receipt, manifest = nativePackages) {
  if (
    !receipt ||
    !manifest ||
    !Array.isArray(manifest.packages) ||
    !Array.isArray(receipt.packages) ||
    receipt.kit !== release.kit ||
    manifest.version !== release.kit ||
    receipt.revision !== manifest.revision ||
    receipt.packages.length !== names.length ||
    manifest.packages.length !== names.length
  )
    return false
  return names.every(name => {
    const expected = manifest.packages.find(r => r?.name === name)
    const actual = receipt.packages.find(r => r?.name === name)
    return (
      expected?.version === release.kit &&
      actual?.version === release.kit &&
      actual.integrity === expected.integrity &&
      /^sha512-[A-Za-z0-9+/]{86}==$/.test(expected.integrity) &&
      actual.sha256 === expected.sha256 &&
      /^[a-f0-9]{64}$/.test(expected.sha256) &&
      actual.bytes === expected.bytes &&
      Number.isSafeInteger(expected.bytes) &&
      expected.bytes > 0
    )
  })
}
export function nativeRegistryReady() {
  return existsSync(nativeReceipt) && nativeRegistryVerified(JSON.parse(read(nativeReceipt)))
}
