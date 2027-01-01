// Build the exact site in a fresh directory. Never package the source tree,
// a lab page, a published cache, the build tools or developer settings.
import path from 'node:path'
import fs from 'node:fs/promises'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { SERVER } from '../../web/rover-pack/address.mjs'
import { scriptPolicy } from '../../web/rover-pack/app/integrity.mjs'
import policy from './policy.cjs'

const require = createRequire(import.meta.url)
export const here = path.dirname(fileURLToPath(import.meta.url))
export const repo = path.resolve(here, '../..')
export const supported = [
  'win32-x64',
  'linux-x64',
  'darwin-x64',
  'darwin-arm64',
  'darwin-universal',
]
export const files = ['main', 'policy', 'bridge', 'preload', 'verify', 'adapter', 'friends'].map(
  stem => stem + '.cjs',
)
const offline = 'wss://preview.invalid/rally/ws'

export function buildGame(tmp, from, preview) {
  if (!from) throw Error('Pass --from=SITE containing rover/index.html or set VEYRA_SITE.')
  const base = path.join(tmp, 'web')
  const builder = path.join(repo, 'web/rover-pack/build.mjs')
  execFileSync(
    process.execPath,
    [
      builder,
      '--from=' + path.resolve(from),
      '--out=' + base,
      '--server=' + (preview ? offline : SERVER),
    ],
    { cwd: repo, stdio: 'inherit' },
  )
  return base
}
export function checkPage(page, preview) {
  const url = preview ? offline : SERVER
  if (!page.includes('RoverSteam') || !page.includes('RoverLocalPreview'))
    throw Error('This client has no Steam launch gate.')
  if (page.includes('globalThis.rally=') || scriptPolicy(page) !== page)
    throw Error('Expected a signed, non-lab game build.')
  const policy = page.match(/Content-Security-Policy" content="([^"]+)"/)?.[1]
  const connect = "connect-src 'self' blob: data: " + url
  if (
    !policy?.split('; ').includes(connect) ||
    !policy.includes("default-src 'none'") ||
    !policy.includes("script-src 'self' 'wasm-unsafe-eval' 'sha256-")
  )
    throw Error('The game CSP differs from this desktop wrapper.')
  return preview ? page.replace(connect, "connect-src 'self' blob: data:") : page
}
async function copyGame(base, dest, preview) {
  const { version, index } = policy.inventory(await fs.readFile(path.join(base, 'offline.json')))
  const game = path.join(dest, 'game')
  const listed = []
  let bytes = 0
  // A desktop build never registers a service worker. Keep the local file
  // and its integrity entry alongside the other workers for a complete copy.
  index.set('rover-sw.js', null)
  for (const [name, digest] of index) {
    let data = await fs.readFile(path.join(base, name))
    if (digest && policy.hash(data) !== digest) throw Error('Stale game resource: ' + name)
    if (name === 'index.html') data = Buffer.from(checkPage(data.toString(), preview))
    const out = path.join(game, name)
    await fs.mkdir(path.dirname(out), { recursive: true })
    await fs.writeFile(out, data)
    bytes += data.length
    listed.push([name, policy.hash(data)])
  }
  const buffer = Buffer.from(JSON.stringify({ version, bytes, files: listed }))
  await fs.writeFile(path.join(game, 'offline.json'), buffer)
  return { version, inventory: policy.hash(buffer) }
}

export function nativeFiles(target) {
  switch (target) {
    case 'win32-x64':
      return ['win64/steamworksjs.win32-x64-msvc.node', 'win64/steam_api64.dll']
    case 'linux-x64':
      return ['linux64/steamworksjs.linux-x64-gnu.node', 'linux64/libsteam_api.so']
    case 'darwin-arm64':
    case 'darwin-x64':
    case 'darwin-universal': {
      const archs = target === 'darwin-universal' ? ['arm64', 'x64'] : [target.slice(7)]
      return [
        'osx/libsteam_api.dylib',
        ...archs.map(arch => 'osx/steamworksjs.darwin-' + arch + '.node'),
      ]
    }
    default:
      throw Error('Unsupported platform ' + target)
  }
}
async function modules(out, target) {
  for (const name of ['ws', 'steamworks.js']) {
    const source = path.dirname(require.resolve(name))
    const dest = path.join(out, 'node_modules', name)
    await fs.mkdir(dest, { recursive: true })
    for (const file of ['index.js', 'package.json', 'LICENSE'])
      await fs.copyFile(path.join(source, file), path.join(dest, file))
    if (name === 'ws')
      await fs.cp(path.join(source, 'lib'), path.join(dest, 'lib'), { recursive: true })
    else
      for (const bin of nativeFiles(target)) {
        const to = path.join(dest, 'dist', bin)
        await fs.mkdir(path.dirname(to), { recursive: true })
        await fs.copyFile(path.join(source, 'dist', bin), to)
      }
  }
}
export async function stage({ base, dest, preview, appId, target }) {
  if (!supported.includes(target)) throw Error('Unsupported desktop target.')
  if (preview ? appId !== 0 : !policy.validId(appId))
    throw Error('A release requires a registered Steam AppID.')
  await fs.mkdir(dest)
  const { version, inventory } = await copyGame(base, dest, preview)
  const config = policy.settings({ appId, preview, inventory, server: preview ? null : SERVER })
  for (const file of files) await fs.copyFile(path.join(here, file), path.join(dest, file))
  if (!preview) await modules(dest, target)
  const app = {
    name: preview ? 'rover-rally-preview' : 'rover-rally',
    productName: preview ? 'Rover Rally Preview' : 'Rover Rally',
    version,
    description: preview ? 'Offline local garage and races' : 'Rover Rally for Steam',
    author: 'Rover Rally',
    main: 'main.cjs',
    private: true,
    rover: config,
  }
  await fs.writeFile(path.join(dest, 'package.json'), JSON.stringify(app, null, 2))
  return app
}
