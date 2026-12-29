#!/usr/bin/env node
import { createServer } from 'node:http'
import { readFileSync as read, writeFileSync as write, statSync } from 'node:fs'
import { buildGame, studioPage, gamesPage, startPage, rollbackPage } from './index.mjs'
import { assetLimits } from '@veyra-lang/engine/assets'

const usage = [
  'veyra-studio [--port 4174]',
  'veyra-studio app [--universal] -o "Veyra Studio.app"',
  'veyra-studio build stage.json -o game.html',
  'veyra-studio build level.json --godot godot -o game',
  'veyra-studio build physics.vey --godot godot --class ShipPhysics -o simulation',
  '    --budget N   Operations per kernel call. 0 disables metering for trusted code.',
  'veyra-studio build board.json --native [--universal] [--sign-local] [--size] [--no-drawing-cache] -o Game.app',
  'veyra-studio build play.json --source [--size] -o sources',
  'veyra-studio build game.json --recording recording.json --native -o Run.app',
  '',
  'Both desktop targets accept boards, stages and recordings. Use --native on macOS.',
  'On macOS, --universal builds a sealed macOS 13 app for Apple silicon and Intel.',
  '--sign-local seals the native game for this Mac. The editor always has a local signature.',
  'Choose a new output file or directory.',
].join('\n')
const args = process.argv.slice(2)
try {
  if (args[0] === '--help') {
    console.log(usage)
  } else if (args[0] === 'app') {
    const options = args.slice(1)
    const at = options.indexOf('-o')
    if (at < 0 || !options[at + 1] || options[at + 1].startsWith('-')) throw Error(usage)
    const [, out] = options.splice(at, 2)
    const universal = options.length === 1 && options[0] === '--universal'
    if (options.length && !universal) throw Error(usage)
    const { buildApplication } = await import('./app/build.mjs')
    buildApplication(out, null, { universal })
    console.log(
      'Open ' +
        out +
        ' in Finder. ' +
        (universal
          ? 'Locally signed for Apple silicon and Intel on macOS 13 or later.'
          : 'This is a local build for your Mac.'),
    )
  } else if (args[0] === 'build') {
    const options = args.slice(2)
    const at = options.indexOf('-o')
    if (!args[1] || at < 0 || !options[at + 1] || options[at + 1].startsWith('-'))
      throw Error(usage)
    const [, out] = options.splice(at, 2)
    const take = options.indexOf('--recording')
    const recording = take < 0 ? undefined : options.splice(take, 2)[1]
    if (take >= 0 && (!recording || recording.startsWith('-'))) throw Error(usage)
    function requiredValue(flag) {
      const i = options.indexOf(flag)
      if (i < 0) return
      const value = options.splice(i, 2)[1]
      if (!value || value.startsWith('-')) throw Error(usage)
      return value
    }
    const godot = requiredValue('--godot')
    const className = requiredValue('--class')
    const kernel = args[1].endsWith('.vey')
    const limit = requiredValue('--budget')
    if (
      limit != null &&
      (!godot || !kernel || !/^\d{1,10}$/.test(limit) || Number(limit) > 2147483647)
    )
      throw Error(usage)
    const budget = limit == null ? undefined : Number(limit)
    const flags = new Set(options)
    const native = flags.has('--native')
    const source = flags.has('--source')
    const size = flags.has('--size')
    const drawingCache = !flags.has('--no-drawing-cache')
    const universal = flags.has('--universal')
    const signLocal = flags.has('--sign-local')
    if (!native && (universal || signLocal))
      throw Error('Use --native on macOS with --universal or --sign-local.')
    if (
      (!drawingCache && !native) ||
      (native && source) ||
      (godot && (native || source || (kernel && recording))) ||
      (!godot && (className || kernel)) ||
      flags.size !== options.length ||
      options.some(
        k =>
          ![
            '--native',
            '--source',
            '--size',
            '--no-drawing-cache',
            '--universal',
            '--sign-local',
          ].includes(k),
      ) ||
      (!native && !source && !godot && (size || recording || !out.endsWith('.html')))
    )
      throw Error(usage)
    function projectFile(path, limit) {
      const file = statSync(path)
      if (!file.isFile() || file.size > limit)
        throw Error('Choose a file up to ' + limit / 1048576 + ' MiB.')
      return read(path, 'utf8')
    }
    let input = projectFile(
      args[1],
      (native || source || godot) && !recording ? 7 * 1048576 : assetLimits.sceneBytes,
    )
    if (recording) {
      const data = JSON.parse(projectFile(recording, 1048576))
      const game = JSON.parse(input)
      const stage = game?.format === 'veyra.scene.1'
      if (
        data?.format !== (stage ? 'veyra.replay.1' : 'veyra.game-replay.1') ||
        data.project ||
        data.scene
      )
        throw Error(
          'Use recording.json from the project folder. Use a standalone play.json directly.',
        )
      input = stage ? { ...data, scene: game } : { ...data, project: game }
    }
    if (godot) {
      const { buildGodot } = await import('./godot/index.mjs')
      const result = buildGodot(input, out, { kernel, size, godot, className, budget })
      console.log(result.editor + ' · ' + result.className + ' for ' + result.platform)
      console.log('Import ' + result.path + '/project.godot in Godot 4.8.')
    } else if (native || source) {
      const { buildDesktop, desktopSources } = await import('./desktop/index.mjs')
      if (native) {
        const { bytes } = buildDesktop(input, out, { size, drawingCache, universal, signLocal })
        console.log(out + ' · ' + bytes + ' bytes of native code and assets')
        if (universal)
          console.log('Locally signed for Apple silicon and Intel on macOS 13 or later.')
        else if (signLocal) console.log('Local app signature and resources verified.')
      } else {
        const { files } = desktopSources(input, out, { size })
        console.log(out + ' · ' + files.length + ' files including board.h and replay.c')
      }
    } else {
      const { html, bytes } = buildGame(input)
      write(out, html, { flag: 'wx' })
      console.log(out + ' · ' + bytes.length + ' bytes of WebAssembly')
    }
  } else {
    if (args.length && !(args.length === 2 && args[0] === '--port' && /^\d+$/.test(args[1])))
      throw Error('Use --port 4174 or --help.')
    const port = Number(args[1] ?? 4174)
    if (port > 65535) throw Error('Use a port from 0 to 65535.')
    const studio = Buffer.from(studioPage())
    let games, launcher, rollback
    const server = createServer((req, res) => {
      const local = server.address().port
      const host = req.headers.host
      const origin = req.headers.origin
      const allowed = ['127.0.0.1', 'localhost'].some(
        name => host === name + ':' + local || (local === 80 && host === name),
      )
      // Browsers omit Origin on ordinary navigation and the default HTTP port
      // in a serialised origin. Keep each loopback name a separate origin.
      if (
        !allowed ||
        req.headersDistinct.host?.length !== 1 ||
        (origin !== undefined && origin !== new URL('http://' + host).origin)
      ) {
        res.writeHead(403)
        return res.end()
      }
      if (!['GET', 'HEAD'].includes(req.method)) {
        res.writeHead(405, { Allow: 'GET, HEAD' })
        return res.end()
      }
      if (
        req.url !== '/' &&
        req.url !== '/index.html' &&
        req.url !== '/play.html' &&
        req.url !== '/rollback.html' &&
        req.url !== '/start.html'
      ) {
        res.writeHead(404)
        return res.end()
      }
      let page = studio
      if (req.url === '/play.html') page = games ??= Buffer.from(gamesPage())
      if (req.url === '/start.html') page = launcher ??= Buffer.from(startPage())
      if (req.url === '/rollback.html') page = rollback ??= Buffer.from(rollbackPage())
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Length': page.length,
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Cross-Origin-Resource-Policy': 'same-origin',
        'Permissions-Policy': 'camera=(), microphone=(), display-capture=()',
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
      })
      res.end(req.method === 'HEAD' ? undefined : page)
    })
    server.on('error', e => {
      console.error(e.message)
      process.exitCode = 1
    })
    server.listen(port, '127.0.0.1', () =>
      console.log('Veyra Studio · http://127.0.0.1:' + server.address().port + '/start.html'),
    )
  }
} catch (e) {
  console.error(e.message)
  process.exitCode = 1
}
