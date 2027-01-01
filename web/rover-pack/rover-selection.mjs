// Separate a garage slot from its chassis. Only the former can be driven
// or renamed. Only the latter can be bought, always as a fresh build.
import { KINDS } from './kinds.mjs'
import { clientAccount } from './mini/identity.mjs'
import { LINES, plain } from './upgrades.mjs'
import { appearance, roverRack } from './rover-rack.mjs'
import { bar, figures } from './figures.mjs'
import { money } from './decals.mjs'
import { esc } from './hud.mjs'

const catalog = KINDS.map(k => ({ id: k.id, kind: k.id, name: k.name }))
const modelOf = kind => KINDS.find(k => k.id === kind)
const specs = ['top', 'start', 'corner', 'turn', 'loose', 'bumps', 'clear', 'air', 'mass', 'armour']
const edit =
  '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" d="M4 15 16 3l5 5L9 20l-6 1zM13 6l5 5"/></svg>'

// Count the parts installed on this instance. A duplicate starts stock,
// even when parts installed elsewhere qualify it for a discount.
export function fitted(build) {
  if (!build) return 0
  return (
    (build.stage || 0) +
    (build.tire !== 'road' ? 1 : 0) +
    (build.engine !== 'electric' ? 1 : 0) +
    (build.module ? 1 : 0) +
    LINES.reduce((n, line) => n + (build[line.id] || 0), 0)
  )
}
const upgrades = n => (n ? n + ' upgrade' + (n === 1 ? '' : 's') : 'Stock')

export function roverSelection(host, pack, { button, top, barHtml, hold, center, swap }) {
  const { ui, icon } = host
  const garage = pack.garage
  const rack = roverRack(host, pack)
  const $ = selector => ui.querySelector(selector)
  const cash = () => host.profile().credits
  let shop = false,
    first = false,
    busy = false,
    dressed = true
  let item = catalog[0],
    root = null,
    dialog = null
  let paintVersion = 0
  const live = () => root?.isConnected && host.screen() === 'rover'
  const total = () => garage.list.length
  const count = kind => garage.list.filter(p => p.kind === kind).length
  const full = () => total() >= garage.capacity
  const row = id => (shop ? catalog : garage.list).find(r => r.id === id)
  const price = kind => (typeof garage.price === 'function' ? garage.price(kind) : garage.price)
  const artFor = entry => (shop ? rack.basic(entry.kind) : rack.photo(entry.id, null, entry, true))

  function preview() {
    pack.pit.park(shop ? catalog : garage.list, item.id, shop)
    const token = ++paintVersion
    const look = appearance(host, garage, item, shop)
    const wrap = look.decal ?? host.paint3d?.cache?.get(look.art)
    host.stage().pit(look.kit, wrap, 'rover', look.wear)
    pack.sound?.display?.select(item.id, look.kit.build)
    if (look.art && !wrap)
      pack.paint3d
        ?.load(look.art)
        .then(art => {
          if (art && token === paintVersion && live()) host.stage().setDecal(art)
        })
        .catch(() => {})
  }

  function tile(r) {
    const isCurrent = !shop && r.id === garage.current
    const selected = r.id === item.id
    const tally = shop ? money(price(r.kind)) : upgrades(fitted(garage.of(r.id)?.build))
    const src = artFor(r)
    const img = `<span class="rover-mini" aria-hidden="true" style="--silhouette:url('${rack.basic(r.kind)}')"><img ${src ? `src="${src}"` : ''} ${shop ? '' : `data-rover-photo="${esc(r.id)}"`} alt="" decoding="async" draggable="false"><i>${icon('check')}</i></span>`
    const label = shop
      ? r.name + ', ' + price(r.kind) + ' credits'
      : r.name + ', ' + tally + (isCurrent ? ', current rover' : '')
    return button(
      'kind-pick:' + esc(r.id),
      img + '<b>' + esc(r.name) + '</b><small>' + tally + '</small>',
      'gear' + (isCurrent ? ' worn' : ''),
      `data-key="${esc(r.id)}" aria-label="${esc(label)}" aria-pressed="${selected}" aria-current="${isCurrent}" ${selected ? 'data-first' : ''}`,
    )
  }

  function list() {
    root.dataset.fleetTab = shop ? 'showroom' : 'mine'
    const menu = $('.rover-tabs')
    if (menu) {
      menu.innerHTML =
        button(
          'rover-tab:mine',
          'My rovers <small>' + total() + '</small>',
          '',
          'role="tab" aria-selected="' + !shop + '"',
        ) + button('rover-tab:showroom', 'Shop', '', 'role="tab" aria-selected="' + shop + '"')
    }
    const tray = $('.rover-rack')
    const members = shop ? catalog : garage.list
    tray.setAttribute('aria-label', shop ? 'Shop' : 'My rovers')
    tray.innerHTML =
      members.map(tile).join('') +
      (!shop && members.length === 1 && !full()
        ? button('rover-tab:showroom', icon('plus') + 'Add rover', 'rover-add')
        : '')
    rack.watch(tray)
    const value = $('#funds')
    if (value) value.innerHTML = money(cash())
  }
  function offer() {
    const amount = price(item.kind)
    const shortage = amount - cash()
    if (full()) return button('kind-buy', 'Garage full', 'action is-worn', 'disabled')
    if (shortage > 0)
      return button('kind-buy', 'Need ' + money(shortage) + ' more', 'action is-short')
    const label = first ? 'Choose' : count(item.kind) ? 'Buy another' : 'Buy'
    return button('kind-buy', label + ' ' + money(amount), 'action rover-buy')
  }
  function guidance() {
    const amount = price(item.kind)
    if (first)
      return cash() >= amount
        ? money(cash() - amount) + ' left for upgrades'
        : money(amount - cash()) + ' short'
    if (full()) return total() + ' / ' + garage.capacity + ' rovers'
    const copies = count(item.kind)
    if (copies) return `${copies} owned · Matching parts −50%`
    return 'Matching parts −50%'
  }
  function detail() {
    const k = modelOf(item.kind)
    const current = !shop && item.id === garage.current
    const g = shop ? null : garage.of(item.id)
    const compare = !first && !current
    const modified = !first && (fitted(g?.build) || fitted(garage.own?.build))
    const reference = figures(dressed ? garage.own.build : plain(), garage.kind)
    const candidate = figures(dressed && g ? g.build : plain(), item.kind)
    const choice = (on, name) =>
      button('kind-with:' + Number(on), name, '', `aria-pressed="${on === dressed}"`)
    const selected = shop ? catalog : garage.list
    const number = selected.findIndex(r => r.id === item.id) + 1
    const name = `<span title="${esc(item.name)}">${esc(item.name)}</span>`
    const title = shop
      ? name
      : button(
          'kind-name',
          name + edit,
          'rover-rename',
          'aria-label="Rename ' + esc(item.name) + '"',
        )
    const badge =
      selected.length > 2
        ? `<small class="rover-index">${number} / ${selected.length} ${swap}</small>`
        : ''
    const heading = compare ? 'Against ' + esc(garage.name || modelOf(garage.kind).name) : 'Specs'
    const hint = shop ? `<p class="rover-offer">${guidance()}</p>` : ''
    const wear = button(
      'kind-wear',
      current ? icon('check') + 'Your rover' : 'Choose',
      'action' + (current ? ' is-worn' : ''),
      current ? 'aria-current="true"' : '',
    )
    const fields = first ? specs.slice(0, 4) : specs
    $('.bench-info').innerHTML = `<h1 class="title">${title}${badge}</h1>
     <p class="built">${!shop && item.name !== k.name ? esc(k.name) + ' · ' : ''}${esc(k.home)}</p>
     ${hint}
     <p class="note">${esc(k.text)}</p>
     <div class="figures"><h3><span>${heading}</span>${modified ? `<span class="versus">${choice(false, 'Stock')}${choice(true, 'With upgrades')}</span>` : ''}</h3>
     ${fields.map(key => barHtml(bar(key, compare ? reference[key] : candidate[key], candidate[key]))).join('')}</div>${shop ? offer() : wear}`
  }
  // The numeral in Courier 02 and the last italic R overhang their text
  // boxes. Name fitting belongs to the title, never to the whole spec panel.
  function fitName() {
    if (!live()) return
    const node = $('.rover-rename > span')
    if (!node) return
    node.style.fontSize = ''
    const size = parseFloat(getComputedStyle(node).fontSize)
    // 20 characters maximum. Reflow when a long, unbroken name needs
    // more than two lines. Keep short names at the original type size.
    for (let px = size; px >= 14;) {
      const height = parseFloat(getComputedStyle(node).lineHeight)
      if (
        node.getBoundingClientRect().height <= height * 2 + 0.75 &&
        node.scrollWidth <= node.clientWidth + 1
      )
        break
      if (px === 14) break
      px = Math.max(14, Math.floor(px * 0.91))
      node.style.fontSize = px + 'px'
    }
  }
  let nameSize = null
  function draw(redisplay = false) {
    if (!live()) return
    hold(() => {
      if (redisplay) list()
      else
        for (const button of root.querySelectorAll('.gear')) {
          const active = button.dataset.key === item.id
          button.setAttribute('aria-pressed', String(active))
          button.toggleAttribute('data-first', active)
        }
      detail()
      fitName()
      $('.bench-info').scrollTop = 0
      center()
    })
  }
  function open(value) {
    first = garage.first
    shop = first || value === 'showroom'
    item = shop
      ? (catalog.find(r => r.kind === garage.kind) ?? catalog[0])
      : (garage.list.find(r => r.id === garage.current) ?? garage.list[0])
    dressed = !first
    const header = first
      ? `<header class="top rover-welcome">${clientAccount ? '<i aria-hidden="true"></i>' : button('starter-back', icon('back') + 'Name', 'return')}
      <h2>Choose your first rover</h2><span id="funds">${money(cash())}</span></header>`
      : top()
    host.garage(
      header +
        `<section class="bench" data-page="rover" ${first ? 'data-first-rover' : ''}>
       ${first ? '' : '<nav class="rover-tabs" role="tablist" aria-label="Rover collection"></nav>'}
       <div class="bench-info" aria-live="polite"></div>
       <div class="bench-steps rover-rack" role="group"></div></section>`,
      'rover',
      'rover',
    )
    root = $('.bench[data-page="rover"]')
    nameSize?.disconnect()
    if (globalThis.ResizeObserver) {
      let width = -1
      nameSize = new ResizeObserver(entries => {
        const next = entries[0].contentRect.width
        if (width !== next) {
          width = next
          fitName()
        }
      })
      nameSize.observe($('.bench-info'))
    }
    document.fonts?.ready.then(fitName)
    draw(true)
    preview()
  }
  function leave() {
    nameSize?.disconnect()
    nameSize = null
    root = null
    paintVersion++
    dialog?.close()
    rack.detach()
  }
  function switchTab(mode, selected) {
    if (!live() || first || busy || dialog) return
    shop = mode === 'showroom'
    item = row(selected ?? (shop ? item.kind : garage.current)) ?? (shop ? catalog : garage.list)[0]
    draw(true)
    preview()
  }

  function message(reason) {
    host.notice(
      {
        busy: 'Wait for the current rover.',
        credits: 'Earn more credits before buying.',
        storage: 'Cannot save changes. Check browser storage or reload.',
        full: 'Your garage is full.',
      }[reason] ?? 'Could not buy this rover.',
    )
  }
  async function purchase(id, amount) {
    if (!live() || busy || !shop || item.kind !== id) return
    if (amount !== price(id)) {
      draw(true)
      return host.notice('Price changed. Check the new cost.')
    }
    if (full()) return message('full')
    if (amount > cash()) return message('credits')
    const page = root
    const initial = first
    busy = true
    const action = $('[data-act="kind-buy"]')
    if (action) action.disabled = true
    let result
    try {
      result = await garage.buy(id)
    } catch {
      result = { ok: false, reason: 'storage' }
    } finally {
      busy = false
    }
    if (!result?.ok) {
      if (action?.isConnected) action.disabled = false
      message(result?.reason)
      return
    }
    host.jingle('unlock')
    if (initial) {
      first = false
      pack.onFirstRover()
      return
    }
    if (page !== root || !live()) return
    switchTab('mine', result.id)
    pack.pit.flash()
  }
  function confirm(rename = false) {
    if (!live() || busy || dialog || ui.querySelector('dialog[open]')) return
    const id = item.id,
      amount = price(item.kind)
    const modal = (dialog = document.createElement('dialog'))
    modal.className = 'rover-prompt'
    modal.setAttribute('aria-labelledby', 'rover-prompt-title')
    const title = rename
      ? 'Rename rover'
      : count(item.kind)
        ? 'Buy another ' + item.name + '?'
        : 'Buy ' + item.name + '?'
    const photo = artFor(item)
    modal.innerHTML = `<form><div class="rover-prompt-head">
     ${photo ? `<img src="${photo}" alt="">` : ''}<h2 id="rover-prompt-title">${esc(title)}</h2></div>
     ${
       rename
         ? `<label for="rover-name">Rover name</label>
       <input maxlength="20" id="rover-name" autocomplete="off" spellcheck="false" placeholder="${esc(modelOf(item.kind).name)}" enterkeyhint="done">
       <p role="status">Clear to restore the default name.</p>`
         : `<p>Stock build · Previously purchased parts −50%</p>
       <div class="rover-after">Balance after purchase ${money(cash() - amount)}</div>`
     }
       <footer><button type="button" data-close-rover>Cancel</button><button type="submit">${rename ? 'Save' : 'Buy ' + money(amount)}</button></footer></form>`
    const input = modal.querySelector('input')
    const submit = modal.querySelector('[type=submit]')
    if (input) input.value = item.name
    modal.onkeydown = e => e.stopPropagation()
    modal.querySelector('[data-close-rover]').onclick = () => modal.close()
    const finished = () => {
      if (dialog === modal) dialog = null
      modal.remove()
    }
    modal.onclose = finished
    modal.onsubmit = e => {
      e.preventDefault()
      if (dialog !== modal || !modal.open || busy || submit.disabled || item.id !== id || !live())
        return
      if (rename && !garage.rename(id, input.value)) {
        modal.querySelector('[role=status]').textContent =
          'Use a unique name with letters or numbers.'
        input.focus()
        return
      }
      submit.disabled = true
      modal.close()
      finished()
      if (rename) {
        item = row(id)
        draw(true)
      } else void purchase(id, amount)
    }
    ui.append(modal)
    modal.showModal()
    if (input) {
      input.focus()
      input.select()
    } else {
      // A second tap on the showroom action cannot also confirm it.
      submit.disabled = true
      setTimeout(() => {
        if (modal.open) submit.disabled = false
      }, 300)
    }
  }
  async function choose() {
    if (!live() || shop || busy || dialog || item.id === garage.current) return
    const id = item.id
    const page = root
    busy = true
    let ok = false
    try {
      ok = await garage.drive(id)
    } finally {
      busy = false
    }
    if (!live() || page !== root) return
    if (!ok) return message('storage')
    host.jingle('fit')
    draw(true)
    preview()
    pack.pit.flash()
  }
  const acts = {
    'rover-tab': mode => switchTab(mode),
    'kind-pick'(id) {
      if (!live() || busy || dialog || id === item.id) return
      const entry = row(id)
      if (!entry) return
      item = entry
      preview()
      draw()
    },
    'kind-with'(value) {
      if (!live() || busy || dialog) return
      dressed = value === '1'
      draw()
    },
    'kind-wear': () => void choose(),
    'kind-name': () => {
      if (!shop) confirm(true)
    },
    'kind-buy'() {
      if (!live() || busy || dialog || !shop || full()) return
      const cost = price(item.kind)
      if (cost > cash()) {
        if (!first) pack.wallet?.({ name: item.name, price: cost, rover: true })
        else message('credits')
        return
      }
      if (first) void purchase(item.kind, cost)
      else confirm()
    },
  }
  return {
    open,
    leave,
    acts,
    get kind() {
      return item.kind
    },
  }
}
