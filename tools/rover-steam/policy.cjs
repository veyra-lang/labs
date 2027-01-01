'use strict'
// Do not translate renderer paths into host paths. Resolve an exact entry
// of the signed game inventory, under one read-only origin.
const { readFile } = require('node:fs/promises')
const { join } = require('node:path')
const { createHash } = require('node:crypto')
const { URL_RALLY } = require('./verify.cjs')
const START = 'rover://app/index.html'
const FIRST = 'rover://app/'
const TYPES = {
  html: 'text/html; charset=utf-8',
  json: 'application/json; charset=utf-8',
  webmanifest: 'application/manifest+json',
  js: 'text/javascript; charset=utf-8',
  wasm: 'application/wasm',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
}
const HASH = /^sha256-[A-Za-z0-9+/]{43}=$/
const asset =
  /^(?:index\.html|rover-sw\.js|manifest\.webmanifest|rally\.wasm|pack\/(?:[A-Za-z0-9_-][\w.-]*\.(?:png|webp|jpg|js|wasm|wav|mp3)|i18n-[a-zA-Z-]+\.json)|assets\/(?:road|pit|scout|audio)\/[A-Za-z0-9_-][\w.-]*\.(?:png|webp|jpg|wav|mp3))$/
function validId(id) {
  return Number.isSafeInteger(id) && id > 0 && id <= 0xffffffff && id !== 480
}
function settings(raw) {
  if (
    !raw ||
    typeof raw.preview !== 'boolean' ||
    (raw.preview ? raw.appId !== 0 : !validId(raw.appId))
  )
    throw Error('Build an offline preview or provide a registered Steam AppID.')
  if (
    raw.preview ? raw.server !== null : raw.server !== URL_RALLY || !URL_RALLY?.startsWith('wss://')
  )
    throw Error('Invalid race server configuration.')
  if (!HASH.test(raw.inventory)) throw Error('Missing game inventory.')
  return Object.freeze({ ...raw })
}
const hash = data => 'sha256-' + createHash('sha256').update(data).digest('base64')
function inventory(raw) {
  const { version, files } = JSON.parse(raw)
  if (!Array.isArray(files) || !/^\d+\.\d+\.\d+$/.test(version))
    throw Error('Invalid Rover Rally inventory.')
  const index = new Map()
  for (const [file, digest] of files) {
    if (
      typeof file !== 'string' ||
      !asset.test(file) ||
      file.includes('..') ||
      !HASH.test(digest) ||
      index.has(file)
    )
      throw Error('Invalid Rover Rally asset.')
    index.set(file, digest)
  }
  for (const file of ['index.html', 'rally.wasm', 'pack/rover.wasm', 'manifest.webmanifest'])
    if (!index.has(file)) throw Error('Missing local game resource: ' + file)
  return { version, index }
}
function fileFor(url, version, index) {
  if (!url.startsWith(FIRST)) return null
  const raw = url.slice(FIRST.length)
  const mark = raw.indexOf('?')
  if (mark !== -1 && raw.slice(mark) !== '?v=' + version) return null
  const name = mark === -1 ? raw : raw.slice(0, mark)
  if (name === 'index.html' && url !== START) return null
  return index.has(name) ? name : null
}
// Chromium can request a byte range before seeking in an audio clip.
function rangeOf(text, length) {
  if (!text) return [0, length]
  const a = /^bytes=(\d*)-(\d*)$/.exec(text)
  if (!a || (!a[1] && !a[2])) return null
  const start = a[1] ? Number(a[1]) : Math.max(0, length - Number(a[2]))
  const end = a[1] && a[2] ? Math.min(length, Number(a[2]) + 1) : length
  return start >= end || start >= length ? null : [start, end]
}
async function localGame(folder, config) {
  const meta = await readFile(join(folder, 'offline.json'))
  if (hash(meta) !== config.inventory)
    throw Error('The game inventory has changed. Verify the installation.')
  const { version, index } = inventory(meta)
  index.set('offline.json', config.inventory)
  const verified = new Set(['offline.json'])
  function allowed({ url, resourceType }) {
    if (resourceType === 'mainFrame') return url === START
    if (resourceType === 'subFrame') return false
    if (resourceType === 'webSocket') return !config.preview && url === config.server
    return (
      !!fileFor(url, version, index) || url.startsWith('blob:' + FIRST) || url.startsWith('data:')
    )
  }
  async function serve({ url, method, headers }) {
    const name = fileFor(url, version, index)
    if (!name) return new Response(null, { status: 404 })
    if (method !== 'GET' && method !== 'HEAD') return new Response(null, { status: 405 })
    try {
      const body = name === 'offline.json' ? meta : await readFile(join(folder, name))
      // app.asar is immutable for this process. Check large assets only
      // when requested and never retain decoded images in the main process.
      if (!verified.has(name)) {
        if (index.get(name) !== hash(body)) return new Response(null, { status: 500 })
        verified.add(name)
      }
      const partial = headers.get('range')
      const part = rangeOf(partial, body.length)
      if (!part)
        return new Response(null, {
          status: 416,
          headers: { 'Content-Range': 'bytes */' + body.length },
        })
      const [start, end] = part
      const out = {
        'Content-Type': TYPES[name.slice(name.lastIndexOf('.') + 1)],
        'Content-Length': String(end - start),
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Cross-Origin-Resource-Policy': 'same-origin',
      }
      if (partial) out['Content-Range'] = 'bytes ' + start + '-' + (end - 1) + '/' + body.length
      if (name === 'index.html') {
        // The signed HTML retains its single-script hash and wasm policy.
        out['Content-Security-Policy'] =
          "frame-ancestors 'none'; frame-src 'none'; connect-src 'self' blob: data:" +
          (config.preview ? '' : ' ' + config.server)
        out['Permissions-Policy'] = 'camera=(), microphone=(), geolocation=(), usb=(), serial=()'
      }
      return new Response(method === 'HEAD' ? null : body.subarray(start, end), {
        headers: out,
        status: partial ? 206 : 200,
      })
    } catch {
      return new Response(null, { status: 500 })
    }
  }
  return { allowed, serve }
}
function shortcut(input) {
  if (input.type !== 'keyDown' || input.isAutoRepeat || input.control || input.meta || input.shift)
    return false
  return (input.key === 'F11' && !input.alt) || (input.alt === true && input.key === 'Enter')
}
module.exports = {
  START,
  FIRST,
  validId,
  settings,
  hash,
  inventory,
  fileFor,
  rangeOf,
  localGame,
  shortcut,
}
