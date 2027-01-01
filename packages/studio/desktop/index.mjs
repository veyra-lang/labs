import { execFileSync } from 'node:child_process'
import {
  constants,
  copyFileSync,
  chmodSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { version } from '@veyra-lang/veyra'
import { generateBoard } from './bridge.mjs'
import { generateStage } from './stage.mjs'
import { bakeScene } from '@veyra-lang/engine/mesh'
import { macFlags, macMinimum, macOptions, sealMacBundle } from './macos.mjs'

function generate(input, options) {
  if (typeof input === 'string' && Buffer.byteLength(input) > 7 * 1048576)
    throw RangeError('Choose a project or recording under 7 MiB.')
  const p = typeof input === 'string' ? JSON.parse(input) : input
  if (p?.format === 'veyra.scene.1' || p?.format === 'veyra.replay.1')
    return generateStage(p, options, bakeScene)
  return generateBoard(p, options)
}

const read = file => readFileSync(new URL(file, import.meta.url), 'utf8')
function fresh(out) {
  const path = resolve(out)
  if (lstatSync(path, { throwIfNoEntry: false }))
    throw Error('Choose a path that does not exist. The original output is unchanged.')
  return path
}
function sources(files, path) {
  if (files['scene.zlib'])
    for (const name of ['metal.m', 'metal.h', 'stage.metal']) files[name] = read(name)
  for (const name of [
    'board.h',
    'audio.h',
    'audio.m',
    'drawing.h',
    'drawing.m',
    'player.m',
    'replay.c',
    'README.md',
    'Makefile',
  ])
    files[name] = read(name)
  files.LICENSE = readFileSync(
    new URL('./LICENSE', import.meta.resolve('@veyra-lang/veyra/package.json')),
    'utf8',
  )
  for (const [name, data] of Object.entries(files))
    writeFileSync(join(path, name), data, { flag: 'wx' })
  return Object.keys(files)
}

export function desktopSources(input, out, options = {}) {
  if (macOptions(options).signLocal)
    throw Error('Choose a Mac app to use universal builds or local signing.')
  const path = fresh(out)
  const data = generate(input, options)
  mkdirSync(path)
  return { path, files: sources(data, path) }
}

function plist(path, universal) {
  const name =
    basename(path, '.app')
      .normalize('NFC')
      .replace(/[\x00-\x1f\ufffe\uffff]/g, ' ')
      .trim() || 'Veyra Game'
  const id = createHash('sha256').update(name).digest('hex').slice(0, 20)
  const label = name.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleExecutable</key><string>Game</string>
  <key>CFBundleName</key><string>${label}</string>
  <key>CFBundleDisplayName</key><string>${label}</string>
  <key>CFBundleIconFile</key><string>game.icns</string>
  <key>CFBundleIdentifier</key><string>io.github.veyra-lang.game.${id}</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>${version}</string>
  <key>CFBundleVersion</key><string>1</string>${universal ? `\n  <key>LSMinimumSystemVersion</key><string>${macMinimum}</string>` : ''}
  <key>NSHighResolutionCapable</key><true/>
</dict>
</plist>
`
}

export function buildDesktop(input, out, options = {}) {
  const { universal, signLocal } = macOptions(options)
  if (process.platform !== 'darwin')
    throw Error(
      'For another platform, export the C11 board with --source or use a standalone HTML game. The windowed target uses macOS.',
    )
  const path = fresh(out)
  if (!path.endsWith('.app')) throw Error('Use a new .app directory for the native window.')
  const temp = mkdtempSync(join(tmpdir(), 'veyra-desktop-'))
  let stage
  try {
    const contents = generate(input, options)
    const metal = Boolean(contents['scene.zlib'])
    sources(contents, temp)
    const flags = [
      ...macFlags(universal),
      '-std=c11',
      options.size ? '-Os' : '-O3',
      '-ffp-contract=off',
      '-fno-math-errno',
    ]
    const settings = { cwd: temp, timeout: 120000, stdio: ['ignore', 'pipe', 'pipe'] }
    const cc = process.env.CC || 'cc'
    execFileSync(cc, [...flags, '-c', 'game.c', 'board.c'], settings)
    execFileSync(
      cc,
      [
        ...flags,
        '-fobjc-arc',
        ...(options.drawingCache === false ? ['-DVG_DIRECT'] : []),
        ...(metal ? ['-DVG_METAL', 'metal.m', '-framework', 'Metal', '-lz'] : []),
        'audio.m',
        'drawing.m',
        'player.m',
        'board.o',
        'game.o',
        '-framework',
        'AppKit',
        '-framework',
        'AudioToolbox',
        '-framework',
        'CoreGraphics',
        '-framework',
        'CoreText',
        '-framework',
        'QuartzCore',
        '-framework',
        'ImageIO',
        '-o',
        'Game',
      ],
      settings,
    )
    // A failed signature or slice check must leave the requested path free.
    if (signLocal) stage = mkdtempSync(join(dirname(path), '.veyra-game-'))
    const bundle = stage ? join(stage, 'Game.app') : path
    mkdirSync(bundle)
    const root = join(bundle, 'Contents')
    mkdirSync(join(root, 'MacOS'), { recursive: true })
    mkdirSync(join(root, 'Resources'))
    const binary = join(root, 'MacOS', 'Game')
    copyFileSync(join(temp, 'Game'), binary, constants.COPYFILE_EXCL)
    chmodSync(binary, 0o755)
    writeFileSync(join(root, 'Info.plist'), plist(path, universal), { flag: 'wx' })
    const icon = join(root, 'Resources', 'game.icns')
    copyFileSync(new URL('../gen/game.icns', import.meta.url), icon, constants.COPYFILE_EXCL)
    copyFileSync(
      join(temp, 'LICENSE'),
      join(root, 'Resources', 'LICENSE.txt'),
      constants.COPYFILE_EXCL,
    )
    let bytes = statSync(icon).size
    if (metal)
      for (const name of ['stage.metal', 'scene.zlib']) {
        const file = join(temp, name)
        copyFileSync(file, join(root, 'Resources', name), constants.COPYFILE_EXCL)
        bytes += statSync(file).size
      }
    if (signLocal) {
      sealMacBundle(bundle, 'Game', universal)
      fresh(path)
      renameSync(bundle, path)
    }
    const installed = join(path, 'Contents/MacOS/Game')
    return { path, binary: installed, bytes: bytes + statSync(installed).size }
  } finally {
    if (stage) rmSync(stage, { recursive: true, force: true })
    rmSync(temp, { recursive: true, force: true })
  }
}
