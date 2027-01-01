// Preserve native controls, selection, listeners and the original English
// source of each text node. No untrusted string ever becomes markup.
export function placeLabel(tag, raw, split, standing) {
  if (tag === 'en') return raw
  const match = raw.match(/^(\d*)(?:st|nd|rd|th)$/)
  if (!match) return raw
  const n = match[1] || split
  if (!n || !/^\d+$/.test(n)) return raw
  if (standing && (tag === 'ru' || tag === 'kk')) return '№' + n
  const endings = {
    es: '.º',
    'pt-BR': 'º',
    de: '.',
    fr: n === '1' ? 'er' : 'e',
    it: 'º',
    tr: '.',
    'zh-Hans': '名',
    ja: '位',
    fa: '‌ام',
    kk: '-орын',
    ru: '-е',
  }
  return endings[tag] === undefined ? raw : match[1] + endings[tag]
}

const attrs = ['title', 'aria-label', 'aria-description', 'aria-valuetext', 'placeholder', 'alt']
const ignore = [
  '[translate=no]',
  'script',
  'style',
  'pre',
  'code',
  'textarea',
  '[contenteditable=true]',
  'select[data-language] option',
  '[dir=auto]',
  '.chat-preview',
  '.room-chat ol p',
  '.rival small',
  '.day-names b',
  '.room-chat ol li:not(.own) b',
  '.me strong',
  '.rover-mini+b',
  '.against-name',
  '.driver-badge',
  '.grid-name strong',
  '.grid-face strong',
  '.grid-profile b',
  '.grid-person b',
  '.grid-model',
  '.record-driver',
  '.record-time',
  '.day-who strong',
  '.bench-info .title>span[title]',
  '.show-title h3',
  '.grid-rover',
  '.crew strong',
  '.slot>b',
  '.seat b',
  '.seat small',
  '.mp-intro-text strong',
  '.mp-crew b',
  '.mp-grid li b',
  '.crew [data-name] strong',
  '[data-driver-name]',
  '.acct-avatar+b',
  '.acct-identity b',
  '.acct-eyebrow span',
  '.cm-author span',
  '.cm-info b',
  '.cm-card>p',
  '.cm-sheet p',
  '.cm-starter strong',
  '.built-name .title',
  '.built-lap .kicker',
  '.desk-name',
  '.rover-rename span',
  '.rover-selection b',
  '.fleet-name',
  '.active-fleet b',
  '.bench-kind>span',
  '.setup-model',
  '.pilot-model',
  '.home-day strong',
  '.solo-circuit h1',
  '.tile>b',
  '.tile:not([data-track])>q',
  '.select-race span',
  '.course-page .lead .title',
  '.up-next>b',
  '.race-now [data-track-name]',
  '.tags [data-tag]',
  '[data-driver] strong',
  '.recap strong',
  '.standings strong',
  '.wordmark',
  '.avatar',
  '[data-tag-name]',
  '[data-day-leader] b',
].join(',')
const hot = new Set(['race', 'replay', 'drive', 'watch'])
const options = {
  subtree: true,
  childList: true,
  characterData: true,
  attributes: true,
  attributeFilter: attrs,
}
const nodesOnly = { childList: true }

export function localize(ui) {
  const doc = ui.ownerDocument
  let tag = 'en',
    text,
    page = '',
    pending = 0
  const sources = new WeakMap()
  const observer = new MutationObserver(records => {
    for (const r of records) {
      if (!r.target.isConnected) continue
      if (r.type === 'attributes') attribute(r.target, r.attributeName)
      else if (r.type === 'characterData') label(r.target)
      else
        for (const n of r.addedNodes) {
          if (!n.isConnected) continue
          if (n.nodeType === 1 && r.target === doc.body && n !== ui) observer.observe(n, options)
          scan(n)
        }
    }
  })
  function localized(node, key, current) {
    if (!current || current.length > 720) return current
    const info = sources.get(node)
    const prior = info?.[key]
    if (prior && prior.tag === tag && prior.result === current) return current
    const raw = prior?.result === current ? prior.raw : current
    const weather =
      raw === 'Clear' &&
      node.parentElement?.closest('.solo-forecast,.weather,.weather-group,.conditions')
    const camera = raw === 'View' && node.parentElement?.matches('label[for=select-camera]')
    const chase = raw === 'Chase' && node.parentElement?.closest('#select-camera')
    // A map really can be called "garage". Only the verb in its
    // accessibility label belongs to the interface in that case.
    const map =
      key === 'aria-label' &&
      node.matches('.cm-main,.cm-play,.cm-star,.cm-author') &&
      raw.match(/^(Open|Play|Edit|Race|View|Favorite) (.+)$/)
    const goal =
      key === 'aria-label' && node.matches('.cm-goals button')
        ? raw.match(/^(No ghost|Next faster|Personal|World record|Challenge) (.+)$/)
        : key === 'text' && node.parentElement?.matches('.cm-goal-title')
          ? raw.match(/^(Next faster|Personal|World record|Challenge) · (.+) · ([\d:.]+)$/)
          : null
    let target
    if (goal && tag !== 'en') {
      const [, kind, user, time] = goal
      // The local best has no remote driver. Rival names stay verbatim
      // even when someone races under a name like "Ready" or "Back".
      const personal = kind === 'Personal' && user === 'Your best'
      const title = personal ? 'Your best' : kind
      target = [text.format(title), personal || kind === 'No ghost' ? null : user, time]
        .filter(Boolean)
        .join(' · ')
    }
    if (key === 'text' && tag !== 'en' && /^(?:\d+)?(?:st|nd|rd|th)$/.test(raw)) {
      const el = node.parentElement
      const standing = el.matches('.standing b,.rank-line b')
      if (standing || el.matches('.place,.place sup'))
        target = placeLabel(tag, raw, el.previousSibling?.textContent, standing)
    }
    const result =
      tag === 'en'
        ? raw
        : target
          ? target
          : map
            ? text.format(map[1] + ' {name}', { name: map[2] })
            : text.translate(
                weather ? 'Clear weather' : camera ? 'Camera view' : chase ? 'Chase camera' : raw,
              )
    if (result !== raw || prior) {
      const record = info ?? {}
      record[key] = { raw, result, tag }
      if (!info) sources.set(node, record)
    }
    return result
  }
  function label(n) {
    const p = n.parentElement
    if (!p || !n.data.trim() || p.closest(ignore)) return
    if (p.id === 'cm-panel-title' && !p.closest('.cm-sheet')?.querySelector('[data-copy]')) return
    if (n.data.trim() === 'Rookie' && !p.closest('.options,.pilot-rank')) return
    const result = localized(n, 'text', n.data)
    if (n.data !== result) n.data = result
  }
  function attribute(el, key) {
    const current = el.getAttribute(key)
    if (!current || el.closest(ignore)) return
    if (key === 'placeholder' && el.matches('#new-name,#rover-name')) return
    if (
      key === 'aria-label' &&
      el.matches('[data-act^=room-seat]') &&
      !/,( host| ready)$/.test(current) &&
      sources.get(el)?.[key]?.result !== current
    )
      return
    const result = localized(el, key, current)
    if (result !== current) el.setAttribute(key, result)
  }
  function scan(node) {
    if (node.nodeType === 3) return label(node)
    if (node.nodeType !== 1 || node.matches('style,script,[translate=no]')) return
    if (node.matches('canvas,svg')) {
      for (const key of attrs) if (node.hasAttribute(key)) attribute(node, key)
      return
    }
    const tree = doc.createTreeWalker(node, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT)
    for (let cur = node; cur; cur = tree.nextNode()) {
      if (cur.nodeType === 3) label(cur)
      else if (cur.hasAttributes())
        for (const key of attrs) if (cur.hasAttribute(key)) attribute(cur, key)
    }
  }
  function observe() {
    if (tag === 'en') return
    // Dynamic menus, modals and announcements only. Racing telemetry updates
    // at frame rate: scan the HUD once and only notice new top-level panes.
    observer.observe(doc.body, nodesOnly)
    observer.observe(ui, hot.has(page) ? nodesOnly : options)
    for (const n of doc.body.children)
      if (n !== ui && !n.matches('canvas,script,style')) observer.observe(n, options)
  }
  function screen(name) {
    page = name
    if (tag === 'en') return
    observer.disconnect()
    scan(ui)
    fitSoon()
    observe()
  }
  function change(next, id, name) {
    observer.disconnect()
    const prev = tag
    tag = id
    text = next
    page = name ?? page
    for (const [key, field] of Object.entries({
      filters: 'Filters',
      empty: 'No matching driver',
      race: 'Race',
      doppler: 'Doppler',
    })) {
      if (tag === 'en') doc.documentElement.style.removeProperty('--rr-' + key)
      else
        doc.documentElement.style.setProperty('--rr-' + key, JSON.stringify(text.translate(field)))
    }
    if (id === 'en' && prev === 'en') return
    for (const n of doc.body.children) scan(n)
    fitSoon()
    observe()
  }
  function fitSoon() {
    if (pending || hot.has(page)) return
    pending = requestAnimationFrame(() => {
      pending = 0
      if (hot.has(page)) return
      for (const n of ui.querySelectorAll('[data-locale-size]')) {
        n.removeAttribute('data-locale-size')
        n.style.removeProperty('--locale-size')
      }
      if (tag === 'en') return
      const sizes = []
      for (const n of ui.querySelectorAll(
        'button.tab,button.side,.race-key b,.rk-tabs .rk-btn,.rk-self small,.rk-race,.cm-switch,.cm-link,.cm-bar h1,[data-act=kind-buy],.cm-bar .cm-create,.cm-play,.door>b,.race-setup span,.home-day>b,.me strong,.rr-settings-title>span,.main-title,.title:not(.rr-settings-title),.action,.setup-model,.home-day strong',
      )) {
        const width =
          n.clientWidth -
          (n.matches('.rk-tabs .rk-btn') ? 10 : n.matches('.options .tabs .tab') ? 7 : 0)
        if (width <= 0 || n.scrollWidth <= width + 1) continue
        const base = parseFloat(getComputedStyle(n).fontSize)
        sizes.push([n, Math.max(10, Math.floor(((base * width) / n.scrollWidth) * 0.98))])
      }
      for (const [n, size] of sizes) {
        n.setAttribute('data-locale-size', '')
        n.style.setProperty('--locale-size', size + 'px')
      }
    })
  }
  window.addEventListener('resize', () => {
    if (tag !== 'en') fitSoon()
  })
  return {
    screen,
    change,
    scan: n => {
      if (tag !== 'en') scan(n)
    },
  }
}
