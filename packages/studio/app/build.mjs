// Local build only. A finished bundle has no server or Node.js runtime.
// Compile the shipped host. No user project is read or executed here.
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  lstatSync,
  mkdirSync,
  readFileSync as read,
  writeFileSync as write,
  renameSync,
  mkdtempSync,
  rmSync,
} from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { randomUUID } from 'node:crypto'
import { version } from '@veyra-lang/veyra'
const app = fileURLToPath(new URL('.', import.meta.url))
const gen = join(app, '../gen')
function plist(identifier) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
 <key>CFBundleName</key><string>Veyra Studio</string>
 <key>CFBundleDisplayName</key><string>Veyra Studio</string>
 <key>CFBundleIdentifier</key><string>${identifier}</string>
 <key>CFBundleExecutable</key><string>Studio</string>
 <key>CFBundleIconFile</key><string>studio.icns</string>
 <key>CFBundlePackageType</key><string>APPL</string>
 <key>CFBundleVersion</key><string>1</string>
 <key>CFBundleShortVersionString</key><string>${version}</string>
 <key>CFBundleDevelopmentRegion</key><string>en</string>
 <key>CFBundleLocalizations</key><array><string>en</string><string>ru</string></array>
 <key>NSHighResolutionCapable</key><true/>
 <key>NSPrincipalClass</key><string>NSApplication</string>
 <key>LSMinimumSystemVersion</key><string>13.0</string>
 <key>LSApplicationCategoryType</key><string>public.app-category.developer-tools</string>
</dict>
</plist>
`
}
export function buildApplication(out, qaInclude = null) {
  if (process.platform !== 'darwin')
    throw Error(
      'Use macOS to build the .app. On other platforms run veyra-studio to open the editor in your browser.',
    )
  const target = resolve(out)
  if (!out.endsWith('.app') || lstatSync(target, { throwIfNoEntry: false }))
    throw Error('Choose a new .app name. An existing app will not be overwritten.')
  const tmp = mkdtempSync(join(dirname(target), '.veyra-studio-'))
  const bundle = join(tmp, 'Veyra Studio.app')
  const contents = join(bundle, 'Contents')
  const resources = join(contents, 'Resources')
  const executable = join(contents, 'MacOS/Studio')
  const testId = qaInclude ? '.test.' + randomUUID() : ''
  try {
    mkdirSync(resources, { recursive: true })
    mkdirSync(dirname(executable))
    write(join(contents, 'Info.plist'), plist('io.github.veyra-lang.studio' + testId))
    for (const [name, file] of [
      ['start', 'start'],
      ['index', 'studio'],
      ['play', 'games'],
      ['rollback', 'rollback'],
    ]) {
      const html = gunzipSync(read(join(gen, file + '.html.gz')), {
        maxOutputLength: 24 * 1024 * 1024,
      })
      write(join(resources, name + '.html'), html)
    }
    for (const name of ['game.icns', 'studio.icns'])
      copyFileSync(join(gen, name), join(resources, name))
    const hosts = join(resources, 'Host')
    mkdirSync(hosts)
    for (const file of [
      'board.h',
      'drawing.m',
      'drawing.h',
      'player.m',
      'metal.m',
      'metal.h',
      'stage.metal',
    ])
      copyFileSync(join(app, '../desktop', file), join(hosts, file))
    copyFileSync(
      fileURLToPath(new URL('./LICENSE', import.meta.resolve('@veyra-lang/veyra/package.json'))),
      join(resources, 'LICENSE.txt'),
    )
    const run = (exe, args) =>
      execFileSync(exe, args, { cwd: app, timeout: 120000, stdio: ['ignore', 'pipe', 'pipe'] })
    run(process.env.CC || 'cc', [
      '-std=c11',
      '-Os',
      '-fobjc-arc',
      '-Wall',
      '-Wextra',
      '-Werror',
      '-Wno-unused-parameter',
      '-mmacosx-version-min=13.0',
      ...(qaInclude ? ['-DVS_QA=1', '-I', resolve(qaInclude)] : []),
      'host.m',
      'game.m',
      '-framework',
      'AppKit',
      '-framework',
      'WebKit',
      '-framework',
      'UniformTypeIdentifiers',
      '-o',
      executable,
    ])
    run('/usr/bin/plutil', ['-lint', join(contents, 'Info.plist')])
    // Ad-hoc signing permits a local build on Apple Silicon. Distribution
    // needs a separate Developer ID and notarisation.
    run('/usr/bin/codesign', ['--force', '--sign', '-', '--timestamp=none', bundle])
    run('/usr/bin/codesign', ['--verify', '--strict', bundle])
    if (lstatSync(target, { throwIfNoEntry: false }))
      throw Error('The output name is no longer available.')
    renameSync(bundle, target)
    return join(target, 'Contents/MacOS/Studio')
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}
