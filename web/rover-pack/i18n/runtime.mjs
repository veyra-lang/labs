import { clientAccount, steam } from '../mini/identity.mjs'
import { releasePath } from '../version.mjs'
import {
  dictionaryFile,
  languages,
  preferenceKey,
  resolveLanguage,
  supportedLanguage,
} from './languages.mjs'
import { checkedTranslations, translator } from './phrases.mjs'
import { localize } from './view.mjs'

let runtime
const plain = translator('en', {})
export const locale = () => runtime?.state.language ?? 'en'
export const translated = value =>
  runtime?.state.language && runtime.state.language !== 'en' ? runtime.text.translate(value) : value
export const t = (key, args) => (runtime?.text ?? plain).format(key, args)
export const setLanguage = tag => runtime?.change(tag, true)
export const refreshLanguage = () => runtime?.change(runtime.state.preferred, false)

function preference() {
  try {
    return supportedLanguage(localStorage.getItem(preferenceKey)) || 'auto'
  } catch {
    return 'auto'
  }
}

export function language(host, pack) {
  const { ui } = host
  if (!ui || typeof document === 'undefined') return
  const view = localize(ui)
  // The host reuses each of its HUD labels across ticks. A lap title only
  // needs a new translation at the lap boundary or after changing language.
  const labels = new WeakMap()
  function hud(node, raw) {
    if (state.language === 'en') return raw
    const old = labels.get(node)
    if (old?.tag === state.language && old.raw === raw) return old.message
    const message = raw.startsWith('Watching · ') ? t('Watching') + raw.slice(8) : translated(raw)
    labels.set(node, { raw, tag: state.language, message })
    return message
  }
  const state = { preferred: preference(), language: 'en', source: 'default' }
  let serial = 0,
    request = null,
    last = null
  function picker() {
    const option = (id, name) =>
      '<option value="' +
      id +
      '"' +
      (id === state.preferred ? ' selected' : '') +
      '>' +
      name +
      '</option>'
    return (
      '<label class="rr-language"><span>Language</span><select aria-label="Language" data-language>' +
      option('auto', 'Auto') +
      languages.map(pair => option(...pair)).join('') +
      '</select></label>'
    )
  }
  function sync() {
    for (const picker of ui.querySelectorAll('select[data-language]')) {
      picker.value = state.preferred
      picker.options[0].textContent = t('Auto')
    }
  }
  async function load(id) {
    if (id === 'en') return plain
    if (state.language === id) return runtime.text
    if (last?.id === id) return last.text
    request = new AbortController()
    const signal = request.signal
    const timer = setTimeout(() => request?.signal === signal && request.abort(), 8000)
    try {
      const response = await fetch(releasePath(dictionaryFile(id)), {
        signal,
        mode: 'same-origin',
        credentials: 'omit',
      })
      if (!response.ok) throw Error('Language unavailable')
      return translator(id, checkedTranslations(await response.json()))
    } finally {
      clearTimeout(timer)
    }
  }
  async function change(preferred, save) {
    if (preferred !== 'auto' && !languages.some(([id]) => preferred === id)) return false
    const next = resolveLanguage(
      preferred,
      steam ? '' : globalThis.RoverTelegram?.language,
      [...(navigator.languages ?? []), navigator.language],
      steam ? clientAccount.language : '',
    )
    const task = ++serial
    request?.abort()
    request = null
    let text
    try {
      text = await load(next.language)
    } catch {
      if (task !== serial) return false
      sync()
      if (save) host.notice?.('Language unavailable. Try again when online.')
      return false
    }
    if (task !== serial) return false
    if (state.language !== 'en' && state.language !== next.language)
      last = { id: state.language, text: runtime.text }
    Object.assign(state, next)
    runtime.text = text
    if (save) {
      try {
        if (preferred === 'auto') localStorage.removeItem(preferenceKey)
        else localStorage.setItem(preferenceKey, preferred)
      } catch {
        /* Private browsing can still switch for this session. */
      }
    }
    const root = document.documentElement
    root.lang = state.language
    root.dir = state.language === 'fa' ? 'rtl' : 'ltr'
    view.change(text, state.language, host.screen?.())
    sync()
    window.dispatchEvent(new CustomEvent('rover-language', { detail: { ...state } }))
    return true
  }
  ui.addEventListener(
    'change',
    event => {
      if (!event.target.matches?.('[data-language]')) return
      event.stopPropagation()
      void setLanguage(event.target.value)
    },
    true,
  )
  runtime = pack.language = {
    state,
    change,
    text: plain,
    picker,
    hud,
    screen: view.screen,
    scan: view.scan,
    t,
    locale,
    refreshLanguage,
    setLanguage,
  }
  window.addEventListener('languagechange', () => {
    if (state.preferred === 'auto') void refreshLanguage()
  })
  window.addEventListener('storage', e => {
    if (e.key === preferenceKey) void change(preference(), false)
  })
  void refreshLanguage()
}
