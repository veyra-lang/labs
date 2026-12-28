import { storage, offlineURL } from './files.mjs'
import { readAsset } from './store.mjs'

const keys = storage(self.registration.scope)
// Every editor document is self-contained. No client reload, redirect or
// navigation occurs when a newer worker takes control of an open editor.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()))
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))
self.addEventListener('fetch', event => {
  const name = offlineURL(event.request, keys)
  if (!name) return
  event.respondWith(
    readAsset(keys, name)
      .catch(() => null)
      .then(file =>
        file ? new Response(file.data, { headers: file.headers }) : fetch(event.request),
      ),
  )
})
