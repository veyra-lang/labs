// The screens of the garage: the first page, Upgrades, Style, Rover and Repair.
// The rover stands in the middle of every page and wears what is selected.
import { GLOWS, HORNS, TRAILS, levelOf, unlocked } from './driver.mjs'
import { engineLabel } from './engine-label.mjs'
import { partPicture } from './part-pictures.mjs'
import { benchCamera } from './bay-frame.mjs'
import { moduleShelf } from './module-shelf.mjs'
import { money } from './decals.mjs'
import { FIGURES, bar, figures } from './figures.mjs'
import { desk } from './flag/desk.mjs'
import { GAINS } from './gains.mjs'
import { KINDS, mounts } from './kinds.mjs'
import { mend, wounds } from './repair.mjs'
import { buy, equip, item, next, offer, shelf, spoken } from './shop.mjs'
import { rackFrame } from './rover-rack.mjs'
import { fitted, roverSelection } from './rover-selection.mjs'
import { rimArt, tread } from './tire-art.mjs'
import { ENGINES, GROUPS, LINES, ROADS, engine, line, tire } from './upgrades.mjs'

// Engine IDs retain their original catalog order on the wire. Put related
// V layouts together in the workshop without renumbering a stored part.
const ENGINE_MENU = [
  ...ENGINES.filter(e => !e.id.startsWith('v')),
  ...ENGINES.filter(e => e.id.startsWith('v')).sort(
    (a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)),
  ),
]
const num = money
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';')

// The figures a line is about. Others appear when a step changes them too.
const ABOUT = {
  turbine: ['peak', 'kick', 'burn'],
  tank: ['burn'],
  intake: ['refill'],
  engine: ['top', 'start', 'climb', 'mass'],
  gears: ['top', 'start'],
  springs: ['clear', 'bumps'],
  wheels: ['wheel', 'clear', 'loose', 'bumps'],
  wing: ['corner', 'top'],
  kit: ['top', 'armour'],
  frame: ['mass', 'start'],
  nose: ['air', 'range', 'armour'],
  shell: ['mass', 'armour'],
  lights: ['light'],
  lidar: ['sight', 'air'],
}
const LOOKS = {
  trail: { name: 'Turbo trail', list: TRAILS },
  glow: { name: 'Underglow', list: GLOWS },
  horn: { name: 'Horn', list: HORNS },
}

const SWAP =
  '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round" d="M3 8h17l-4.5-4.5M21 16H4l4.5 4.5"/></svg>'
// What a horn sounds like, as bars: loud = high.
const WAVES = {
  stock: '99990999900000',
  duck: '37950379500000',
  ship: '24688888888642',
  tune: '30507090705090',
  laser: '98765432198765',
}
const sound = id =>
  `<svg viewBox="0 0 56 20" aria-hidden="true"><path fill="currentColor" d="${[...(WAVES[id] ?? '')]
    .map((c, k) => `M${k * 4} ${10 - c}h2.6v${c * 2}h-2.6z`)
    .join('')}"/></svg>`

export function bench(host, pack) {
  const { h, icon, ui } = host
  const { half, change } = pack.garage
  const own = () => pack.garage.own
  /** Is it a rover on belts? */
  const tracked = () => !!mounts({ kind: pack.garage.kind }).track
  const kindName = () => KINDS.find(k => k.id === pack.garage.kind)?.name ?? 'Rover'
  const $ = s => ui.querySelector(s)
  const all = s => [...ui.querySelectorAll(s)]
  const credits = () => host.profile().credits
  const kit = () => host.stage()?.model?.kit
  const last = { group: 'turbo', line: {}, look: 'flag' } // where the player was
  let page = null // 'upgrades' | 'style' | 'rover' | 'repair'
  let at = null // what is selected on this page
  let run = null // a preview of an engine or a turbine
  let tapped = false // the last click came from a finger or a mouse
  let tried = {} // looks that are only tried on

  // ---- pieces ----
  const button = (act, html, cls = 'tab', more = '') =>
    `<button class="${cls}" data-act="${act}" ${more}>${html}</button>`
  const top = (act = 'garage', label = 'Garage') =>
    `<header class="top">${button(act, icon('back') + label, 'return')}<button class="funds wallet" data-act="wallet"><span id="funds">${money(credits())}</span><b>?</b></button></header>`
  const tabs = (act, list, on) =>
    `<nav class="bench-tabs" role="tablist">${list
      .map(([id, name]) =>
        button(`${act}:${id}`, name, 'bench-tab', `role="tab" aria-selected="${id === on}"`),
      )
      .join('')}</nav>`
  const pips = (have, worn, most) =>
    `<i class="pips">${Array.from({ length: most }, (_, k) => `<i class="${k < worn ? 'on' : k < have ? 'had' : ''}"></i>`).join('')}</i>`

  /** The lines of a group: [{ id, name, have, worn, most }]. */
  function linesOf(group) {
    const b = own().build
    const list = []
    if (group === 'tires')
      list.push({
        id: 'tires',
        name: tracked() ? 'Belts' : 'Tires',
        have: own().tires.length,
        worn: 0,
        most: 0,
        note: spoken(item(own(), 'tires:' + b.tire), tracked()).name,
      })
    if (group === 'engine')
      for (const e of ENGINE_MENU) {
        const have = own().engines[e.id]
        const here = b.engine === e.id
        list.push({
          id: e.id,
          name: e.name,
          have: have === undefined ? 0 : have + 1,
          worn: here ? b.stage + 1 : 0,
          most: e.steps.length,
          on: here,
        })
      }
    for (const l of LINES)
      if (l.group === group)
        list.push({
          id: l.id,
          name: l.name,
          have: own().lines[l.id] ?? 0,
          worn: b[l.id],
          most: l.steps.length,
          on: b[l.id] > 0,
        })
    return list
  }
  const groupOf = id =>
    id === 'tires' ? 'tires' : ENGINES.some(e => e.id === id) ? 'engine' : line(id).group
  /** The first thing of a line that is not owned yet, else the one that is worn. */
  function invite(id) {
    const keys = shelf(id)
    if (id === 'tires') return 'tires:' + own().build.tire
    return (
      keys.find(k => !item(own(), k).owned) ?? keys.find(k => item(own(), k).worn) ?? keys.at(-1)
    )
  }

  const plural = n => (n ? `${n} upgrade${n > 1 ? 's' : ''}` : 'Stock')
  const activeName = () => pack.garage.name || kindName()
  const state = () =>
    `<b title="${esc(activeName())}">${esc(activeName())}</b> · ${plural(fitted(own().build))}`
  /** A model can have more than one tune. Name the actual instance. */
  const whose = () =>
    `<div class="bench-for"><span>Upgrades for</span>${button('rover', `<span>${esc(activeName())}</span>${SWAP}`, 'bench-kind', `aria-label="${esc(activeName())}. Change the rover"`)}</div>`

  // ---- the first page ----
  pack.garage.hub = back => {
    const reserved = pack.inGarage?.()
    if (reserved) back = 'room-back'
    page = null
    const hurt = wounds(own().damage)
    const wash = !!host.profile().wear?.wheels
    const paint = pack.paint3d ? 'paint' : 'skins'
    const entry = (act, name, art, main) => h.Yt(act, name, art, main)
    const garageCount = pack.garage.list.length
    const received = pack.garage.gifted
    const count = received
      ? `<span class="fleet-total gift" aria-label="All ${KINDS.length} original models are yours">
      <svg viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" fill="none" stroke-width="2"><path d="M2 8h20v5H2zM4 13v8h16v-8M12 8v13M12 8C9 1 5 2 5 5q0 3 7 3C15 1 19 2 19 5q0 3-7 3"/></svg>
      <span>All ${KINDS.length}</span></span>`
      : `<span class="fleet-total">${garageCount}</span>`
    host.garage(
      h.Xn(host.profile(), back, reserved ? 'Room' : back === 'home' ? 'Home' : 'Back') +
        h.vr(
          'Garage',
          `<p class="whose active-fleet">${state()}</p>` +
            h.ks(
              entry('upgrades', 'Upgrades', 'bolt', true),
              entry('rover', 'Rovers' + count, 'garage'),
              entry('modules', 'Modules', 'tune'),
              entry(paint, 'Paint &amp; stickers', 'paint'),
              entry('style', 'Style', 'star'),
              hurt.credits || wash ? entry('repair', 'Repair', 'settings') : '',
            ),
        ) +
        (reserved
          ? h.ti('', h.jt('room-back', 'Back to room', 'arrow'))
          : h.ti(h.jt('test', 'Test run', 'race'), h.jt('returnRace', 'Race', 'arrow', 'tab'))),
      'garage',
    )
    if (pack.garage.gifted) {
      pack.garage.gifted = false
      pack.profile.seen.garageGift = true
      pack.save()
    }
  }

  // ---- Upgrades ----
  const paceBar = (road, before, after) => {
    const part = v => Math.max(0.03, Math.min(1, (v - 8) / 20))
    const change = Math.abs(after - before) < 0.25 ? 0 : after > before ? 1 : -1
    return {
      name: ROADS[road],
      unit: 'km/h',
      was: part(before),
      is: part(after),
      before: before.toFixed(1),
      after: after.toFixed(1),
      change,
    }
  }
  const barHtml = b =>
    `<div class="figure" data-change="${b.change}"><span>${b.name}</span><i class="gauge" style="--was:${b.was.toFixed(3)};--is:${b.is.toFixed(3)}"><i></i><i></i></i><em>${b.change ? `<s>${b.before}</s> ` : ''}<b>${b.after}</b>${b.unit === '°' ? '°' : ` <small>${b.unit}</small>`}</em></div>`
  function bars(it) {
    const { group, build } = it
    if (group === 'tires') {
      const a = GAINS.paces[own().build.tire]
      const b = GAINS.paces[build.tire]
      return `<h3>Speed on each road, km/h</h3>${ROADS.map((_, k) => barHtml(paceBar(k, a[k], b[k]))).join('')}`
    }
    const a = figures(own().build, pack.garage.kind)
    const b = figures(build, pack.garage.kind)
    const lastGrip = group === 'engine' && { v6: 'wet', v10: 'corner', v12: 'bumps' }[build.engine]
    const about = lastGrip ? [...ABOUT.engine, lastGrip] : ABOUT[group]
    const list = Object.keys(FIGURES).map(key => ({ key, ...bar(key, a[key], b[key]) }))
    return [
      ...about.map(key => list.find(x => x.key === key)),
      ...list.filter(x => x.change && !about.includes(x.key)),
    ]
      .slice(0, 5)
      .map(barHtml)
      .join('')
  }
  function action(o) {
    const { act, it } = o
    if (act === 'worn') return button('bench-do', icon('check') + 'Equipped', 'action is-worn')
    if (act === 'equip') return button('bench-do', 'Equip', 'action')
    if (act === 'buy') return button('bench-do', `Buy &amp; Equip ${num(it.price)}`, 'action')
    if (act === 'first')
      return button('bench-pick:' + it.first, `First: ${esc(o.first.name)}`, 'action is-first')
    return button(
      'bench-do',
      `<span><span>${num(o.short)} more needed</span><small>View earnings</small></span>`,
      'action is-short',
    )
  }
  function chip(key) {
    const o = offer(own(), key, credits(), half)
    const it = spoken(o.it, tracked())
    const state = it.worn ? 'worn' : it.owned ? 'owned' : o.act
    const foot = it.worn
      ? icon('check') + (it.group === 'tires' ? '' : 'Equipped')
      : it.owned
        ? 'Owned'
        : (o.act === 'first' ? icon('lock') : '') +
          (it.half ? `<s>${num(it.full)}</s> ` : '') +
          num(it.price)
    const [line, step] = key.split(':')
    const art =
      line === 'tires'
        ? tread(step)
        : line === 'wheels'
          ? rimArt(+step)
          : line === 'engine'
            ? partPicture(host, key.slice(7))
            : ''
    return button(
      'bench-pick:' + key,
      `${art}<b>${esc(it.name)}</b><small>${foot}</small>`,
      'gear ' + state,
      `data-key="${key}" aria-pressed="${key === at}"`,
    )
  }
  const lineHtml = l =>
    button(
      'bench-line:' + l.id,
      `<b>${l.name}</b>${l.most ? pips(l.have, l.worn, l.most) : `<small>${esc(l.note)}</small>`}`,
      'bench-line' + (l.on ? ' is-on' : ''),
      `data-line="${l.id}" aria-pressed="${l.id === last.line[last.group]}"`,
    )

  function info() {
    const o = offer(own(), at, credits(), half)
    const note =
      o.act === 'first' && o.it.group !== o.first.group
        ? '<p class="hint">It works with a turbine only.</p>'
        : o.it.half
          ? '<p class="hint">Owned on another rover · −50%</p>'
          : ''
    const it = spoken(o.it, tracked())
    const title =
      it.group === 'engine' ? engineLabel(engine(it.build.engine).name, it.build.stage) : it.name
    return `<h1 class="title">${esc(title)}</h1><p class="note">${esc(it.text)}</p>${note}<div class="figures">${bars(o.it)}</div>${action(o)}`
  }
  /** Keep the focus on a button while the page draws it anew. */
  function hold(work) {
    const act = ui.contains(document.activeElement) ? document.activeElement.dataset.act : null
    work()
    if (act && !ui.contains(document.activeElement))
      $(`[data-act="${CSS.escape(act)}"]`)?.focus({ preventScroll: true })
  }
  /** The chosen tab is also where a controller starts. */
  function mark(act) {
    for (const t of all('.bench-tab')) {
      t.setAttribute('aria-selected', String(t.dataset.act === act))
      t.toggleAttribute('data-first', t.dataset.act === act)
    }
  }
  const draw = whole => hold(() => drawParts(whole))
  function drawParts(whole = false) {
    const { group } = last
    const id = last.line[group]
    if (whole) {
      $('.bench-lines').innerHTML = linesOf(group).map(lineHtml).join('')
      $('.bench').dataset.line = id
      $('.bench').dataset.group = group
      mark('bench:' + group)
      $('.bench-steps').innerHTML = shelf(id).map(chip).join('')
    } else {
      for (const n of all('.gear')) n.setAttribute('aria-pressed', String(n.dataset.key === at))
    }
    $('.bench-info').innerHTML = info()
    center()
    $('#funds').innerHTML = money(credits())
  }
  /** On a phone the rows slide: show what is chosen, and fade where more follows. */
  function center() {
    for (const n of all('.bench-line[aria-pressed=true], .gear[aria-pressed=true]'))
      n.scrollIntoView({ block: 'nearest', inline: 'center' })
    all('.bench-lines, .bench-steps').forEach(edges)
  }
  function edges(row) {
    const right = row.scrollWidth - row.clientWidth - row.scrollLeft
    row.toggleAttribute('data-before', row.scrollLeft > 4)
    row.toggleAttribute('data-after', right > 4)
  }
  /** Put the selected thing on the rover, only to look at it. */
  function preview(show, bought = false) {
    const it = item(own(), at)
    const k = kit()
    stop()
    k?.wear?.(it.build, show && !host.settings().reduced ? { show } : undefined)
    pack.pit.redraw()
    if (!show || it.worn !== bought) return
    if (it.group === 'engine') play(it.build, 'engine', bought)
    else if (it.group === 'turbine' && it.build.turbine) play(it.build, 'turbine', bought)
  }
  function stop() {
    run?.stop?.()
    run = null
    const k = kit()
    k?.rev?.(0)
    k?.burn?.(false)
  }
  function play(build, show, bought) {
    run = pack.sound?.preview?.(build, { show, bought }) ?? silent(show)
  }
  /** The picture of a preview when there is no sound for it. */
  function silent(show) {
    const from = performance.now()
    const t = () => (performance.now() - from) / 1000
    const pulse = (a, b) => Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, (t() - a) / b))))
    return {
      revs: () => (show === 'engine' ? 0.18 + 0.8 * Math.max(pulse(0.4, 0.7), pulse(1.2, 0.9)) : 0),
      burn: () => (show === 'turbine' && t() > 0.35 && t() < 1.7 ? 1 : 0),
      done: () => t() > 2.4,
      stop() {},
    }
  }

  function pick(key) {
    if (page !== 'upgrades') return
    const id = key.split(':')[0] === 'engine' ? key.split(':')[1] : key.split(':')[0]
    const group = groupOf(id)
    const same = last.group === group && last.line[group] === id
    if (same && key === at) return
    last.group = group
    last.line[group] = id
    at = key
    draw(!same)
    const show = group === 'engine' && ENGINES.some(e => e.id === id) ? 'engine' : id
    preview(show)
    pack.workshop.focus(group)
    pack.pit.go(show)
  }
  function upgrades() {
    page = 'upgrades'
    const { group } = last
    last.line[group] ??= group === 'tires' ? 'tires' : linesOf(group)[0].id
    const id = last.line[group]
    at = invite(id)
    const show = group === 'engine' && ENGINES.some(e => e.id === id) ? 'engine' : id
    host.garage(
      top() +
        `<section class="bench" data-page="upgrades" data-group="${group}">${whose()}${tabs(
          'bench',
          GROUPS.map(g => [g.id, g.name]),
          group,
        )}<div class="bench-lines"></div><div class="bench-info" aria-live="polite"></div><div class="bench-steps"></div></section>`,
      'upgrades',
      show,
    )
    draw(true)
    preview(show)
    begin()
  }

  /** Another page begins: take off what was only shown. */
  function undress() {
    if (!page) return
    stop()
    kit()?.wear?.(own().build)
    pack.pit.show()
  }

  // ---- Style ----
  const missing = it =>
    it.from ? it.from + '.' : `Level ${it.level}. You are at ${levelOf(pack.profile.xp).level}.`
  const swatch = (kind, x) =>
    kind === 'horn'
      ? `<i class="swatch horn">${sound(x.id)}</i>`
      : `<i class="swatch ${kind}" style="--a:${(kind === 'glow' ? x.color : x.colors?.[0]) ?? '#565b52'};--b:${(kind === 'glow' ? x.color : x.colors?.at(-1)) ?? '#2a2e29'}"></i>`
  const lookOf = kind =>
    LOOKS[kind].list.find(x => x.id === (tried[kind] ?? pack.profile.looks[kind]))
  function lookChip(kind, x) {
    const worn = pack.profile.looks[kind] === x.id
    const open = unlocked(pack.profile, x)
    return button(
      `look-pick:${kind}:${x.id}`,
      `${swatch(kind, x)}<b>${x.name}</b><small>${worn ? icon('check') : open ? '' : x.from ? 'Prize' : 'Level ' + x.level}</small>`,
      'gear ' + (worn ? 'worn' : open ? 'owned' : 'first'),
      `data-key="${x.id}" aria-pressed="${at === x.id}"`,
    )
  }
  const drawLooks = whole => hold(() => drawStyle(whole))
  function drawStyle(whole = false) {
    const kind = last.look
    $('.bench').dataset.look = kind
    if (kind === 'flag') {
      if (whole) mark('look:flag')
      pennant.draw(whole)
      return center()
    }
    $('.bench-lines').innerHTML = ''
    const x = lookOf(kind)
    at = x.id
    if (whole) {
      mark('look:' + kind)
      $('.bench-steps').innerHTML = LOOKS[kind].list.map(i => lookChip(kind, i)).join('')
    } else
      for (const n of all('.gear')) n.setAttribute('aria-pressed', String(n.dataset.key === at))
    const worn = pack.profile.looks[kind] === x.id
    const open = unlocked(pack.profile, x)
    const note =
      kind === 'trail' && !own().build.turbine
        ? 'Trails require a turbine.'
        : kind === 'horn'
          ? matchMedia('(pointer: coarse)').matches
            ? 'Horn beside the camera control'
            : 'Press H in a race.'
          : ''
    $('.bench-info').innerHTML =
      `<h1 class="title">${x.name}</h1>${note ? `<p class="note">${note}</p>` : ''}${
        open
          ? button(
              'look-wear',
              worn ? icon('check') + 'Equipped' : 'Equip',
              'action' + (worn ? ' is-worn' : ''),
            )
          : `<p class="locked">${icon('lock')}${missing(x)}</p>`
      }`
    center()
  }
  /** Trail and light under the rover, as they are now or tried on. */
  function light(kind) {
    pack.pit.show({
      trail: kind === 'trail' ? lookOf('trail') : null,
      glow: lookOf('glow'),
    })
    kit()?.burn?.(kind === 'trail' && own().build.turbine > 0)
  }
  function hoot(id) {
    if (id === 'stock' || !pack.cue) host.jingle('horn')
    else pack.cue(id)
  }
  function style() {
    undress()
    page = 'style'
    tried = {}
    pennant.rest()
    const kind = last.look
    host.garage(
      top() +
        `<section class="bench" data-page="style">${tabs(
          'look',
          [['flag', 'Flag'], ...Object.entries(LOOKS).map(([id, l]) => [id, l.name])],
          kind,
        )}<div class="bench-lines"></div><div class="bench-info" aria-live="polite"></div><div class="bench-steps"></div></section>`,
      'style',
      kind,
    )
    drawLooks(true)
    light(kind)
    begin()
  }
  /** For the fire of the area parts: the trail that is tried on, else the own one. */
  pack.trail = () => lookOf('trail') ?? null

  // ---- the pennant: shape, colour, light, beat (flag/desk.mjs) ----
  const pennant = desk(host, pack, {
    $,
    all,
    button,
    credits,
    deny,
    draw: whole => drawLooks(whole),
    tapped: () => tapped,
    paid(price) {
      runDown(credits() + price, credits())
      host.jingle('unlock')
    },
  })

  // ---- which rover ----
  const fleetView = roverSelection(host, pack, { button, top, barHtml, hold, center, swap: SWAP })
  function rover(value) {
    undress()
    page = 'rover'
    at = null
    fleetView.open(value)
    begin()
  }

  // ---- Repair ----
  function repair() {
    undress()
    page = 'repair'
    const w = wounds(own().damage, own().build)
    at = w.list[0]?.id ?? null
    const wash = !!host.profile().wear?.wheels
    host.garage(
      top() +
        `<section class="bench" data-page="repair"><div class="bench-info"><h1 class="title">Repair</h1>${
          w.list.length
            ? `<ol class="wounds">${w.list
                .map(
                  x =>
                    `<li>${button('wound:' + x.id, `<b>${x.name}</b><span>${x.text}</span>`, 'wound' + (x.slow ? ' slows' : ''), `aria-pressed="${x.id === at}"`)}</li>`,
                )
                .join('')}</ol>`
            : `<p class="note">${wash ? 'Wash · Free' : 'No damage'}</p>`
        }${pack.garage.repairButton() || (wash ? button('fix', 'Wash', 'action') : '')}</div></section>`,
      'repair',
      'repair',
    )
    begin()
  }
  /** "Repair · 15": for this page and for the results of a race. Empty when nothing is broken. */
  pack.garage.repairButton = (cls = 'action') => {
    const { credits: price } = wounds(own().damage)
    if (!price) return ''
    const short = price - credits()
    return button(
      'fix',
      short > 0 ? `Need ${num(short)} more` : `Repair ${num(price)}`,
      cls + (short > 0 ? ' is-short' : ''),
      'data-fix',
    )
  }
  function fix() {
    const { credits: price } = wounds(own().damage)
    if (price > credits()) return deny()
    if (
      !change(
        () => {
          host.profile().credits -= price
          host.profile().wear = null
          own().damage = null
        },
        false,
        price ? { type: 'repair', id: pack.garage.current, damage: own().damage } : null,
      )
    )
      return
    host.clean()
    mend(pack)
    host.jingle('fit')
    pack.pit.flash()
    if (page === 'repair') {
      const box = $('.bench-info')
      box.innerHTML = `<h1 class="title">Like new</h1>${button('garage', icon('check') + 'Done', 'action')}`
      $('#funds').innerHTML = money(credits())
      pack.pit.go('home')
    } else
      for (const b of all('[data-fix]')) {
        b.innerHTML = icon('check') + 'Repaired'
        b.classList.add('is-worn')
        b.removeAttribute('data-act')
      }
  }

  // ---- buying ----
  function deny() {
    const b = $('.bench-info .action')
    b?.classList.remove('shake')
    void b?.offsetWidth
    b?.classList.add('shake')
    host.jingle('back')
  }
  function apply() {
    if (page !== 'upgrades') return
    const o = offer(own(), at, credits(), half)
    if (o.act === 'worn') return
    if (o.act === 'first') return pick(o.it.first)
    if (o.act === 'short') return pack.wallet(o.it)
    const bought = o.act === 'buy'
    const before = credits()
    if (
      !change(
        () => {
          if (bought) host.profile().credits -= buy(own(), at, before, half)
          else equip(own(), at)
        },
        false,
        bought ? { type: 'part', id: pack.garage.current, key: at } : null,
      )
    )
      return
    if (bought) {
      runDown(before, credits())
      host.jingle('unlock')
      pack.pit.flash()
    } else host.jingle('fit')
    if (bought) pack.menus?.award?.()
    const id = last.line[last.group]
    const show = ENGINES.some(e => e.id === id) ? 'engine' : id
    preview(show, true)
    draw(true)
    $('.bench-info').classList.toggle('bought', bought)
  }
  /** The balance runs down to its new number. */
  function runDown(from, to) {
    const start = performance.now()
    const node = $('#funds')
    const go = now => {
      const t = Math.min(1, (now - start) / 500)
      if (!node?.isConnected) return
      node.innerHTML = money(from + (to - from) * (1 - (1 - t) ** 3))
      if (t < 1) requestAnimationFrame(go)
    }
    if (!host.settings().reduced) requestAnimationFrame(go)
  }

  // ---- the rover on the picture ----
  /** Where the middle of the rover stands, beside the controls of the page. */
  function begin() {
    const compose = benchCamera(ui)
    pack.pit.frame(options => {
      const { tall, wide } = options
      if (page === 'rover') return rackFrame(tall, wide, innerHeight)
      return compose(options, kit(), at)
    })
    pack.pit.ticker(() => {
      if (!run) return false
      const k = kit()
      k?.rev?.(run.revs?.() ?? 0)
      k?.burn?.((run.burn?.() ?? 0) > 0)
      if (run.done?.()) stop()
      return true
    })
  }
  /** Back to what the rover really wears. */
  pack.garage.rest = () => {
    fleetView.leave()
    page = null
    tried = {}
    pennant.rest()
    stop()
    pack.pit.ticker(null)
    pack.pit.show()
    kit()?.wear?.(own().build)
  }
  pack.garage.look = name =>
    name === 'engine' && page === 'upgrades'
      ? {
          see: mounts({ kind: pack.garage.kind }).pennant[0] < 0 ? 35 : -35,
          far: 2.35,
          high: 1.82,
          aim: 0.55,
        }
      : name === 'flag'
        ? pennant.view()
        : name === 'repair' && at
          ? wounds(own().damage, own().build).list.find(x => x.id === at)?.view
          : undefined
  pack.garage.view = () =>
    mounts({ kind: page === 'rover' ? fleetView.kind : pack.garage.kind }).view

  // ---- commands ----
  moduleShelf(host, pack)
  Object.assign(pack.screens, { upgrades, style, rover, repair })
  const rest = (value, whole) => whole.slice(whole.indexOf(':') + 1)
  Object.assign(pack.acts, {
    upgrades: () => pack.open('upgrades'),
    rover: () => pack.open('rover'),
    repair: () => pack.open('repair'),
    style: () => pack.open('style'),
    parts: () => pack.open('upgrades'),
    hardware: () => pack.open('upgrades'),
    tune: () => pack.open('upgrades'),
    service: () => pack.open('repair'),
    // The base livery shelf also uses "paint" (buy or apply) and "look"
    // (preview a colour). Return those commands to the shelf.
    paint: () => (host.screen() === 'skins' ? false : pack.paint3d.open()),
    bench(group) {
      last.group = group
      last.line[group] ??= group === 'tires' ? 'tires' : linesOf(group)[0].id
      at = null
      pick(invite(last.line[group]))
      draw(true)
    },
    'bench-line'(id) {
      pick(invite(id))
    },
    'bench-pick'(value, whole) {
      const key = rest(value, whole)
      // Enter on the selected step does what the button does. A tap only selects.
      if (key !== at) pick(key)
      else if (!tapped) apply()
    },
    'bench-do': apply,
    look(kind) {
      if (host.screen() !== 'style') return false
      if (last.look === 'flag' && kind !== 'flag') pennant.rest()
      last.look = kind
      drawLooks(true)
      light(kind)
      pack.pit.go(kind)
      if (kind === 'horn') hoot(lookOf('horn').id)
    },
    'look-pick'(kind, whole) {
      const id = whole.split(':')[2]
      tried[kind] = id
      drawLooks()
      light(kind)
      if (kind === 'horn') hoot(id)
    },
    ...pennant.acts,
    'look-wear'() {
      const kind = last.look
      const x = lookOf(kind)
      if (!unlocked(pack.profile, x)) return deny()
      if (pack.profile.looks[kind] === x.id) return
      pack.profile.looks[kind] = x.id
      pack.save()
      host.jingle('fit')
      pack.pit.flash()
      drawLooks(true)
    },
    ...fleetView.acts,
    wound(id) {
      at = id
      for (const n of all('.wound'))
        n.setAttribute('aria-pressed', String(n.dataset.act === 'wound:' + id))
      pack.pit.go('repair')
    },
    fix,
  })
  ui.addEventListener(
    'scroll',
    e => e.target.matches?.('.bench-lines, .bench-steps') && edges(e.target),
    { capture: true, passive: true },
  )
  addEventListener('resize', () => {
    if (!page) return
    if (page === 'upgrades' && last.group === 'engine') center()
    else all('.bench-lines, .bench-steps').forEach(edges)
  })
  ui.addEventListener('click', e => (tapped = e.detail > 0), true)
  // With arrow keys or a controller the selection follows the focus.
  ui.addEventListener('focusin', e => {
    const { act = '', key } = e.target.dataset ?? {}
    if (!page || !act || e.target.getAttribute('aria-pressed') !== 'false') return
    if (!e.target.matches(':focus-visible')) return
    // From another row the focus goes to the step that is selected, not to the nearest.
    const row = e.target.closest('.bench-steps')
    if (row && e.relatedTarget && !row.contains(e.relatedTarget))
      return row.querySelector('[aria-pressed=true]')?.focus()
    if (key !== undefined || /^(bench-line|flag-line|wound):/.test(act))
      pack.act(act.split(':')[0], act.split(':')[1], act)
  })
  pack.garage.next = () => next(own(), half)
}
