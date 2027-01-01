import { esc } from '../hud.mjs'
import { invite, driverTag, mapNumber } from './meta.mjs'

function panel(host, title, content) {
  const el = document.createElement('dialog')
  el.className = 'cm-sheet'
  el.setAttribute('aria-labelledby', 'cm-panel-title')
  el.innerHTML = `<section><header><h2 id="cm-panel-title">${esc(title)}</h2><button type="button" data-dismiss aria-label="Close">×</button></header>${content}</section>`
  host.ui.append(el)
  el.addEventListener('close', () => el.remove(), { once: true })
  el.addEventListener('keydown', e => e.stopPropagation())
  el.querySelector('[data-dismiss]').onclick = () => el.close()
  el.showModal()
  return el
}

export function description(host, map, open) {
  const source = map.source
  const line =
    source?.name && mapNumber(source.id)
      ? `<button type="button" data-source>Based on ${esc(source.name)} · by ${esc(source.author)}</button>`
      : ''
  const el = panel(host, map.name, (map.description ? `<p>${esc(map.description)}</p>` : '') + line)
  const original = el.querySelector('[data-source]')
  if (original)
    original.onclick = () => {
      el.close()
      open(source.id)
    }
}

export function shareChoices(host, map, tag) {
  if (!mapNumber(map.id)) return
  const own = map.targets?.me
  const challenge = driverTag(tag) && own?.tag === tag && own?.time > 0
  const native = !!navigator.share && host.settings().touch
  const el = panel(
    host,
    'Share map',
    `<p>${esc(map.name)}</p>
    ${challenge ? `<label class="cm-check"><input type="checkbox">Challenge friends to beat ${host.time(own.time)}</label>` : ''}
    <input readonly aria-label="Link to this map" spellcheck="false">
    <footer><button type="button" data-copy>Copy link</button>
    ${native ? '<button type="button" data-share>Share</button>' : ''}</footer>`,
  )
  const check = el.querySelector('input[type=checkbox]'),
    field = el.querySelector('[readonly]')
  const refresh = () => (field.value = invite(location.href, map.id, check?.checked ? tag : ''))
  refresh()
  if (check) check.onchange = refresh
  el.querySelector('[data-copy]').onclick = async () => {
    try {
      await navigator.clipboard.writeText(field.value)
      el.close()
      host.notice('Link copied')
    } catch {
      field.focus()
      field.select()
    }
  }
  if (native)
    el.querySelector('[data-share]').onclick = async () => {
      try {
        await navigator.share({
          title: 'Rover Rally',
          text: check?.checked ? map.name + ' · Beat my lap ' + host.time(own.time) : map.name,
          url: field.value,
        })
        el.close()
      } catch (error) {
        if (error?.name !== 'AbortError') {
          field.focus()
          field.select()
        }
      }
    }
}
