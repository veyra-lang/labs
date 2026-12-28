// Trusted, static templates only. Keep the actual controls, subscriptions,
// canvas contexts and focus in place. Text and accessible labels may vary.
// Both structures are checked before the first live child is replaced.
const translatedAttrs = new Set([
  'title',
  'aria-label',
  'aria-description',
  'aria-placeholder',
  'aria-roledescription',
  'placeholder',
  'alt',
  'label',
  'lang',
])
const registrations = new WeakMap()
const russian = ru => ru
const english = (_ru, en) => en

function check(condition, path) {
  if (!condition) throw Error('Translations must use the same structure at ' + path)
}
function markup(doc, render, choose) {
  const host = doc.createElement('template')
  const source = render(choose)
  if (typeof source !== 'string') throw TypeError('Expected a translated HTML string')
  host.innerHTML = source
  return host.content
}
function compare(ru, en, path, link) {
  check(ru.nodeType === en.nodeType && ru.nodeName === en.nodeName, path)
  if (ru.nodeType === 3) {
    if (ru.data !== en.data) {
      const option = ru.parentElement
      if (option?.localName === 'option')
        check(option.hasAttribute('value'), path + ' (option needs a stable value)')
      link(ru, en, null, ru.data, en.data)
    }
    return
  }
  if (ru.nodeType === 1) {
    check(ru.namespaceURI === en.namespaceURI, path)
    check(ru.attributes.length === en.attributes.length, path + ' attributes')
    for (const attr of ru.attributes) {
      const other = en.getAttribute(attr.name)
      if (attr.value === other) continue
      check(other != null && translatedAttrs.has(attr.name), path + ' @' + attr.name)
      link(ru, en, attr.name, attr.value, other)
    }
    // Text inside these controls is content, never a translated label.
    if (ru.localName === 'textarea' || ru.hasAttribute('contenteditable')) return
  }
  check(ru.childNodes.length === en.childNodes.length, path + ' children')
  for (let i = 0; i < ru.childNodes.length; i++) {
    const child = ru.childNodes[i]
    compare(
      child,
      en.childNodes[i],
      path + '/' + (child.id || child.nodeName) + '[' + i + ']',
      link,
    )
  }
}

function update(records, tr) {
  for (const item of records) {
    const { target, name, last } = item
    const text = tr(item.ru, item.en)
    // An application may have replaced a caption with a dynamic status.
    // Leave it to scene.language() instead of restoring the startup label.
    const current = name ? target.getAttribute(name) : target.data
    if (current === last && current !== text) {
      if (name) target.setAttribute(name, text)
      else target.data = text
    }
    item.last = text
  }
}

/** Install one translated template. Later language changes patch labels only. */
export function localizeHTML(app, node, render) {
  const ru = markup(node.ownerDocument, render, russian)
  const en = markup(node.ownerDocument, render, english)
  const records = []
  compare(ru, en, node.id || node.nodeName, (a, b, name, r, e) => {
    records.push({ target: app.tr(a, b), name, ru: r, en: e, last: app.tr(r, e) })
  })
  node.replaceChildren(app.tr(ru, en))
  const previous = registrations.get(node)
  if (previous) previous.records = records
  else {
    const binding = { records }
    registrations.set(node, binding)
    app.localize(() => update(binding.records, app.tr))
  }
  return node
}
