import { matches } from './catalog.mjs'
import { linkState } from '../site/location.mjs'
const link = linkState()

const $ = id => document.getElementById(id)
const find = $('book-find'),
  area = $('book-area')
const rows = [...document.querySelectorAll('details.recipe')]
const pager = document.querySelector('.book-pages')
const perPage = 12
let current = 0
let visible = []
function updateLocation(hash) {
  const url = new URL(location.href)
  if (hash !== undefined) url.hash = hash
  for (const [key, value] of [
    ['q', find.value.trim()],
    ['topic', area.value],
    ['page', current > 0 ? current + 1 : ''],
  ]) {
    if (value) url.searchParams.set(key, value)
    else url.searchParams.delete(key)
  }
  link(url)
}
function hydrate(row) {
  for (const image of row.querySelectorAll('img[data-src]')) {
    image.src = image.dataset.src
    delete image.dataset.src
  }
}
function filter({ target, reset = false, move = false, reveal = false } = {}) {
  if (reset) current = 0
  visible = rows.filter(
    row =>
      (!area.value || row.dataset.area === area.value) && matches(row.dataset.keywords, find.value),
  )
  if (target) {
    if (!visible.includes(target)) {
      find.value = ''
      area.value = ''
      visible = rows
    }
    current = Math.floor(visible.indexOf(target) / perPage)
  }
  const pages = Math.ceil(visible.length / perPage)
  current = Math.max(0, Math.min(pages - 1, current))
  const begin = current * perPage
  const listing = visible.slice(begin, begin + perPage)
  for (const row of rows) {
    row.hidden = !listing.includes(row)
    if (row.hidden || (target && target !== row)) row.open = false
  }
  $('recipe-count').textContent =
    visible.length > perPage
      ? begin + 1 + '–' + (begin + listing.length) + ' of ' + visible.length + ' recipes'
      : visible.length + ' ' + (visible.length === 1 ? 'recipe' : 'recipes')
  $('no-recipe').hidden = visible.length !== 0
  $('all-recipes').hidden = !find.value && !area.value
  $('prior-list').disabled = current === 0
  $('next-list').disabled = current >= pages - 1
  $('book-page').textContent = pages ? current + 1 + ' / ' + pages : ''
  pager.hidden = pages <= 1
  if (target) {
    hydrate(target)
    target.open = true
  }
  if (reset || move) updateLocation('')
  if (reveal && target) target.scrollIntoView({ block: 'start' })
  if (move && listing.length) {
    listing[0].querySelector('summary').focus({ preventScroll: true })
    $('recipes').scrollIntoView()
  }
}
function openFromLocation() {
  const params = new URLSearchParams(location.search)
  find.value = (params.get('q') ?? '').slice(0, 160)
  area.value = params.get('topic') ?? ''
  if (area.selectedIndex < 0) area.value = ''
  const number = Number(params.get('page'))
  current = Number.isSafeInteger(number) ? number - 1 : 0
  const target = rows.find(row => location.hash === '#' + row.id)
  filter({ target, reveal: true })
}
find.addEventListener('input', () => filter({ reset: true }))
area.addEventListener('change', () => filter({ reset: true }))
$('all-recipes').onclick = () => {
  area.value = ''
  find.value = ''
  filter({ reset: true })
  find.focus()
}
$('next-list').onclick = () => {
  current++
  filter({ move: true })
}
$('prior-list').onclick = () => {
  current--
  filter({ move: true })
}
for (const row of rows) {
  row.addEventListener('toggle', () => {
    if (row.open && !row.hidden) {
      hydrate(row)
      updateLocation(row.id)
    } else if (!row.hidden && !rows.some(other => other.open && !other.hidden)) updateLocation('')
  })
  const slider = row.querySelector('input[type="range"]')
  slider?.addEventListener('input', () => {
    slider.parentElement.style.setProperty('--wipe', slider.value + '%')
    slider.setAttribute('aria-valuetext', slider.value + '% off, ' + (100 - slider.value) + '% on')
  })
}
window.addEventListener('hashchange', openFromLocation)
window.addEventListener('popstate', openFromLocation)
openFromLocation()

// The article remains useful if WebGL is disabled. Put the live canvas over
// the matching frame only when the child confirms the requested layout.
const stage = $('island-view'),
  still = $('island-still')
const motion = $('village-motion'),
  status = $('village-status')
const quiet = matchMedia('(prefers-reduced-motion: reduce)')
const buttons = [...document.querySelectorAll('button[data-village]')]
let selected = 'canal',
  ready = false,
  stopped = false,
  inView = true
function send(type, props = {}) {
  if (location.origin !== 'null')
    stage.contentWindow?.postMessage(
      { channel: 'veyra-island', version: 1, type, ...props },
      location.origin,
    )
}
function syncMotion() {
  motion.hidden = !ready || quiet.matches
  motion.textContent = stopped ? 'Resume' : 'Pause'
  status.textContent = ready
    ? quiet.matches || stopped
      ? 'Still view'
      : 'Live scene'
    : 'Recorded view'
  if (ready) send(stopped || !inView || document.hidden ? 'pause' : 'resume')
}
function choose(next) {
  const button = buttons.find(b => b.dataset.village === next)
  if (!button) return
  const active = $('edit-' + next)
  const was = selected
  selected = next
  for (const b of buttons) {
    const on = b === button
    b.setAttribute('aria-pressed', String(on))
    $(b.getAttribute('aria-controls')).hidden = !on
  }
  still.alt = active.dataset.description
  if (next === was) return
  still.src = 'frames/' + next + '.jpg'
  stage.classList.remove('ready')
  // When paused, show a real frame for the new scene without starting
  // an animation. Resume activates the new scene in the iframe.
  if (stopped) {
    send('recipe', { id: selected })
    status.textContent = 'Still view'
    return
  }
  send('recipe', { id: selected })
}
for (const button of buttons) button.onclick = () => choose(button.dataset.village)
motion.onclick = () => {
  stopped = !stopped
  syncMotion()
  if (!stopped) send('state')
}
window.addEventListener('message', ev => {
  if (
    location.origin === 'null' ||
    ev.origin !== location.origin ||
    ev.source !== stage.contentWindow
  )
    return
  const d = ev.data
  if (
    !d ||
    d.version !== 1 ||
    d.channel !== 'veyra-island' ||
    !['changed', 'ready'].includes(d.type)
  )
    return
  if (d.recipe !== selected) {
    if (d.type === 'ready') send('recipe', { id: selected })
    return
  }
  if (d.type === 'changed') {
    const active = $('edit-' + selected)
    if (d.homes !== Number(active.dataset.houses) || d.bridges !== Number(active.dataset.bridges))
      return
  }
  if (!ready && d.type !== 'ready') return
  ready = true
  if (!stopped) stage.classList.add('ready')
  syncMotion()
})
if (location.protocol === 'https:' || location.protocol === 'http:') {
  document.addEventListener('visibilitychange', syncMotion)
  quiet.addEventListener('change', () => {
    stopped = false
    syncMotion()
    send('state')
  })
  if ('IntersectionObserver' in window)
    new IntersectionObserver(views => {
      inView = views[0].isIntersecting
      syncMotion()
    }).observe(stage)
  stage.src = stage.dataset.page
}
