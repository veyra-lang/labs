// The screens of the garage: the first page, Upgrades, Style, Rover and Repair.
// The rover stands in the middle of every page and wears what is selected.
import { GLOWS, HORNS, TRAILS, levelOf, unlocked, placePay } from './driver.mjs'
import { money } from './decals.mjs'
import { FIGURES, bar, figures } from './figures.mjs'
import { desk } from './flag/desk.mjs'
import { GAINS } from './gains.mjs'
import { KINDS, livery, mounts } from './kinds.mjs'
import { mend, wounds } from './repair.mjs'
import { buy, count, equip, item, next, offer, shelf, spoken } from './shop.mjs'
import { rimArt, tread } from './tire-art.mjs'
import { ENGINES, GROUPS, LINES, ROADS, line, plain, tire } from './upgrades.mjs'

const num = n => Math.round(n).toLocaleString('en-US')
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';')

// The figures a line is about. Others appear when a step changes them too.
const ABOUT = {
  turbine: ['peak', 'kick', 'burn'],
  tank: ['burn'],
  intake: ['refill'],
  engine: ['top', 'start', 'climb'],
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
// What tells one kind of rover from another.
const KIND = ['top', 'start', 'corner', 'turn', 'loose', 'bumps', 'clear', 'air', 'mass', 'armour']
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
  const { keep, half } = pack.garage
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
  let dressed = false // compare rovers with their upgrades on
  let tapped = false // the last click came from a finger or a mouse
  let tried = {} // looks that are only tried on
  const designs = new Map() // what other rovers wear, by the id of the design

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
      for (const e of ENGINES) {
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
  /** "Courier · 7 upgrades" */
  const state = kind =>
    `<b>${esc(KINDS.find(k => k.id === kind)?.name)}</b> · ${plural(count(pack.garage.of(kind)))}`
  /** Every rover has its own parts, so each page of the shop says whose they are. */
  const whose = () =>
    `<div class="bench-for"><span>Upgrades for</span>${button('rover', `${esc(kindName())}${SWAP}`, 'bench-kind', `aria-label="${esc(kindName())}. Change the rover"`)}</div>`

  // ---- the first page ----
  pack.garage.hub = back => {
    page = null
    const hurt = wounds(own().damage)
    const wash = !!host.profile().wear?.wheels
    const paint = pack.paint3d ? 'paint' : 'skins'
    const entry = (act, name, art, main) => h.Yt(act, name, art, main)
    host.garage(
      h.Xn(host.profile(), back, back === 'home' ? 'Home' : 'Back') +
        h.vr(
          'Garage',
          `<p class="whose">${state(pack.garage.kind)}</p>` +
            h.ks(
              entry('upgrades', 'Upgrades', 'bolt', true),
              entry('rover', 'Rover', 'garage'),
              entry(paint, 'Paint &amp; stickers', 'paint'),
              entry('style', 'Style', 'star'),
              hurt.credits || wash ? entry('repair', 'Repair', 'settings') : '',
            ),
        ) +
        h.ti(h.jt('test', 'Test run', 'race'), h.jt('returnRace', 'Race', 'arrow', 'tab')),
      'garage',
    )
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
    const about = ABOUT[group]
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
    if (act === 'buy') return button('bench-do', `Buy · ${num(it.price)}`, 'action')
    if (act === 'first')
      return button('bench-pick:' + it.first, `First: ${esc(o.first.name)}`, 'action is-first')
    return button(
      'bench-do',
      `<span>${num(o.short)} more needed<small>Earn credits · ${placePay(1)} for a solo win</small></span>`,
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
    const art = line === 'tires' ? tread(step) : line === 'wheels' ? rimArt(+step) : ''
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
          ? '<p class="hint">Half price: another rover of yours has it.</p>'
          : ''
    const it = spoken(o.it, tracked())
    return `<h1 class="title">${esc(it.name)}</h1><p class="note">${esc(it.text)}</p>${note}<div class="figures">${bars(o.it)}</div>${action(o)}`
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
    k?.wear?.(it.build, show ? { show } : undefined)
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
        ? 'It shows while the turbo burns. This rover has no turbine yet.'
        : kind === 'horn'
          ? matchMedia('(pointer: coarse)').matches
            ? 'In a race the horn is beside the camera button.'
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
      const before = credits()
      host.credit(-price)
      runDown(before, credits())
      host.jingle('unlock')
    },
  })

  // ---- which rover ----
  function rover() {
    undress()
    page = 'rover'
    at = pack.garage.kind
    pack.paint3d?.list?.().then(list => list.forEach(d => designs.set(d.id, d.art)))
    host.garage(
      top() +
        `<section class="bench" data-page="rover" style="--row:${Math.ceil(KINDS.length / 2)}"><div class="bench-info" aria-live="polite"></div><div class="bench-steps">${KINDS.map(
          k =>
            button(
              'kind-pick:' + k.id,
              `<b>${esc(k.name)}</b><small></small>`,
              'gear',
              `data-key="${k.id}"`,
            ),
        ).join('')}</div></section>`,
      'rover',
      'rover',
    )
    drawKind()
    begin()
  }
  const drawKind = () => hold(drawRover)
  function drawRover() {
    const k = KINDS.find(x => x.id === at)
    for (const n of all('.gear')) {
      const mine = n.dataset.key === pack.garage.kind
      n.setAttribute('aria-pressed', String(n.dataset.key === at))
      n.toggleAttribute('data-first', n.dataset.key === at)
      n.classList.toggle('worn', mine)
      n.lastElementChild.innerHTML =
        (mine ? icon('check') : '') + plural(count(pack.garage.of(n.dataset.key)))
    }
    const mine = at === pack.garage.kind
    const n = count(pack.garage.of(at))
    // Bare against bare, so that one sees the rover and not what was bought for it.
    const parts = kind => (dressed && pack.garage.of(kind)?.build) || plain()
    const a = figures(parts(pack.garage.kind), pack.garage.kind)
    const b = figures(parts(at), at)
    const some = n || count(own())
    const choice = (on, name) =>
      button('kind-with:' + (on ? 1 : 0), name, '', `aria-pressed="${dressed === on}"`)
    $('.bench-info').innerHTML =
      `<h1 class="title">${esc(k.name)}</h1><p class="note">${esc(k.text)}</p><p class="built">Best at: ${esc(
        k.home.toLowerCase(),
      )}</p><div class="figures"><h3>${mine ? 'What it can do' : `Against your ${esc(kindName())}`}${
        some
          ? `<span class="versus">${choice(false, 'Stock')}${choice(true, 'With upgrades')}</span>`
          : ''
      }</h3>${KIND.map(key => barHtml(bar(key, a[key], b[key]))).join('')}</div>${button(
        'kind-wear',
        mine ? icon('check') + 'Your rover' : 'Choose',
        'action' + (mine ? ' is-worn' : ''),
      )}`
    center()
  }
  /** Build the rover of another kind in the garage. */
  function body(kind) {
    const p = host.profile()
    const mine = kind === pack.garage.kind
    const g = pack.garage.of(kind)
    const { damage: _, ...kit } = p.kit
    host.stage().pit(
      {
        ...kit,
        kind,
        skin: mine ? kit.skin : (g?.skin ?? livery(kind)),
        build: g?.build ?? plain(),
        ...(g?.damage ? { damage: g.damage } : {}),
      },
      mine ? host.art() : (designs.get(g?.art) ?? null),
      'rover',
      mine ? p.wear : (g?.wear ?? null),
    )
  }

  // ---- Repair ----
  function repair() {
    undress()
    page = 'repair'
    const w = wounds(own().damage)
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
            : `<p class="note">${wash ? 'Only dirt. Nothing is broken.' : 'Nothing is broken.'}</p>`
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
      short > 0 ? `Not enough: ${num(short)} more` : `Repair · ${num(price)}`,
      cls + (short > 0 ? ' is-short' : ''),
      'data-fix',
    )
  }
  function fix() {
    const { credits: price } = wounds(own().damage)
    if (price > credits()) return deny()
    host.credit(-price)
    own().damage = null
    host.clean()
    mend(pack)
    keep()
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
    if (bought) {
      const before = credits()
      host.credit(-buy(own(), at, before, half))
      runDown(before, credits())
      host.jingle('unlock')
      pack.pit.flash()
    } else {
      equip(own(), at)
      host.jingle('fit')
    }
    keep()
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
    pack.pit.frame(({ tall, wide }) => {
      const flag = page === 'style' && last.look === 'flag'
      if (tall)
        return page === 'upgrades'
          ? pack.touch?.handheld
            ? { x: 0.5, y: 0.265, zoom: 0.68 }
            : { x: 0.5, y: 0.29, zoom: 0.82 }
          : {
              // The pennant stands beside the rover: it comes to the middle, before the plain wall.
              x: flag ? (pennant.left ? 0.72 : 0.24) : 0.5,
              y: page === 'repair' ? 0.25 : 0.26,
              zoom: pack.touch?.handheld && !flag ? 0.76 : 0.86,
            }
      // Tires and kinds of rovers stand in two rows, so the rover stands higher.
      const rows =
        innerHeight > 520 &&
        (page === 'rover' || (page === 'upgrades' && last.line[last.group] === 'tires'))
      const low = page === 'upgrades' && last.group === 'body'
      return page === 'upgrades'
        ? { x: wide > 1.92 ? 0.455 : rows || low ? 0.48 : 0.47, y: rows ? 0.39 : 0.42, zoom: 0.88 }
        : page === 'repair'
          ? { x: 0.44, y: 0.44, zoom: 0.88 }
          : { x: flag && pennant.left ? 0.78 : 0.46, y: rows ? 0.4 : 0.42, zoom: 1 }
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
    page = null
    tried = {}
    pennant.rest()
    stop()
    pack.pit.ticker(null)
    pack.pit.show()
    kit()?.wear?.(own().build)
  }
  pack.garage.look = name =>
    name === 'flag'
      ? pennant.view()
      : name === 'repair' && at
        ? wounds(own().damage).list.find(x => x.id === at)?.view
        : undefined
  pack.garage.view = () => mounts({ kind: page === 'rover' && at ? at : pack.garage.kind }).view

  // ---- commands ----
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
    'kind-pick'(id) {
      if (id === at) return
      at = id
      body(id)
      drawKind()
    },
    'kind-with'(on) {
      dressed = on === '1'
      drawKind()
    },
    'kind-wear'() {
      if (at === pack.garage.kind) return
      const kind = at
      pack.garage.drive(kind).then(() => page === 'rover' && at === kind && body(kind))
      host.jingle('fit')
      pack.pit.flash()
      drawKind()
    },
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
  addEventListener('resize', () => page && all('.bench-lines, .bench-steps').forEach(edges))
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
