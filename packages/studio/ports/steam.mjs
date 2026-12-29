import { copyFileSync, chmodSync, lstatSync, readFileSync as read, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { steamConfig } from './catalog.mjs'
import { inventory, pretty, put, readJSON, sha } from './common.mjs'

const entries = {
  macos: 'Game.app/Contents/MacOS/Game',
  'linux-x64': 'Game',
  'linux-arm64': 'Game',
  'win32-x64': 'Game.exe',
  'win32-arm64': 'Game.exe',
}
const format = 'veyra.steam.3'
function descriptor(root, config) {
  const options = []
  for (const [target, depotId] of Object.entries(config.depots)) {
    const apple = target === 'macos'
    const win = target.startsWith('win32-')
    let arch = target.split('-')[1]
    if (apple) {
      const image = read(join(root, 'content', target, entries[target]))
      const cpu = image.readUInt32LE(4)
      arch =
        image.readUInt32BE(0) === 0xcafebabe
          ? 'universal'
          : cpu === 0x100000c
            ? 'arm64'
            : cpu === 0x1000007
              ? 'x64'
              : null
      if (!arch) throw Error('Unsupported macOS CPU type.')
    }
    const prefix = target + '/'
    options.push({
      depotId,
      target,
      os: apple ? 'macOS' : win ? 'Windows' : 'Linux',
      cpu: arch,
      executable: prefix + (apple ? 'Game.app' : entries[target]),
      arguments: [],
      localBinary: 'content/' + prefix + entries[target],
      replayCheck: ['--verify'],
      requires: apple
        ? 'Check distribution signing and notarization for your build.'
        : win
          ? 'Windows desktop with GDI.'
          : 'The graphical window loads SDL2. Headless checks need no display.',
    })
  }
  return { format: 'veyra.steam-launch.1', appId: config.appId, options }
}
function scripts(config, legacy = false, guarded = true) {
  const refs = []
  const result = {}
  for (const [target, id] of Object.entries(config.depots)) {
    const name = 'depot_' + id + '.vdf'
    refs.push('        "' + id + '" "' + name + '"')
    result[name] = `"DepotBuild"
{
    "DepotID" "${id}"
    "FileMapping"
    {
        "LocalPath" "${target}/*"
        "DepotPath" "${legacy ? '.' : target}"
        "Recursive" "1"
    }
}
`
  }
  for (const preview of [true, false]) {
    // Only the preview may be picked up as an app build by *.vdf automation.
    const suffix = guarded && !preview ? '.vdf.example' : '.vdf'
    result[(preview ? 'preview_' : 'upload_') + config.appId + suffix] = `"AppBuild"
{
    "AppID" "${config.appId}"
    "Desc" "${config.description}"
    "Preview" "${preview ? 1 : 0}"
    "ContentRoot" "../content"
    "BuildOutput" "../build-output"
    "Depots"
    {
${refs.join('\n')}
    }
}
`
  }
  return result
}

function directory(dir) {
  if (!lstatSync(dir).isDirectory()) throw Error('Use a regular Steam staging directory.')
}
function releaseFiles(dir, target) {
  directory(dir)
  const files = inventory(dir)
  const expected = entries[target]
  if (!files.some(entry => entry.path === expected && entry.bytes > 0))
    throw Error('Missing launch executable for ' + target)
  for (const file of files) {
    const allowed =
      target === 'macos'
        ? /^Game\.app\/Contents\/(?:Info\.plist|MacOS\/Game|Resources\/(?:game\.icns|LICENSE\.txt|scene\.zlib|stage\.metal)|_CodeSignature\/CodeResources)$/.test(
            file.path,
          )
        : file.path === expected || file.path === 'LICENSE'
    if (!allowed) throw Error('Unexpected file in a Steam depot. Rebuild from clean game binaries.')
  }
  const bytes = read(join(dir, expected))
  if (bytes.length < 64) throw Error('Truncated desktop executable for ' + target)
  if (
    process.platform !== 'win32' &&
    !target.startsWith('win32-') &&
    !(lstatSync(join(dir, expected)).mode & 0o111)
  )
    throw Error('Missing executable permission for ' + target)
  if (target === 'macos') {
    if (bytes.readUInt32LE(0) !== 0xfeedfacf && bytes.readUInt32BE(0) !== 0xcafebabe)
      throw Error('Expected a Mac executable.')
  } else if (target.startsWith('win32')) {
    const off = bytes.readUInt32LE(60)
    if (
      off > bytes.length - 24 ||
      bytes.readUInt16LE(0) !== 0x5a4d ||
      bytes.readUInt32LE(off) !== 0x4550 ||
      bytes.readUInt16LE(off + 4) !== (target.endsWith('arm64') ? 0xaa64 : 0x8664)
    )
      throw Error('Unexpected Windows executable architecture.')
  } else if (
    bytes.toString('hex', 0, 6) !== '7f454c460201' ||
    bytes.readUInt16LE(18) !== (target.endsWith('arm64') ? 183 : 62)
  )
    throw Error('Unexpected Linux executable architecture.')
  return files
}

export function prepareSteam(dir, config, buildRoot) {
  const release = steamConfig(config)
  const depots = []
  for (const [target, id] of Object.entries(release.depots)) {
    const src = join(buildRoot, target)
    const files = releaseFiles(src, target)
    for (const file of files) {
      const dest = join(dir, 'content', target, file.path)
      mkdirSync(dirname(dest), { recursive: true })
      copyFileSync(join(src, file.path), dest)
      if (file.path === entries[target]) chmodSync(dest, 0o755)
    }
    depots.push({ id, target, launch: target + '/' + entries[target], files })
  }
  const vdfs = scripts(release)
  for (const [name, body] of Object.entries(vdfs)) put(dir, 'scripts/' + name, body)
  const scriptHashes = Object.fromEntries(
    Object.entries(vdfs).map(([name, body]) => [name, sha(body)]),
  )
  mkdirSync(join(dir, 'build-output'))
  put(dir, 'launch-options.json', pretty(descriptor(dir, release)))
  put(dir, 'inventory.json', pretty({ format, config: release, depots, scripts: scriptHashes }))
  put(
    dir,
    'README.md',
    `# SteamPipe

Open launch-options.json and inventory.json. Use these launch options as a checklist when entering data in Steamworks. Each CPU build installs under a separate folder so that files with the same name cannot overwrite each other. Use the executable path relative to the install root and leave arguments empty. On macOS choose the app bundle.

Review platform and CPU availability first. Steam's 32/64-bit architecture field alone cannot distinguish x86-64 from ARM64. Assign only the depots and launch paths you have verified for each intended installation. Confirm advanced configurations with Valve and add the depots to the intended test package.

To validate a trusted local build, run the matching localBinary from this directory. With a saved run add --verify. To capture a frame without a window, add --frame 30 preview.png for a recording at least 30 ticks long. The launcher exposes no account or credential fields.

1. Run the Veyra steam-check command on this directory for a local dry run. This checks file names, architectures, launch paths, hashes and both app scripts without Steam credentials.
2. With the official ContentBuilder tools, sign in through an interactive SteamCMD session on a trusted machine. Use run_app_build with the absolute path to scripts/preview_${release.appId}.vdf. Preview writes manifests and logs without uploading. Review the build-output folder.
3. Stop after preview unless someone has explicitly authorized uploading this build. Veyra never starts SteamCMD or publishes a branch. Keep scripts/upload_${release.appId}.vdf.example out of automation. Its contents can upload data if passed directly to SteamCMD, regardless of the filename.
4. Only for a separately authorized upload, copy the complete verified Steam folder. In the copy, deliberately rename scripts/upload_${release.appId}.vdf.example to scripts/upload_${release.appId}.vdf. The original stays verifiable. Review the copied VDF, then use run_app_build with that file. Neither script selects a live branch. Choose a private test branch and test an installation before a separate release decision.

The game does not require the Steamworks runtime. Steam achievements, cloud saves, the overlay and store submission are separate integration tasks. Rebuild this staging folder after signing or changing an executable.

[Valve's upload and build guide](https://partner.steamgames.com/doc/sdk/uploading)
`,
  )
  return { type: 'steam', entry: 'scripts/preview_' + release.appId + '.vdf', ...checkSteam(dir) }
}
export function checkSteam(dir) {
  directory(dir)
  for (const sub of ['scripts', 'content']) directory(join(dir, sub))
  const record = readJSON(join(dir, 'inventory.json'), 1024 * 1024)
  const config = steamConfig(record.config)
  const legacy = record.format === undefined
  if (!legacy && record.format !== format && record.format !== 'veyra.steam.2')
    throw Error('Unknown Steam staging format.')
  const vdfs = scripts(config, legacy, record.format === format)
  const files = inventory(join(dir, 'scripts'))
  if (
    !record.scripts ||
    Object.keys(record.scripts).length !== Object.keys(vdfs).length ||
    files.length !== Object.keys(vdfs).length ||
    files.some(
      f =>
        !Object.hasOwn(vdfs, f.path) ||
        sha(vdfs[f.path]) !== f.sha256 ||
        f.sha256 !== record.scripts[f.path],
    )
  )
    throw Error('SteamPipe script mismatch. Regenerate the staging folder.')
  let bytes = 0,
    count = 0
  if (!Array.isArray(record.depots) || record.depots.length !== Object.keys(config.depots).length)
    throw Error('Invalid depot inventory.')
  for (const [target, id] of Object.entries(config.depots)) {
    const item = record.depots.find(d => d.target === target && d.id === id)
    const content = releaseFiles(join(dir, 'content', target), target)
    const launch = legacy ? entries[target] : target + '/' + entries[target]
    if (!item || item.launch !== launch || pretty(content) !== pretty(item.files))
      throw Error('Content drift in ' + target + '.')
    for (const f of content) {
      bytes += f.bytes
      count++
    }
  }
  if (inventory(join(dir, 'content')).length !== count) throw Error('Unmapped files found.')
  if (!legacy) {
    const file = join(dir, 'launch-options.json')
    if (
      !lstatSync(file).isFile() ||
      pretty(descriptor(dir, config)) !== pretty(readJSON(file, 65536))
    )
      throw Error('Steam launch options mismatch.')
  }
  return {
    appId: config.appId,
    depots: record.depots.length,
    files: count,
    bytes,
    uploaded: false,
    mode: 'local-dry-run',
  }
}
