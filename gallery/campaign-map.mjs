// One storage key per game. Saved campaign drafts never touch the classic
// game's save, uploaded file, ticket ledger or personal move history.
import { passport } from './passport.mjs'
const size = 50
const page = 10
const valid = n => Number.isInteger(n) && n >= 1 && n <= size
const key = id => 'veyra.' + id + '.campaign.1'

function read(id) {
  try {
    const bytes = localStorage.getItem(key(id))
    if (!bytes || bytes.length > 30000) return null
    const saved = JSON.parse(bytes)
    if (
      saved.v !== 1 ||
      !Number.isInteger(saved.done) ||
      saved.done < 0 ||
      saved.done > size ||
      !valid(saved.last) ||
      saved.last > saved.done + 1
    )
      return null
    // Stars came later. An older save has none and stays valid.
    saved.stars =
      typeof saved.stars === 'string' && /^[0-3]{50}$/.test(saved.stars)
        ? saved.stars
        : '0'.repeat(size)
    return saved
  } catch {
    return null
  }
}
function link(active) {
  const url = new URL(location.href)
  url.searchParams.delete('level')
  url.hash = ''
  if (active) url.searchParams.set('campaign', '1')
  else url.searchParams.delete('campaign')
  return url.href
}
export function enterCampaign(app) {
  const active = new URLSearchParams(location.search).get('campaign') === '1'
  const brand = app.$('brand')
  app.$('genre').hidden = true
  const mode = document.createElement('a')
  mode.id = 'changeMode'
  mode.href = link(!active)
  mode.textContent = active ? 'Classic' : 'Campaign · 50'
  mode.setAttribute(
    'aria-label',
    active ? 'Return to the classic game' : 'Play the 50-level campaign',
  )
  mode.title = mode.getAttribute('aria-label')
  brand.append(mode)
  document.body.classList.toggle('atlas', active)
  return active
}

export function campaignBook(
  app,
  { chapters, titles, noun, stamps = 'completed', open, medal = 'First try without hints' },
) {
  if (chapters.length !== size / page || titles.length !== size) throw Error('Incomplete campaign')
  const id = app.meta.id
  let data = read(id) ?? { v: 1, done: 0, last: 1, draft: null, stars: '0'.repeat(size) }
  const starred = () => [...data.stars].reduce((sum, n) => sum + Number(n), 0)
  const requested = Number(new URLSearchParams(location.search).get('level'))
  let current = valid(requested) ? requested : data.last
  let section = Math.floor((current - 1) / page)
  let isolated = current > data.done + 1
  let safe = true,
    slips = 0
  const dialog = document.createElement('dialog')
  dialog.id = 'atlasBook'
  dialog.setAttribute('aria-labelledby', 'atlasTitle')
  dialog.innerHTML =
    '<header><div><small id="atlasCount"></small><h2 id="atlasTitle"></h2></div><button id="atlasClose" aria-label="Close map">×</button></header>' +
    '<div id="atlasRegions" role="group" aria-label="Chapters"></div><div id="atlasLevels"></div><footer><button id="atlasReturn"></button><small id="atlasStorage"></small></footer>'
  document.body.append(dialog)
  // Modal buttons own Space and Escape. The shell's game shortcuts remain
  // available after the dialog closes.
  dialog.addEventListener('keydown', ev => ev.stopPropagation())
  const $ = app.$
  function save(draft) {
    if (isolated) return
    const last = read(id)
    if (last) {
      data.done = Math.max(data.done, last.done)
      data.stars = [...data.stars].map((n, i) => (n > last.stars[i] ? n : last.stars[i])).join('')
    }
    data = { v: 1, done: data.done, last: current, draft, stars: data.stars }
    try {
      localStorage.setItem(key(id), JSON.stringify(data))
      safe = true
    } catch {
      safe = false
    }
  }
  function visit(next) {
    if (!valid(next)) return false
    const latest = read(id)
    if (latest && latest.done >= data.done) data = latest
    current = next
    slips = 0
    isolated = current > data.done + 1
    const draft = current === data.last ? data.draft : null
    if (dialog.open) dialog.close()
    // Put the current location into shareable links without adding one
    // browser history entry for each press of Next.
    try {
      const url = new URL(location.href)
      url.searchParams.set('level', current)
      history.replaceState(null, '', url)
    } catch {}
    open(current, draft)
    if (!isolated) save(draft)
    return true
  }
  // Three stars for a first try without help. Each hint or failed test takes
  // one away. A game with its own measure passes the number.
  function finish(stars = 3 - Math.min(2, slips)) {
    if (!isolated) {
      data.done = Math.max(data.done, current)
      const old = Number(data.stars[current - 1])
      data.stars =
        data.stars.slice(0, current - 1) + Math.max(old, stars) + data.stars.slice(current)
      save(null)
    }
    passport.report(id, 'won', { mode: 'campaign', level: current, stars })
    return !isolated
  }
  function populate() {
    const earned = starred()
    $('atlasCount').textContent =
      data.done + ' / ' + size + ' ' + stamps + (earned ? ' · ' + earned + ' ★' : '')
    $('atlasTitle').textContent = chapters[section]
    $('atlasRegions').replaceChildren()
    $('atlasLevels').replaceChildren()
    for (let i = 0; i < chapters.length; i++) {
      const button = document.createElement('button')
      button.textContent = String(1 + page * i).padStart(2, '0') + '–' + page * (i + 1)
      button.title = chapters[i]
      button.id = 'chapter' + (i + 1)
      button.setAttribute('aria-label', chapters[i] + ', ' + button.textContent)
      button.setAttribute('aria-pressed', String(section === i))
      button.onclick = () => {
        section = i
        populate()
        $(button.id).focus()
      }
      $('atlasRegions').append(button)
    }
    for (let i = section * page + 1; i <= section * page + page; i++) {
      const card = document.createElement('button')
      const no = document.createElement('b'),
        label = document.createElement('span'),
        tag = document.createElement('small')
      no.textContent = String(i).padStart(2, '0')
      label.textContent = titles[i - 1]
      const stars = Number(data.stars[i - 1])
      tag.textContent =
        i <= data.done
          ? stars
            ? '★'.repeat(stars) + '☆'.repeat(3 - stars)
            : '✓'
          : i === data.done + 1
            ? 'Play'
            : 'Practice'
      card.id = 'level' + i
      card.dataset.rank = i <= data.done ? 'done' : i === data.done + 1 ? 'next' : 'visit'
      if (current === i) card.setAttribute('aria-current', 'step')
      card.append(no, label, tag)
      card.onclick = () => visit(i)
      $('atlasLevels').append(card)
    }
    $('atlasStorage').textContent = safe
      ? '★★★ ' + medal + '. Practice any level. Only the next one earns a stamp.'
      : 'Storage unavailable. Progress stays in this tab.'
    $('atlasReturn').textContent =
      data.done === size ? 'Replay ' + noun + ' 1' : 'Continue · ' + (data.done + 1)
  }
  $('atlasReturn').onclick = () => visit(data.done === size ? 1 : data.done + 1)
  $('atlasClose').onclick = () => dialog.close()
  dialog.oncancel = ev => {
    ev.preventDefault()
    dialog.close()
  }
  return {
    get current() {
      return current
    },
    get practice() {
      return isolated
    },
    get done() {
      return data.done
    },
    get stars() {
      return Number(data.stars[current - 1])
    },
    get saved() {
      return safe
    },
    get shown() {
      return dialog.open
    },
    get number() {
      return current + ' / ' + size
    },
    get chapter() {
      return chapters[Math.floor((current - 1) / page)]
    },
    get title() {
      return titles[current - 1]
    },
    get label() {
      return (isolated ? 'Practice · ' : noun + ' ') + current + ' / ' + size
    },
    start() {
      visit(current)
    },
    visit,
    save,
    finish,
    slip() {
      slips++
    },
    next() {
      if (current < size) visit(current + 1)
      else this.map()
    },
    map() {
      section = Math.floor((current - 1) / page)
      populate()
      if (!dialog.open) dialog.showModal()
      const focus = $('level' + current)
      focus.focus({ preventScroll: true })
      focus.scrollIntoView({ block: 'nearest' })
    },
  }
}
