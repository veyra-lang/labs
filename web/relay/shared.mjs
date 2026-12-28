export const $ = id => document.getElementById(id)
const search = new URLSearchParams(location.search)
let ru =
  search.get('lang') === 'ru' ||
  (search.get('lang') !== 'en' && navigator.language.toLowerCase().startsWith('ru'))
export const locale = () => (ru ? 'ru' : 'en')
export const t = (en, rus) => (ru ? rus : en)
export const number = (n, precision = 0) =>
  n.toLocaleString(ru ? 'ru-RU' : 'en-US', { maximumFractionDigits: precision })
export const set = (id, value) => {
  const el = $(id)
  if (el.textContent !== String(value)) el.textContent = value
}
export function localize(root = document) {
  for (const el of root.querySelectorAll('[data-ru]')) {
    if (!('en' in el.dataset)) el.dataset.en = el.textContent
    el.textContent = t(el.dataset.en, el.dataset.ru)
  }
  for (const el of root.querySelectorAll('[data-label-ru]')) {
    if (!('labelEn' in el.dataset)) el.dataset.labelEn = el.getAttribute('aria-label')
    el.setAttribute('aria-label', t(el.dataset.labelEn, el.dataset.labelRu))
  }
}
export function setup(refresh) {
  function translate() {
    document.documentElement.lang = locale()
    localize()
    set('language', t('RU', 'EN'))
    $('language').setAttribute(
      'aria-label',
      t('RU · Переключить на русский', 'EN · Switch to English'),
    )
    refresh()
  }
  $('language').onclick = () => {
    ru = !ru
    try {
      const url = new URL(location.href)
      url.searchParams.set('lang', locale())
      history.replaceState(history.state, '', url)
    } catch {}
    translate()
  }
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
  translate()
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
