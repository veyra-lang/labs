import { offlineStudio } from './download.mjs'

const $ = id => document.getElementById('offline' + (id ? '-' + id : ''))
const open = $(),
  dialog = $('dialog'),
  action = $('action'),
  remove = $('remove'),
  install = $('install')
const state = $('state'),
  size = $('size'),
  progress = $('progress')
const supported =
  globalThis.isSecureContext &&
  'serviceWorker' in navigator &&
  'indexedDB' in globalThis &&
  globalThis.crypto?.subtle
const api = supported ? offlineStudio() : null
let data = { ready: false },
  job,
  event,
  update,
  inspecting = false,
  confirm = false,
  notice = '',
  sequence = 0
let installed = matchMedia('(display-mode:standalone)').matches || !!navigator.standalone

const ru = () => document.documentElement.lang === 'ru'
const tr = (en, local) => (ru() ? local : en)
const volume = bytes =>
  (bytes / 1e6).toLocaleString(ru() ? 'ru-RU' : 'en-US', { maximumFractionDigits: 1 }) +
  tr(' MB', ' МБ')
const labels = {
  missing: [
    'Save a copy while connected to the internet.',
    'Скачай редакторы, пока есть интернет.',
  ],
  saved: [
    'Ready offline. Reopen Studio in this browser to keep working.',
    'Готово. В этом браузере Studio откроется без интернета.',
  ],
  current: ['You have the latest version.', 'У тебя последняя версия.'],
  newer: [
    'An update is available. Open projects keep running until you close them.',
    'Есть обновление. Открытые проекты продолжат работать до закрытия.',
  ],
  updated: [
    'Updated. Reopen Studio to use the new version. Your open editors are unchanged.',
    'Обновлено. Открой Studio заново, чтобы увидеть новую версию. Открытые редакторы продолжают работать.',
  ],
  incomplete: [
    'Some files are missing. Reconnect and save a new copy.',
    'Часть файлов отсутствует. Подключись к интернету и скачай их заново.',
  ],
  deleting: [
    'Remove both offline editors? Your projects and any installed app icon will stay.',
    'Удалить оба скачанных редактора? Проекты и значок приложения останутся.',
  ],
  removed: [
    'Offline files removed. Your projects are still on this device.',
    'Файлы для работы без сети удалены. Проекты остались на устройстве.',
  ],
  disabled: [
    'Offline storage requires HTTPS and a supported browser.',
    'Для работы без сети нужен HTTPS и браузер с поддержкой автономного хранения.',
  ],
  denied: [
    'Storage is unavailable. Check this site’s storage permissions.',
    'Хранилище недоступно. Проверь разрешения браузера для этого сайта.',
  ],
  scope: [
    'This folder already uses another offline service. Its files are unchanged.',
    'Эту папку уже обслуживает другая программа. Её файлы не изменены.',
  ],
  connection: [
    'Download failed. Check the connection and try again.',
    'Загрузка не удалась. Проверь соединение и попробуй снова.',
  ],
  integrity: [
    'The files do not match one release. Wait a moment and try again.',
    'Файлы относятся к разным версиям. Немного подожди и попробуй снова.',
  ],
  quota: [
    'There is not enough space. Free some storage, then try again.',
    'Недостаточно места. Освободи немного памяти и повтори загрузку.',
  ],
  cancelled: ['Download cancelled.', 'Загрузка отменена.'],
  previous: ['The previous copy is still ready.', 'Предыдущая версия по-прежнему доступна.'],
  checking: ['Checking for updates…', 'Проверяем обновления…'],
  removing: ['Removing offline files…', 'Удаляем файлы…'],
  loading: ['Checking saved files…', 'Проверяем файлы…'],
  downloading: ['Downloading and checking files…', 'Загружаем и проверяем файлы…'],
  dismissed: [
    'Installation cancelled. Your offline files are still saved.',
    'Установка отменена. Скачанные файлы остались на устройстве.',
  ],
  accepted: [
    'Installation requested. The browser will finish adding Studio.',
    'Запрос на установку отправлен. Браузер завершит установку Studio.',
  ],
  installed: ['Studio is installed.', 'Studio установлена.'],
  installHelp: [
    'Open the browser menu to install Studio. See the instructions below.',
    'Открой меню браузера. Инструкция по установке есть ниже.',
  ],
}
const label = key => tr(...labels[key])
const problems = [
  'connection',
  'integrity',
  'quota',
  'denied',
  'scope',
  'disabled',
  'incomplete',
  'cancelled',
]
function render() {
  const busy = !!job || inspecting
  const mode = !api
    ? 'disabled'
    : (job?.kind ??
      (inspecting
        ? 'loading'
        : confirm
          ? 'deleting'
          : notice ||
            (update ? 'newer' : data.ready ? 'saved' : data.partial ? 'incomplete' : 'missing')))
  const issue = problems.includes(mode)
  // On failure or cancellation, identify the copy still available offline.
  const release = mode === 'newer' ? update : data.record
  const amount = volume(release?.bytes ?? Number(size.dataset.bytes))
  size.textContent =
    amount + (release ? ' · ' + release.version + ' · ' + release.revision.slice(0, 8) : '')
  open.dataset.ready = String(data.ready)
  dialog.dataset.confirm = String(confirm)
  state.dataset.mode = mode
  state.dataset.tone = issue ? 'issue' : confirm || !data.ready ? 'plain' : 'ready'
  state.textContent = label(mode) + (issue && data.ready ? ' ' + label('previous') : '')
  progress.hidden = mode !== 'downloading'
  action.hidden = !api || mode === 'scope' || mode === 'denied'
  action.disabled = busy
  action.textContent = confirm
    ? tr('Remove files', 'Удалить файлы')
    : update
      ? tr('Save update', 'Скачать обновление')
      : data.ready
        ? tr('Check for updates', 'Проверить обновления')
        : tr('Save offline', 'Скачать для работы без сети')
  remove.hidden = !(data.ready || data.partial) || busy || mode === 'scope'
  remove.textContent = confirm
    ? tr('Keep files', 'Оставить файлы')
    : tr('Remove offline files', 'Удалить скачанные файлы')
  install.hidden = busy || confirm || installed || !event || !data.ready
}

async function inspect() {
  if (!api || job) return
  const id = ++sequence
  inspecting = true
  render()
  try {
    const next = await api.current()
    if (id !== sequence) return
    data = next
    if (update?.revision === data.record?.revision) update = null
  } catch (error) {
    if (id !== sequence) return
    data = { ready: false }
    notice = error.message === 'scope' ? 'scope' : 'denied'
  }
  inspecting = false
  render()
}

async function work(kind, fn) {
  if (job) return
  ++sequence
  const controller = new AbortController()
  job = { kind, controller }
  progress.removeAttribute('value')
  render()
  const timer = setTimeout(() => controller.abort(Error('connection')), 60000)
  try {
    notice = await fn(controller.signal)
  } catch (error) {
    const reason = controller.signal.reason?.message ?? error.message
    notice =
      error.name === 'QuotaExceededError'
        ? 'quota'
        : error.name === 'SecurityError' || error.name === 'NotAllowedError' || kind === 'removing'
          ? 'denied'
          : problems.includes(reason)
            ? reason
            : 'connection'
  } finally {
    clearTimeout(timer)
    job = null
    confirm = false
    render()
  }
}

open.onclick = async () => {
  if (document.querySelector('.preview[data-running=true]'))
    document.getElementById('pause').click()
  notice = ''
  confirm = false
  update = null
  dialog.showModal()
  render()
  await inspect()
}
$('close').onclick = () => dialog.close()
dialog.addEventListener('keydown', e => e.stopPropagation())
dialog.addEventListener('close', () => {
  if (job?.kind === 'downloading' || job?.kind === 'checking')
    job.controller.abort(Error('cancelled'))
  confirm = false
  open.focus({ preventScroll: true })
})
action.onclick = () => {
  if (!api || job || inspecting) return
  if (confirm)
    return work('removing', async () => {
      data = await api.remove()
      update = null
      return 'removed'
    })
  if (data.ready && !update)
    return work('checking', async signal => {
      const latest = await api.latest(signal)
      data = await api.current()
      if (!data.ready) return 'incomplete'
      if (data.record.revision === latest.revision) return 'current'
      update = latest
      return 'newer'
    })
  const updating = data.ready
  return work('downloading', async signal => {
    data = await api.save(signal, (n, bytes) => {
      progress.max = bytes
      progress.value = n
    })
    update = null
    return updating ? 'updated' : 'saved'
  })
}
remove.onclick = () => {
  if (job) return
  confirm = !confirm
  notice = ''
  render()
  if (confirm) remove.focus()
}
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault()
  event = e
  render()
})
install.onclick = async () => {
  if (!event) return
  const request = event
  event = null
  render()
  try {
    await request.prompt()
    const { outcome } = await request.userChoice
    notice = installed ? 'installed' : outcome === 'accepted' ? 'accepted' : 'dismissed'
  } catch {
    notice = 'installHelp'
    $('help').open = true
  }
  render()
}
window.addEventListener('appinstalled', () => {
  installed = true
  notice = 'installed'
  render()
})
new MutationObserver(render).observe(document.documentElement, {
  attributes: true,
  attributeFilter: ['lang'],
})
window.addEventListener('pageshow', inspect)
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    notice = ''
    confirm = false
    inspect()
  }
})
render()
inspect()
