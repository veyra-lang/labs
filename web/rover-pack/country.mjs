import { countryCode, regions } from './regions.mjs'
import { esc } from './hud.mjs'

let current = ''
let names
const language = () =>
  globalThis.document?.documentElement.lang || globalThis.navigator?.language || 'en'
function languages() {
  const locale = language()
  if (current !== locale) {
    current = locale
    try {
      names = new Intl.DisplayNames([locale, 'en'], { type: 'region' })
    } catch {
      names = null
    }
  }
  return names
}

export function countryName(code) {
  return countryCode(code) ? languages()?.of(code) || code : ''
}

// A regional indicator pair uses the system emoji font. Unknown codes never
// get a placeholder flag. Devices with no flag font can still read the code.
export function flag(value) {
  const code = countryCode(value)
  if (!code) return ''
  const text = esc(countryName(code))
  const emoji = String.fromCodePoint(127397 + code.charCodeAt(0), 127397 + code.charCodeAt(1))
  return `<bdi class="country-flag" dir="ltr" lang="en" translate="no" role="img" data-country="${code}" title="${text}" aria-label="${text}">${emoji}</bdi>`
}

// An explicit region on the browser locale is a suggestion in the picker,
// never a location signal. Do not maximize a language or send the locale.
export function suggested(locale) {
  try {
    return countryCode(new Intl.Locale(locale).region)
  } catch {
    return ''
  }
}

export function flagButton(row, edit = false) {
  const code = countryCode(row?.country)
  if (!code && !edit) return ''
  const badge = code ? flag(code) + `<bdi dir="ltr">${code}</bdi>` : 'Flag'
  return edit
    ? `<button type="button" data-act="country" aria-label="Choose country flag${code ? ', ' + esc(countryName(code)) : ''}" class="pilot-country" aria-haspopup="dialog">${badge}<svg viewBox="0 0 10 6" aria-hidden="true"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.75"/></svg></button>`
    : `<span class="pilot-country">${badge}</span>`
}

const simplify = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
function countryNames() {
  let english
  try {
    english = new Intl.DisplayNames('en', { type: 'region' })
  } catch {
    // Current browser only displays region codes.
  }
  return regions
    .map(code => {
      const name = countryName(code)
      return { code, name, filter: simplify([code, name, english?.of(code)].join(' ')) }
    })
    .sort((a, b) => a.name.localeCompare(b.name))
}

export async function chooseCountry(host, pack, saved) {
  const { ui } = host
  const net = pack.net
  if (ui.querySelector('dialog[open]')) return
  if (!net?.state.features.countries) return host.notice('Connect to change your flag.')
  const dialog = document.createElement('dialog')
  dialog.className = 'flag-sheet'
  dialog.setAttribute('aria-label', 'Country flag')
  dialog.innerHTML = `<header><h2>Country flag</h2><button type="button" data-dismiss>Cancel</button></header>
   <p data-status role="status">Loading your flag…</p>`
  ui.append(dialog)
  const $ = key => dialog.querySelector(key)
  const alive = () => dialog.open && dialog.isConnected
  const stop = () => dialog.close()
  dialog.onclose = () => dialog.remove()
  dialog.onkeydown = event => event.stopPropagation()
  $('[data-dismiss]').onclick = stop
  dialog.showModal()

  let initial
  try {
    initial = await net.country()
  } catch (e) {
    if (alive()) $('[data-status]').textContent = e.message || 'Could not load your flag.'
    return
  }
  if (!alive()) return
  if (!initial.tag || initial.tag !== net.me?.tag) return stop()
  const all = countryNames()
  const auto = countryCode(initial.detected)
  const suggestion = !auto && suggested(navigator.language)
  let mode = initial.mode
  let code = countryCode(initial.country)
  let selected = mode === 'manual' ? code : mode
  let busy = false
  const option = (id, icon, title, detail) =>
    `<button type="button" data-pick="${id}" aria-pressed="${id === selected}">
    ${icon}<span dir="auto">${esc(title)}${detail ? '<small>' + esc(detail) + '</small>' : ''}</span></button>`
  const choices =
    option(
      'auto',
      auto ? flag(auto) : host.icon('online'),
      'Auto',
      auto ? countryName(auto) : 'No country detected',
    ) + option('hidden', host.icon('lock'), 'Hide flag', 'Private')
  $('[data-status]').remove()
  dialog.insertAdjacentHTML(
    'beforeend',
    `<div class="flag-options">${choices}</div>
    <input type="search" aria-label="Find country" placeholder="Search country or code" maxlength="60" autocomplete="off" spellcheck="false" dir="auto">
    <div class="flag-list scroll" role="group" aria-label="Country or territory"></div>
    <p data-status role="status"></p>
    <button type="button" class="flag-save" data-save></button>`,
  )
  const list = $('.flag-list')
  const status = $('[data-status]')
  const save = $('[data-save]')
  const search = $('input')
  function show() {
    const term = simplify(search.value.trim())
    const first = !term && (selected.length === 2 ? selected : suggestion)
    const order = first
      ? [all.find(r => r.code === first), ...all.filter(r => r.code !== first)]
      : all
    const visible = order.filter(r => r.filter.includes(term))
    if (term.length === 2)
      visible.sort(
        (a, b) => Number(b.code.toLowerCase() === term) - Number(a.code.toLowerCase() === term),
      )
    list.innerHTML =
      visible
        .map(({ code: id, name }) =>
          option(
            id,
            flag(id),
            name,
            !term && id === suggestion && mode !== 'manual' ? 'Suggested by your device' : id,
          ),
        )
        .join('') || '<p>No matching country</p>'
    list.scrollTop = 0
  }
  function refresh() {
    for (const button of dialog.querySelectorAll('[data-pick]'))
      button.setAttribute('aria-pressed', String(button.dataset.pick === selected))
    const title = mode === 'hidden' ? 'Hide flag' : code ? countryName(code) : 'Auto'
    save.innerHTML =
      flag(code) +
      '<span>Save · ' +
      (code
        ? '<bdi class="flag-country">' +
          esc(title) +
          '</bdi><bdi class="flag-code">' +
          code +
          '</bdi>'
        : esc(title)) +
      '</span>' +
      host.icon('check')
    save.disabled = busy || (initial.mode === mode && initial.country === code)
    status.textContent =
      mode === 'hidden'
        ? 'Hides your flag and removes old records from country totals until you show it again. New records keep no flag.'
        : (mode === 'auto' ? 'Uses your connection when available. ' : '') +
          'Your flag is public. Past records keep their original flag.'
    if (mode === 'auto') {
      const credit = document.createElement('a')
      credit.href = 'https://db-ip.com/'
      credit.target = '_blank'
      credit.rel = 'noopener noreferrer'
      credit.textContent = 'IP Geolocation by DB-IP'
      status.append(' ', credit)
    }
  }
  dialog.addEventListener('click', e => {
    const option = e.target.closest('[data-pick]')
    if (busy || !option) return
    selected = option.dataset.pick
    mode = selected.length === 2 ? 'manual' : selected
    code = mode === 'auto' ? auto : mode === 'manual' ? selected : ''
    refresh()
  })
  search.oninput = show
  save.onclick = async () => {
    if (busy) return
    if (initial.tag !== net.me?.tag) return stop()
    busy = true
    refresh()
    status.textContent = 'Saving…'
    try {
      const reply = await net.country({
        mode,
        tag: initial.tag,
        ...(mode === 'manual' ? { country: code } : {}),
      })
      if (!alive()) return
      stop()
      if (net.me?.tag !== reply.tag) return
      saved(reply)
      host.notice(mode === 'hidden' ? 'Flag hidden' : 'Country flag saved')
    } catch (e) {
      if (!alive()) return
      busy = false
      refresh()
      status.textContent = e.message || 'Flag not saved. Try again.'
    }
  }
  show()
  refresh()
}
