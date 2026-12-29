export const $ = id => document.getElementById(id)
export const number = (n, precision = 0) =>
  n.toLocaleString('en-US', { maximumFractionDigits: precision })
export const set = (id, value) => {
  const el = $(id)
  if (el.textContent !== String(value)) el.textContent = value
}
export function setup(refresh) {
  $('help').onclick = () => $('guide').showModal()
  for (const close of document.querySelectorAll('[data-close]'))
    close.onclick = () => close.closest('dialog').close()
  for (const dialog of document.querySelectorAll('dialog'))
    dialog.addEventListener('click', event => {
      if (event.target !== dialog) return
      const r = dialog.getBoundingClientRect()
      if (
        event.clientX < r.left ||
        event.clientX > r.right ||
        event.clientY < r.top ||
        event.clientY > r.bottom
      )
        dialog.close()
    })
  refresh()
}
// WebKit resolves a Blob worker URL asynchronously after construction.
// All workers on a page share this one immutable program until pagehide.
let workerURL
window.addEventListener('pagehide', () => {
  if (workerURL) URL.revokeObjectURL(workerURL)
  workerURL = undefined
})
export function startWorker() {
  workerURL ??= URL.createObjectURL(new Blob([__RELAY_WORKER__], { type: 'text/javascript' }))
  return new Worker(workerURL, { name: 'Veyra' })
}
export function openSocket(path) {
  if (!__RELAY_SERVER__) throw Error('WebSocket host required')
  const url = new URL(path, location.origin)
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
  return new WebSocket(url)
}
