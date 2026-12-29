import { lstatSync, mkdirSync, mkdtempSync, renameSync, rmSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, join, resolve, sep } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import {
  appIdentifier,
  inventory,
  license,
  pretty,
  put,
  readJSON,
  sha,
  validate,
} from './common.mjs'
import { browserGame, exportWeb } from './web.mjs'
import { desktop, nativeCode, writeSource } from './desktop.mjs'
import { checkMacBundle, macOptions } from '../desktop/macos.mjs'
import { ios, android } from './mobile.mjs'
import { portFiles, writeABI } from './abi.mjs'
import { nativeAndroid, nativeIOS } from './native-mobile.mjs'
import { prepareSteam, checkSteam } from './steam.mjs'
import { unreal } from './unreal.mjs'

import { desktopTargets, targets, steamConfig, mobileChoice } from './catalog.mjs'
export { checkSteam, targets }
export { readProject } from './project.mjs'
const formats = new Set(targets)
function expand(value, config) {
  const requested = Array.isArray(value) ? value : (value ?? 'web').split(',')
  const selected = new Set()
  for (const name of requested) {
    if (name === 'all')
      for (const t of targets) {
        if (t !== 'steam' || config) selected.add(t)
      }
    else if (name === 'desktop')
      selected.add(process.platform === 'darwin' ? 'macos' : process.platform + '-' + process.arch)
    else selected.add(name)
  }
  if (config) selected.add('steam')
  if (selected.has('steam'))
    for (const t of Object.keys(steamConfig(config).depots)) selected.add(t)
  for (const name of selected) if (!formats.has(name)) throw Error('Unknown export target ' + name)
  if (!selected.size) throw Error('Specify at least one target.')
  return targets.filter(name => selected.has(name))
}
function selected(input, options) {
  const list = expand(options.target, options.steam)
  const runtime = mobileChoice(list, options.mobileRuntime)
  const { universal } = macOptions(options)
  if (universal && !list.includes('macos')) throw Error('Select macos for a universal Mac app.')
  return {
    format: 'veyra.ports.1',
    name: input.name,
    projectSHA256: input.hash,
    projectType: input.project.format,
    recordedTicks: input.recordedTicks,
    targets: list,
    ...(universal ? { universal: true } : {}),
    ...(runtime ? { mobileRuntime: runtime } : {}),
    applicationId: appIdentifier(options.applicationId, sha(input.name)),
  }
}
export function plan(project, options = {}) {
  return selected(validate(project, options.recording), options)
}
function available(cmd, args) {
  try {
    const p = spawnSync(cmd, args, {
      timeout: 10000,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    if (p.status !== 0) return null
    return (p.stdout || p.stderr).trim().split('\n')[0]
  } catch {
    return null
  }
}
export function doctor(options = {}) {
  const cc = available(options.cc ?? 'cc', ['--version'])
  const zig = available(options.zig ?? 'zig', ['version'])
  const xcode = process.platform === 'darwin' ? available('xcodebuild', ['-version']) : null
  const sdk = xcode && available('xcrun', ['--sdk', 'iphonesimulator', '--show-sdk-version'])
  const host = process.platform + '-' + process.arch
  const capabilities = {
    web: 'export',
    source: 'export',
    abi: 'C11 library, renderer, host sample and replay verifier',
    android: 'project',
    ios: sdk ? 'project and simulator toolchain' : 'project',
    steam: 'depot staging and local dry run',
    unreal: 'C11 host, Blueprint bindings and optional BGRA texture',
    macos: process.platform === 'darwin' && cc ? 'build' : 'requires macOS and Apple SDK',
  }
  for (const target of desktopTargets.slice(1))
    capabilities[target] =
      (host === target && cc) || zig ? 'build' : 'requires Zig or matching host toolchain'
  return { host, tools: { cc, zig, xcode, iOSSimulator: sdk }, capabilities }
}

function resolveTools(options) {
  const o = { ...options }
  for (const key of ['zig', 'cc']) if (o[key]?.includes(sep)) o[key] = resolve(o[key])
  return o
}

export function exportGame(project, options = {}) {
  if (!options.out || typeof options.out !== 'string') throw Error('Supply a new output directory.')
  const dir = resolve(options.out)
  if (lstatSync(dir, { throwIfNoEntry: false }))
    throw Error('Choose a new output directory. Existing exports are preserved.')
  const input = validate(project, options.recording)
  const info = selected(input, options)
  const needs = t => info.targets.includes(t)
  if (needs('macos') && process.platform !== 'darwin')
    throw Error(
      'The AppKit and Metal target needs a Mac. Choose explicit web, source, Linux or Windows targets here.',
    )
  const work = resolveTools({ ...options, applicationId: info.applicationId })
  const nativePhone = info.mobileRuntime === 'native'
  const browser = needs('web') || info.mobileRuntime === 'webview' ? browserGame(input) : null
  const bundleRequired = nativePhone || needs('abi') || needs('unreal')
  const code =
    bundleRequired || needs('source') || desktopTargets.slice(1).some(needs)
      ? nativeCode(input, work)
      : null
  const bundle = bundleRequired ? portFiles(input, code) : null
  const base = dirname(dir)
  mkdirSync(base, { recursive: true })
  const stage = mkdtempSync(join(base, '.veyra-ports-'))
  const root = join(stage, 'release')
  mkdirSync(root)
  try {
    const artifacts = []
    const source = join(needs('source') ? root : stage, 'source')
    if (code && info.targets.some(t => t === 'source' || desktopTargets.includes(t)))
      writeSource(source, input, code)
    if (browser) put(root, 'input.json', pretty(browser.profile))
    else if (nativePhone) put(root, 'input.json', pretty(bundle.profile))
    put(root, 'LICENSE', license())
    for (const target of info.targets) {
      const path = join(root, target)
      if (target !== 'source') mkdirSync(path)
      let item
      if (target === 'source') item = { type: target, entry: 'Makefile' }
      else if (target === 'web') item = exportWeb(path, browser, input)
      else if (target === 'abi') item = writeABI(path, bundle)
      else if (target === 'unreal') item = unreal(path, input, code, bundle)
      else if (target === 'ios' && nativePhone)
        item = nativeIOS(path, bundle, input, info.applicationId)
      else if (target === 'android' && nativePhone)
        item = nativeAndroid(path, bundle, input, info.applicationId)
      else if (target === 'ios') item = ios(path, browser, input, info.applicationId)
      else if (target === 'android') item = android(path, browser, input, info.applicationId)
      else if (target === 'steam') item = prepareSteam(path, options.steam, root)
      else item = desktop(path, target, input, source, work)
      if (target === 'ios' || target === 'android') item.runtime = info.mobileRuntime
      artifacts.push({ ...item, entry: target + '/' + item.entry })
    }
    const manifest = { ...info, artifacts, files: inventory(root) }
    put(root, 'manifest.json', pretty(manifest))
    if (lstatSync(dir, { throwIfNoEntry: false }))
      throw Error('The destination appeared while building. Choose another directory.')
    renameSync(root, dir)
    return manifest
  } finally {
    rmSync(stage, { recursive: true, force: true })
  }
}
export function checkExport(folder) {
  const dir = resolve(folder)
  if (!lstatSync(dir).isDirectory()) throw Error('Choose a regular export directory.')
  const manifest = readJSON(join(dir, 'manifest.json'), 4 * 1048576)
  if (
    manifest.format !== 'veyra.ports.1' ||
    !Array.isArray(manifest.targets) ||
    !Array.isArray(manifest.files)
  )
    throw Error('Unknown export format.')
  const files = inventory(dir).filter(f => f.path !== 'manifest.json')
  if (!isDeepStrictEqual(files, manifest.files)) throw Error('The exported files have changed.')
  if (
    !Array.isArray(manifest.artifacts) ||
    !isDeepStrictEqual(
      manifest.artifacts.map(i => i.type),
      manifest.targets,
    )
  )
    throw Error('Target list mismatch.')
  for (const item of manifest.artifacts) {
    if (
      !formats.has(item.type) ||
      typeof item.entry !== 'string' ||
      !item.entry.startsWith(item.type + '/') ||
      !files.some(f => f.path === item.entry || f.path.startsWith(item.entry + '/'))
    )
      throw Error('Missing target entry.')
  }
  if (new Set(manifest.targets).size !== manifest.targets.length || !manifest.targets.length)
    throw Error('Repeated or empty target list.')
  let macSignatureCheck
  const mac = manifest.artifacts.find(item => item.type === 'macos')
  if (manifest.universal !== undefined || mac?.architecture === 'universal') {
    if (
      manifest.universal !== true ||
      mac?.architecture !== 'universal' ||
      mac.signature !== 'ad hoc' ||
      mac.entry !== 'macos/Game.app/Contents/MacOS/Game'
    )
      throw Error('Universal Mac app metadata does not match the selected targets.')
    macSignatureCheck = checkMacBundle(join(dir, 'macos/Game.app'), 'Game', true)
  }
  const runtime = mobileChoice(manifest.targets, manifest.mobileRuntime)
  const exists = name => files.some(f => f.path === name)
  for (const item of manifest.artifacts) {
    if (['ios', 'android'].includes(item.type)) {
      if ((item.runtime ?? 'webview') !== runtime) throw Error('Mobile runtime mismatch.')
      const html = item.type === 'ios' ? 'ios/game.html' : 'android/app/src/main/assets/game.html'
      if (exists(html) !== (runtime === 'webview'))
        throw Error('Unexpected game player for ' + item.type)
    }
    const plugin = 'unreal/Plugins/VeyraGame/'
    const root =
      item.type === 'unreal' && item.runtime === 'native'
        ? plugin + 'Source/VeyraGame/Private/Generated/'
        : item.type === 'abi'
          ? 'abi/'
          : runtime === 'native' && item.type === 'ios'
            ? 'ios/Native/'
            : runtime === 'native' && item.type === 'android'
              ? 'android/app/src/main/cpp/'
              : null
    if (!root) continue
    for (const name of [
      'board.h',
      'game.h',
      'game.c',
      'board.c',
      'veyra_port.c',
      'veyra_port.h',
      'art.h',
      'port_config.h',
    ])
      if (!exists(root + name)) throw Error('Missing native game source ' + name)
    const assets =
      item.type === 'unreal'
        ? plugin + 'Content/'
        : item.type === 'android'
          ? 'android/app/src/main/assets/'
          : root
    if (item.profile !== assets + 'profile.json' || !exists(item.profile))
      throw Error('Missing native profile.')
    if (
      item.type === 'unreal' &&
      (item.texture !== 'BGRA8' ||
        item.bindings !== plugin + 'Bindings.json' ||
        !exists(item.bindings))
    )
      throw Error('Missing Unreal bindings.')
    const profile = readJSON(join(dir, assets + 'profile.json'))
    const art = files.find(f => f.path === assets + 'art.bin')
    if (
      !art ||
      profile.format !== 'veyra.game-abi.1' ||
      profile.projectSHA256 !== manifest.projectSHA256 ||
      profile.artwork?.bytes !== art.bytes ||
      profile.artwork?.sha256 !== art.sha256
    )
      throw Error('Native artwork or project mismatch.')
  }
  if (manifest.targets.includes('steam')) checkSteam(join(dir, 'steam'))
  return {
    name: manifest.name,
    targets: manifest.targets,
    files: files.length,
    bytes: files.reduce((sum, f) => sum + f.bytes, 0),
    ...(macSignatureCheck ? { macSignatureCheck } : {}),
    verified: true,
  }
}
