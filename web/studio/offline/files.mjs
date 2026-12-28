// Public, immutable Studio shell only. Do not extend this list with source
// projects, saves, query parameters, foreign URLs or visitor-provided data.
export const pages = ['start.html', 'index.html', 'play.html', 'rollback.html']
export const icons = [
  'studio-180.png',
  'studio-192.png',
  'studio-512.png',
  'studio-maskable-512.png',
]
export const files = [...pages, 'manifest.json', ...icons]
export const format = 'veyra.studio.offline.1'
export const inventory = 'offline-files.json'
export const script = 'studio-worker.js'

export function storage(base) {
  const scope = new URL('./', base).href
  const absolute = name => new URL(name, scope).href
  return {
    scope,
    absolute,
    database: 'veyra-studio-offline-v1:' + new URL(scope).pathname,
    key: absolute(inventory),
  }
}

export function offlineURL(request, keys) {
  if (request.method !== 'GET' || request.headers.has('range')) return
  // Only serve the browser's own navigation, manifest and icon requests.
  // An explicit refresh uses fetch(), so it always reaches the server.
  if (request.mode !== 'navigate' && !['manifest', 'image'].includes(request.destination)) return
  const url = new URL(request.url)
  url.search = ''
  url.hash = ''
  if (url.href === keys.scope && request.mode === 'navigate') return 'index.html'
  if (!url.href.startsWith(keys.scope)) return
  const file = url.href.slice(keys.scope.length)
  if (
    request.mode === 'navigate'
      ? !pages.includes(file)
      : file !== 'manifest.json' && !icons.includes(file)
  )
    return
  return file
}
