import { crc32, deflateSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { buildGame } from '../index.mjs'
import { pretty, put, sha, xml } from './common.mjs'

// Make the launcher icon stable across rules edits. RGB has no alpha channel,
// so the iOS app icon and the web and Android icons share one source.
export function gameIcon(size, input) {
  const tones = {
    morning: [
      [21, 83, 67],
      [86, 175, 126],
      [255, 199, 82],
    ],
    midnight: [
      [21, 19, 66],
      [104, 82, 154],
      [255, 215, 146],
    ],
    dusk: [
      [70, 37, 67],
      [211, 95, 86],
      [255, 221, 122],
    ],
    water: [
      [7, 58, 87],
      [24, 174, 168],
      [255, 177, 76],
    ],
    paper: [
      [95, 45, 21],
      [201, 110, 39],
      [255, 230, 124],
    ],
    slate: [
      [9, 34, 40],
      [29, 95, 108],
      [128, 245, 200],
    ],
  }
  const [base, glint, accent] = tones[input.project.theme ?? input.project.surface] ?? [
    [12, 27, 53],
    [42, 100, 119],
    [255, 192, 87],
  ]
  function word(value) {
    const result = Buffer.alloc(4)
    result.writeUInt32BE(value)
    return result
  }
  function chunk(name, data) {
    const body = Buffer.concat([Buffer.from(name), data])
    return Buffer.concat([word(data.length), body, word(crc32(body))])
  }
  const stride = 1 + 3 * size
  const pixels = Buffer.alloc(stride * size)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size,
        v = (y + 0.5) / size
      const light = Math.max(0, 1 - Math.hypot(u - 0.18, v - 0.12))
      const dx = Math.abs(u - 0.5)
      const band = Math.abs(dx - (0.82 - v) * 0.49)
      const mark =
        (v >= 0.245 && v <= 0.815 && band < 0.092) || (v > 0.62 && dx < 0.073 && v < 0.832)
      const dot = Math.hypot(u - 0.5, v - 0.29) < 0.072
      const rgb = dot
        ? accent
        : mark
          ? [221, 255, 245]
          : base.map((value, i) => value + (glint[i] - value) * light)
      const n = y * stride + 1 + 3 * x
      for (let i = 0; i < 3; i++) pixels[n + i] = Math.round(rgb[i])
    }
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([word(size), word(size), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(pixels)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

export function browserGame(input) {
  const { html, bytes } = buildGame(input.project)
  const touch = input.stage
    ? ['left', 'right', ...(input.project.mode === '2d' ? [] : ['up', 'down']), 'jump']
    : input.project.actions.filter(a => a.touch !== 'none').map(a => a.id)
  const profile = {
    kind: input.stage ? 'stage' : 'board',
    touch,
    pointer: !input.stage,
    portrait: input.project.portrait === 'rotate' ? 'rotate directions with the board' : 'fit',
    controls: input.stage
      ? 'Independent contacts for walking and jumping. Releasing one finger keeps the others active.'
      : 'Use the board for direct taps. Directional input and action buttons keep separate contacts.',
    lifecycle: 'Clear pressed input on blur. Stop simulation while hidden.',
  }
  // The host may reserve system gesture edges before laying out the WebView.
  // Keep the entire hit area within the remaining viewport, even in landscape.
  const style = `<style>
@media (pointer:coarse) {
  .gamepad button[data-control], .pad-controls button[data-control], #play, #again, #pause, #restart {
    min-width:48px;min-height:48px;touch-action:manipulation;
  }
  .gamepad .direction-pad {
    grid-template-columns:repeat(3,48px);grid-template-rows:repeat(2,48px);gap:3px;
  }
  .gamepad button[data-control], .pad-controls button[data-control] {touch-action:none}
  .pad-controls {transform:none;width:100%}
  canvas {touch-action:none;-webkit-touch-callout:none}
  button {-webkit-tap-highlight-color:transparent}
}
html {overscroll-behavior:none}
</style>`
  const page = html
    .replace(/<title>[^<]*<\/title>/, () => '<title>' + xml(input.name) + '</title>')
    .replace('</head>', style + '</head>')
  return { page, profile, bytes, wasm: sha(bytes) }
}

export function exportWeb(dir, game, input) {
  const registration = `if ('serviceWorker' in navigator && window.isSecureContext && /^https?:$/.test(location.protocol)) {
  navigator.serviceWorker.register('./sw.js', {scope:'./'}).catch(error=>console.warn('Offline cache unavailable',error))
}`
  const policy = createHash('sha256').update(registration).digest('base64')
  if (!game.page.includes("script-src 'self' "))
    throw Error('Standalone template has an unexpected script policy.')
  const html = game.page
    .replace("default-src 'none';", "default-src 'none'; manifest-src 'self';")
    .replace("script-src 'self' ", "script-src 'self' 'sha256-" + policy + "' ")
    .replace(
      '</head>',
      '<link rel="manifest" href="./game.webmanifest"><link rel="apple-touch-icon" href="./icon-192.png"></head>',
    )
    .replace('</body>', () => '<script>' + registration + '</script></body>')
  const icons = [192, 512].map(size => ({
    src: 'icon-' + size + '.png',
    sizes: size + 'x' + size,
    type: 'image/png',
  }))
  const iconHashes = []
  for (const [i, size] of [192, 512].entries()) {
    const data = gameIcon(size, input)
    iconHashes.push(sha(data))
    put(dir, icons[i].src, data)
  }
  const manifest = {
    name: input.name,
    short_name: Array.from(input.name).slice(0, 20).join(''),
    start_url: './',
    id: './',
    scope: './',
    display: 'standalone',
    background_color: '#0c1b35',
    theme_color: '#0c1b35',
    icons,
  }
  put(dir, 'game.webmanifest', pretty(manifest))
  put(dir, 'index.html', html)
  put(
    dir,
    'sw.js',
    `const base = self.registration.scope
const prefix = 'veyra:' + base + '#'
const id = prefix + '${sha(html + pretty(manifest) + iconHashes.join(''))}'
const shell = ['./index.html','./game.webmanifest','./icon-192.png','./icon-512.png']
self.addEventListener('install', event => event.waitUntil((async () => {
    const cache = await caches.open(id)
    await cache.addAll(shell)
    await self.skipWaiting()
})()))
self.addEventListener('activate', event => event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name.startsWith(prefix) && name !== id) await caches.delete(name)
    await self.clients.claim()
})()))
self.addEventListener('fetch', event => {
    if (event.request.method !== 'GET' || !event.request.url.startsWith(base)) return
    const address = event.request.url.split('?')[0]
    const file = address === base ? './index.html' : shell.find(f => new URL(f,base).href === address)
    if (file) event.respondWith(caches.open(id).then(cache => cache.match(file)).then(hit => hit || fetch(event.request)))
})
`,
  )
  return {
    type: 'web',
    entry: 'index.html',
    offline: true,
    serviceWorker: 'sw.js',
    wasm: game.wasm,
  }
}
