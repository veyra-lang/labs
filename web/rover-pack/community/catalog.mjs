// One catalog for the public shelf, bookmarked courses and private calls.
// Public responses contain a miniature, never a batch of editable plans.
import { esc } from '../hud.mjs'
import { SKIES, planOf, roadOf } from '../editor-sketch.mjs'
import { begin } from '../editor-starts.mjs'
import { outline } from './shape.mjs'
import { btn, glyph, mapCard, scene } from './presentation.mjs'
import { mapNumber, driverTag } from './meta.mjs'

const sorts = [
  ['new', 'New'],
  ['rated', 'Top rated'],
  ['played', 'Most played'],
]
const nav = [
  ['browse', 'Explore', glyph.explore],
  ['saved', 'Favorites', glyph.save],
  ['calls', 'Challenges', glyph.call],
  ['mine', 'My Maps', glyph.folder],
]
const local = [
  ['mine', 'Drafts'],
  ['published', 'Published'],
  ['copies', 'Copies'],
]
const empty = {
  mine: ['Create your first map', 'Start from a ready-to-drive example or import a route.'],
  published: [
    'No published maps yet',
    'Open a draft and choose Share to publish. A test rover checks the route.',
  ],
  copies: ['No saved copies', 'Maps you drive from a link or the catalog appear here.'],
  saved: ['No favorites yet', 'Tap the star on a map to save it here.'],
  calls: [
    'No challenges yet',
    'When a friend beats your lap or someone takes your world record, you’ll see it here for 30 days.',
  ],
  browse: [
    'Be the first to publish',
    'Make a route in Circuit Studio. A test rover checks it before it goes live.',
  ],
}
const filters = () => ({ find: '', weather: '', region: -1, pace: '', fresh: false })
const activeCount = q =>
  Number(!!q.find) +
  Number(!!q.weather) +
  Number(q.region >= 0) +
  Number(!!q.pace) +
  Number(q.fresh)
const option = (value, name, pick) =>
  `<option value="${esc(value)}" ${String(value) === String(pick) ? 'selected' : ''}>${esc(name)}</option>`
const select = (key, title, entries, pick) =>
  `<label>${title}<select name="${key}">${entries.map(([value, name]) => option(value, name, pick)).join('')}</select></label>`

export function catalog(host, pack, { shelf, net, enter, play }) {
  const { ui, icon } = host
  const $ = selector => ui.querySelector(selector)
  const { acts } = pack
  let section = 'browse',
    sort = 'new',
    q = filters(),
    unread = 0,
    current = null
  const saving = new Set()
  let viewer = null,
    memory = null
  const own = () => local.some(([key]) => key === section)
  const valid = state =>
    current === state &&
    state.root?.isConnected &&
    host.screen() === 'workshop' &&
    viewer === net.me?.tag
  const sectionOf = raw =>
    raw === 'mine' || raw === 'published' || raw === 'copies' || raw === 'saved' || raw === 'calls'
      ? raw
      : 'browse'
  const label = () =>
    ({
      mine: 'My Maps',
      published: 'My Maps',
      copies: 'My Maps',
      calls: 'Challenges',
      saved: 'Favorites',
    })[section] ?? 'Community Maps'
  function menu() {
    const count = activeCount(q)
    const active = own() ? 'mine' : section
    const head = own() ? local : section === 'browse' ? sorts : []
    const picked = own() ? section : sort
    const tabs = head
      .map(([id, title]) =>
        btn('shelf-tab:' + id, title, 'cm-switch', `aria-pressed="${id === picked}"`),
      )
      .join('')
    return `<main class="cm-browser" data-section="${section}">
      <header class="cm-bar">${btn('home', icon('back'), 'cm-back', 'aria-label="Back to home"')}
      <h1>${label()}</h1>${btn('build', glyph.add + 'Create', 'cm-create')}</header>
      ${head.length ? `<div class="cm-sort">${tabs}${section === 'browse' ? btn('map-filters', glyph.tune + (count ? `<b>${count}</b>` : ''), 'cm-filter' + (count ? ' applied' : ''), 'aria-label="Search and filters"') : ''}</div>` : ''}
      <div class="cm-feed shelf-list scroll" aria-live="polite">
       ${section === 'mine' ? `<div class="cm-imports">${btn('shelf-import', icon('save') + 'Import route')}${btn('shelf-copy', glyph.folder + 'Copy original')}</div>` : ''}
       <div class="cm-items"></div>
      </div>
      <nav class="cm-nav" aria-label="Community Maps">
      ${nav.map(([id, name, badge]) => btn('shelf-tab:' + id, badge + '<span>' + name + '</span>' + (id === 'calls' ? '<b data-calls hidden></b>' : ''), 'cm-link', `aria-pressed="${id === active}"`)).join('')}
      </nav></main>`
  }
  function badge() {
    const n = $('[data-calls]')
    if (n) {
      n.hidden = !unread
      n.textContent = String(unread)
    }
  }
  const status = (title, text, action = '') =>
    `<div class="cm-blank" role="status"><b>${esc(title)}</b><p>${esc(text)}</p>${action}</div>`
  function missing() {
    if (section === 'browse' && activeCount(q))
      return status(
        'No matching maps',
        'Change the filters or try another name.',
        btn('map-clear', 'Clear filters', 'cm-create'),
      )
    const [title, text] = empty[section]
    const button =
      section === 'mine' || section === 'browse'
        ? btn('build', glyph.add + 'Create a map', 'cm-create')
        : section === 'published'
          ? btn('shelf-tab:mine', 'Open drafts', 'cm-create')
          : btn('shelf-tab:browse', 'Explore maps', 'cm-create')
    if (section === 'browse' || section === 'mine') {
      const plan = planOf(begin(shelf.list.length))
      const sample = scene(host, { ...plan, length: plan.line.length / 2, route: outline(plan) })
      return `<div class="cm-blank cm-starter"><div>${sample.picture}${sample.path}<small>Starter map</small><strong>${esc(plan.name)}</strong></div>
        <b>${esc(title)}</b><p>${esc(text)}</p>${button}</div>`
    }
    return status(title, text, button)
  }
  function buildCard(row) {
    return mapCard(host, row, {
      local: !!row.key,
      editable: section === 'mine',
      saving: net.can('community'),
    })
  }
  function list(state) {
    const body = state.root.querySelector('.cm-items')
    body.innerHTML = state.rows.length
      ? `<div class="cm-grid">${state.rows.map(buildCard).join('')}</div>
      ${state.more ? btn('shelf-more', 'Show more', 'cm-more') : ''}`
      : missing()
    badge()
    if (state.scroll) state.root.querySelector('.cm-feed').scrollTop = state.scroll
  }
  function draft(record) {
    const road = roadOf(record.sketch)
    const plan = planOf(record.sketch, road)
    return {
      name: record.sketch.name,
      key: record.key,
      time: shelf.best(record, plan.id),
      region: plan.region,
      savedCopy: !record.mine,
      posted: !!shelf.online(record),
      by: record.sketch.by ? { name: record.sketch.by } : null,
      route: outline(plan),
      length: road.length,
      theme: plan.theme,
      weather: plan.weather,
    }
  }
  async function drafts(state) {
    const rows = shelf.list.filter(r => r.mine === (state.section === 'mine')).slice(state.offset)
    const out = []
    for (const record of rows.slice(0, 12)) {
      if (!valid(state)) return null
      try {
        out.push(draft(record))
      } catch {
        /* a damaged backup cannot block other drafts */
      }
      if (out.length % 3 === 0) await new Promise(done => setTimeout(done, 0))
    }
    return { rows: out, more: rows.length > 12 }
  }
  async function online(state) {
    if (net.link === 'off') return null
    if (!net.can('circuits')) {
      pack.net?.connect()
      for (let i = 0; i < 24 && valid(state) && !net.can('circuits') && net.link !== 'off'; i++)
        await new Promise(done => setTimeout(done, 150))
    }
    if (!valid(state)) return null
    if (net.can('community')) {
      return net.ask('community', null, {
        action: 'catalog',
        section: state.section,
        sort: state.sort,
        ...(state.section === 'browse' ? state.filters : {}),
        offset: state.offset,
      })
    }
    // A rolling upgrade can still show names and times from older servers.
    if (
      !net.can('circuits') ||
      ['calls', 'saved'].includes(state.section) ||
      (state.section === 'published' && !viewer)
    )
      return null
    const by = state.section === 'published' ? viewer : null
    const result = await net.ask('circuits', null, {
      sort: state.sort === 'played' ? 'driven' : state.sort,
      limit: 12,
      offset: state.offset,
      find: state.filters.find,
      by,
    })
    return (
      result && {
        rows: result.rows.filter(row => !by || (row.mine && row.by?.tag === by)),
        more: state.offset + result.rows.length < result.total,
      }
    )
  }
  async function load(state) {
    if (!valid(state) || state.waiting) return
    state.waiting = true
    const body = state.root.querySelector('.cm-items')
    const more = body.querySelector('[data-act=shelf-more]')
    if (more) more.disabled = true
    else
      body.innerHTML =
        '<div class="cm-grid" role="status" aria-label="Loading maps"><i></i><i></i><i></i></div>'
    const result = await (['mine', 'copies'].includes(state.section)
      ? drafts(state)
      : online(state))
    state.waiting = false
    if (!valid(state)) return
    if (!result) {
      if (more) {
        more.disabled = false
        more.textContent = 'Retry'
        return
      }
      body.innerHTML = status(
        net.link === 'off' ? 'Offline' : 'Maps unavailable',
        'Reconnect to load community maps. You can still work on your own.',
        btn('map-reload', 'Retry', 'cm-create') + btn('shelf-tab:mine', 'My Maps'),
      )
      return
    }
    if (Number.isInteger(result.unread)) unread = result.unread
    const seen = new Set(state.rows.map(r => r.id ?? r.key))
    state.rows.push(...result.rows.filter(r => !seen.has(r.id ?? r.key)))
    state.offset += result.rows.length
    state.more = !!result.more && result.rows.length > 0
    state.scroll = state.root.querySelector('.cm-feed').scrollTop
    list(state)
    if (state.section === 'calls' && result.rows.length) {
      const through = Math.max(...result.rows.map(r => r.call?.id || 0))
      const ack = await net.ask('community', null, { action: 'seen', through })
      if (valid(state) && ack) {
        unread = ack.unread
        badge()
      }
    }
  }
  function remember() {
    if (current && valid(current)) {
      current.scroll = current.root.querySelector('.cm-feed').scrollTop
      memory = { ...current, root: null, waiting: false }
    }
    current = null
  }
  function open(next) {
    if (viewer !== net.me?.tag) {
      viewer = net.me?.tag
      memory = null
      unread = 0
      q = filters()
      section = 'browse'
      sort = 'new'
    }
    if (next && sorts.some(([id]) => id === next)) sort = next
    if (next) section = sectionOf(next)
    const back =
      !next &&
      memory &&
      memory.section === section &&
      memory.sort === sort &&
      memory.rows.length &&
      !['mine', 'copies'].includes(section)
    const state = (current = {
      section,
      sort,
      filters: { ...q },
      rows: [],
      offset: 0,
      scroll: 0,
      more: false,
      ...(back ? memory : {}),
    })
    host.menu(menu(), 'workshop', host.shot(host.profile().track))
    state.root = $('.cm-browser')
    badge()
    if (back) list(state)
    else void load(state)
  }
  function dialog() {
    if (!current || !valid(current) || $('dialog.cm-sheet')) return
    const el = document.createElement('dialog')
    el.className = 'cm-sheet'
    el.setAttribute('aria-labelledby', 'cm-title')
    el.innerHTML = `<form>
      <header><h2 id="cm-title">Find a map</h2><button type="button" data-dismiss aria-label="Close">×</button></header>
      <label>Map or creator<input name="find" type="search" maxlength="30" value="${esc(q.find)}" autocomplete="off" placeholder="Search name or driver tag" enterkeyhint="search"></label>
      ${select(
        'pace',
        'World record pace',
        [
          ['', 'Any pace'],
          ['quick', 'Under 20 seconds'],
          ['mid', '20–40 seconds'],
          ['long', '40 seconds or more'],
        ],
        q.pace,
      )}
      ${select('region', 'Location', [[-1, 'Anywhere'], ...host.islands.map((name, id) => [id, name])], q.region)}
      ${select('weather', 'Weather', [['', 'Any weather'], ...SKIES.map(s => [s.id, s.name])], q.weather)}
      <label class="cm-check"><input name="fresh" type="checkbox" ${q.fresh ? 'checked' : ''}>Only maps I haven’t finished</label>
      <footer><button type="button" data-reset>Reset</button><button type="submit">Apply</button></footer></form>`
    const form = el.querySelector('form')
    current.root.append(el)
    el.addEventListener('close', () => el.remove(), { once: true })
    el.addEventListener('keydown', e => e.stopPropagation())
    el.querySelector('[data-dismiss]').onclick = () => el.close()
    el.querySelector('[data-reset]').onclick = () => {
      q = filters()
      el.close()
      open('browse')
    }
    form.onsubmit = e => {
      e.preventDefault()
      const f = new FormData(form)
      q = {
        find: String(f.get('find')).trim().replace(/^#/, ''),
        region: Number(f.get('region')),
        weather: f.get('weather'),
        pace: f.get('pace'),
        fresh: f.has('fresh'),
      }
      el.close()
      open('browse')
    }
    el.showModal()
  }
  function update(id, values) {
    for (const state of [current, memory]) {
      if (!state) continue
      const card = state.rows.find(r => r.id === id)
      if (card) Object.assign(card, values)
      if (state.section === 'saved' && values.saved === false && card) {
        state.rows = state.rows.filter(r => r !== card)
        state.offset = Math.max(0, state.offset - 1)
      }
    }
  }
  async function favorite(raw) {
    const id = mapNumber(raw)
    if (!id || saving.has(id)) return
    const node = $('[data-act="map-star:' + id + '"]')
    if (!node) return
    const on = node.getAttribute('aria-pressed') !== 'true'
    const who = net.me?.tag
    saving.add(id)
    node.disabled = true
    const result = await net.ask('community', null, { action: 'star', circuit: id, on })
    saving.delete(id)
    if (!node.isConnected || (who && who !== net.me?.tag)) return
    node.disabled = false
    if (!result?.ok) return host.notice(result?.text || 'Reconnect to save this map.')
    update(id, { saved: on })
    node.setAttribute('aria-pressed', String(on))
    if (current && valid(current) && section === 'saved' && !on) {
      current.scroll = current.root.querySelector('.cm-feed').scrollTop
      list(current)
    }
  }
  Object.assign(acts, {
    'map-filters': dialog,
    'map-clear': () => {
      q = filters()
      open('browse')
    },
    'map-star': favorite,
    'map-edit': key => {
      remember()
      pack.editor.open(key)
    },
    'map-play': key => {
      const id = mapNumber(key)
      const row = current?.rows.find(r => r.id === id)
      if (!row) return
      play(id, driverTag(row.call?.tag))
    },
    'map-reload': () => {
      pack.net?.connect()
      open(section)
    },
    'shelf-tab': key => enter(key),
    'shelf-more': () => current && load(current),
  })
  pack.net?.on(event => {
    if (!current || !current.root?.isConnected) return
    if (event.type === 'me' && viewer !== net.me?.tag) {
      if (!viewer && net.me?.tag) viewer = net.me.tag
      else open('browse')
    } else if (
      event.type === 'link' &&
      net.link === 'on' &&
      !current.waiting &&
      !current.rows.length
    )
      open(section)
  })
  return {
    open,
    remember,
    update,
    reset() {
      memory = null
    },
    section: () => section,
  }
}
