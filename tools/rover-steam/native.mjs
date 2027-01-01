import path from 'node:path'
import fs from 'node:fs/promises'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { Resvg } from '@resvg/resvg-js'
import { packager } from '@electron/packager'
import { extractFile, listPackage } from '@electron/asar'
import {
  FuseVersion,
  FuseV1Options as F,
  FuseState,
  flipFuses,
  getCurrentFuseWire,
} from '@electron/fuses'
import { repo, files, nativeFiles } from './stage.mjs'
import policy from './policy.cjs'
const require = createRequire(import.meta.url)
const version = require('electron/package.json').version
const checksums = require('electron/checksums.json')

// Use the shipped vector logo for every OS. Both ICNS and modern ICO
// contain lossless PNGs, no image conversion service is needed.
async function icon(tmp, platform) {
  const source = await fs.readFile(path.join(repo, 'web/rover-pack/app/rover.svg'))
  const png = w => new Resvg(source, { fitTo: { mode: 'width', value: w } }).render().asPng()
  if (platform === 'linux') return undefined
  if (platform === 'darwin') {
    const chunk = (name, data) => {
      const h = Buffer.alloc(8)
      h.write(name, 0, 4, 'ascii')
      h.writeUInt32BE(8 + data.length, 4)
      return Buffer.concat([h, data])
    }
    const sizes = ['icp4', 'icp5', 'icp6', 'ic07', 'ic08', 'ic09', 'ic10']
    const out = path.join(tmp, 'rover.icns')
    await fs.writeFile(
      out,
      chunk('icns', Buffer.concat(sizes.map((key, i) => chunk(key, png(16 * 2 ** i))))),
    )
    return out
  }
  const sizes = [16, 32, 48, 64, 128, 256],
    head = Buffer.alloc(6 + 16 * sizes.length)
  head.writeUInt16LE(1, 2)
  head.writeUInt16LE(sizes.length, 4)
  let offset = head.length
  const layers = sizes.map((n, i) => {
    const img = png(n),
      from = 6 + i * 16
    head[from] = head[from + 1] = n & 255
    head.writeUInt16LE(1, from + 4)
    head.writeUInt16LE(32, from + 6)
    head.writeUInt32LE(img.length, from + 8)
    head.writeUInt32LE(offset, from + 12)
    offset += img.length
    return img
  })
  const out = path.join(tmp, 'rover.ico')
  await fs.writeFile(out, Buffer.concat([head, ...layers]))
  return out
}
const fuses = platform => ({
  [F.RunAsNode]: false,
  [F.EnableNodeOptionsEnvironmentVariable]: false,
  [F.EnableNodeCliInspectArguments]: false,
  [F.OnlyLoadAppFromAsar]: true,
  [F.GrantFileProtocolExtraPrivileges]: false,
  ...(platform === 'linux' ? {} : { [F.EnableEmbeddedAsarIntegrityValidation]: true }),
})
async function harden({ buildPath, platform }) {
  const exe =
    platform === 'win32' ? 'electron.exe' : platform === 'darwin' ? 'Electron.app' : 'electron'
  await flipFuses(path.join(buildPath, exe), {
    version: FuseVersion.V1,
    ...fuses(platform),
    resetAdHocDarwinSignature: false,
  })
}
export function locations(target, preview) {
  const name = preview ? 'Rover Rally Preview' : 'Rover Rally'
  const binary = preview ? 'RoverRallyPreview' : 'RoverRally'
  const mac = target.startsWith('darwin-')
  const app = mac ? name + '.app' : null
  return {
    name,
    app,
    binary,
    launcher: mac
      ? app + '/Contents/MacOS/' + binary
      : binary + (target === 'win32-x64' ? '.exe' : ''),
    archive: mac ? app + '/Contents/Resources/app.asar' : 'resources/app.asar',
  }
}
export async function inspect(dir, target, preview, appId) {
  const paths = locations(target, preview)
  const exe = path.join(dir, paths.launcher)
  await fs.access(exe)
  const platform = target.split('-')[0]
  const wire = await getCurrentFuseWire(exe)
  for (const [k, on] of Object.entries(fuses(platform)))
    if (wire[k] !== (on ? FuseState.ENABLE : FuseState.DISABLE))
      throw Error('Electron runtime protection was not applied: ' + F[k])
  const archive = path.join(dir, paths.archive)
  const entries = new Set(listPackage(archive).map(x => x.replaceAll('\\', '/').replace(/^\//, '')))
  const json = JSON.parse(extractFile(archive, 'package.json'))
  const cfg = policy.settings(json.rover)
  if (cfg.preview !== preview || cfg.appId !== appId)
    throw Error('Different build flavour or AppID in package.')
  const manifest = extractFile(archive, 'game/offline.json')
  if (policy.hash(manifest) !== cfg.inventory) throw Error('Desktop game inventory mismatch.')
  const game = policy.inventory(manifest)
  for (const entry of files)
    if (!entries.has(entry)) throw Error('Missing file in desktop archive: ' + entry)
  for (const [name, digest] of game.index) {
    if (policy.hash(extractFile(archive, 'game/' + name)) !== digest)
      throw Error('Invalid desktop asset: ' + name)
  }
  if (preview && Array.from(entries).some(n => n.startsWith('node_modules/')))
    throw Error('Offline preview contains an unexpected native dependency.')
  if (!preview) {
    for (const dep of ['ws', 'steamworks.js'])
      if (!entries.has('node_modules/' + dep + '/index.js'))
        throw Error('Missing runtime module ' + dep)
    for (const bin of nativeFiles(target))
      await fs.access(path.join(archive + '.unpacked/node_modules/steamworks.js/dist', bin))
  }
  return {
    target,
    launcher: paths.launcher,
    version: json.version,
    inventory: cfg.inventory,
    files: game.index.size,
  }
}

export async function native({ stage, tmp, target, app, cache }) {
  const [platform, arch] = target.split('-')
  if (platform === 'darwin' && process.platform !== 'darwin')
    throw Error('Build and sign macOS bundles on a Mac.')
  const preview = app.rover.preview
  const { name, binary, app: bundle } = locations(target, preview)
  const opts = {
    dir: stage,
    out: path.join(tmp, 'native'),
    platform,
    arch,
    name,
    executableName: binary,
    electronVersion: version,
    appVersion: app.version,
    appBundleId: preview ? 'io.veyra.rover.preview' : 'io.veyra.rover',
    appCategoryType: 'public.app-category.racing-games',
    icon: await icon(tmp, platform),
    // The stage already contains only runtime entry points and target-specific
    // binaries. Do not crawl the parent repository or include its node_modules.
    prune: false,
    asar: preview ? true : { unpack: '**/node_modules/steamworks.js/dist/**/*' },
    download: { cacheRoot: cache, checksums },
    afterExtract: [harden],
    // The two distinctly named bindings are bundled identically into both
    // slices. steamworks.js loads only the one for process.arch.
    ...(arch === 'universal'
      ? {
          osxUniversal: {
            mergeASARs: false,
            x64ArchFiles: '**/steamworks.js/dist/osx/steamworksjs.darwin-*.node',
          },
        }
      : {}),
  }
  const paths = await packager(opts)
  if (paths.length !== 1) throw Error('Expected one package per native target.')
  const dir = paths[0]
  if (platform === 'darwin' && preview) {
    // Local-only ad-hoc signature. Production distribution uses the owner's
    // Developer ID and notarization in a separate, authorized signing step.
    const mac = path.join(dir, bundle)
    execFileSync('/usr/bin/codesign', ['--force', '--deep', '--sign', '-', mac], {
      stdio: 'inherit',
    })
    execFileSync('/usr/bin/codesign', ['--verify', '--strict', '--deep', mac], { stdio: 'inherit' })
  }
  return { dir, record: await inspect(dir, target, preview, app.rover.appId) }
}
