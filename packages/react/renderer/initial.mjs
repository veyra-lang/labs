// Describe each host once, before either producing HTML or touching a live
// document. Recovery uses the same canonical attribute names as the server.
import {
  attributeName,
  attributeValue,
  checkTag,
  escapeHTML,
  eventProp,
  hostText,
  isVoid,
} from './policy.mjs'

const blockInParagraph = new Set(
  'address article aside blockquote div dl fieldset footer form h1 h2 h3 h4 h5 h6 header hgroup hr main menu nav ol p pre search section table ul'.split(
    ' ',
  ),
)
const contents = new Map([
  ['table', new Set(['caption', 'colgroup', 'thead', 'tbody', 'tfoot'])],
  ['thead', new Set(['tr'])],
  ['tbody', new Set(['tr'])],
  ['tfoot', new Set(['tr'])],
  ['tr', new Set(['th', 'td'])],
  ['colgroup', new Set(['col'])],
  ['select', new Set(['option', 'optgroup', 'hr'])],
  ['optgroup', new Set(['option'])],
])

// The browser closes elements or inserts a tbody for these structures.
// Refuse them before a generated server tree and the DOM can diverge.
function nesting(parent, tag) {
  if (!parent || parent.svg) return
  const allowed = contents.get(parent.tag)
  if (allowed && !allowed.has(tag)) throw TypeError('Unsupported element inside ' + parent.tag)
  if (parent.paragraph && blockInParagraph.has(tag)) throw TypeError('Unsupported block inside p')
  if (
    (tag === 'button' && parent.button) ||
    (tag === 'form' && parent.form) ||
    (tag === 'a' && parent.anchor)
  )
    throw TypeError('Unsupported nested ' + tag)
}
export function checkText(parent, text) {
  if (parent && !parent.svg && contents.has(parent.tag) && /[^\t\n\f\r ]/.test(text))
    throw TypeError('Unsupported text inside ' + parent.tag)
}
export function selection(value, multiple) {
  if (value == null) return null
  if (multiple !== Array.isArray(value))
    throw TypeError(
      multiple ? 'A multiple select needs an array of values' : 'A single select needs one value',
    )
  return { values: new Set((multiple ? value : [value]).map(hostText)), multiple, found: false }
}
export function selectValues(el, value, defaults = false) {
  const match = selection(value, el.multiple)
  if (!match) return
  let first
  for (const item of el.options) {
    const pick = (match.multiple || !match.found) && match.values.has(item.value)
    if (defaults) item.defaultSelected = pick
    item.selected = pick
    if (pick) match.found = true
    if (!item.disabled && !item.parentElement?.disabled) first ??= item
  }
  if (!match.found && !match.multiple && first) first.selected = true
}
function pair(props, controlled, initial) {
  if (props[controlled] != null && props[initial] != null)
    throw TypeError('Choose ' + controlled + ' or ' + initial + ' for this control')
  return props[controlled] ?? props[initial]
}

export function checkControl(tag, props) {
  const model = pair(props, 'value', 'defaultValue')
  if (tag === 'input') {
    pair(props, 'checked', 'defaultChecked')
    if (props.children != null && typeof props.children !== 'boolean')
      throw TypeError('An input cannot have children')
    if (model != null && String(props.type).toLowerCase() === 'file' && hostText(model))
      throw TypeError('Do not set a file input value')
  } else if (
    tag === 'textarea' &&
    model != null &&
    props.children != null &&
    typeof props.children !== 'boolean'
  )
    throw TypeError('Use either a textarea value or its text child')
  return model
}

export function describe(node, parent, inSVG, single) {
  const { type: tag, props } = node
  checkTag(tag, inSVG)
  nesting(parent, tag)
  const isSVG = inSVG || tag === 'svg'
  const value = props.children
  const children = value != null && typeof value !== 'boolean'
  if (!isSVG && isVoid(tag) && children) throw TypeError('A void element cannot have children')
  if ((tag === 'textarea' || tag === 'option' || tag === 'title') && children && !single)
    throw TypeError(tag + ' needs a single text child')
  const host = {
    tag,
    svg: isSVG,
    attrs: new Map(),
    paragraph: tag === 'p' || parent?.paragraph,
    button: tag === 'button' || parent?.button,
    form: tag === 'form' || parent?.form,
    anchor: tag === 'a' || parent?.anchor,
    selection: parent?.selection,
    text: single ? hostText(value) : null,
  }
  if (single) checkText(host, host.text)
  const input = tag === 'input'
  const select = tag === 'select'
  const area = tag === 'textarea'
  const control = input || area || select
  const model = control ? checkControl(tag, props) : null
  const checked = input ? (props.checked ?? props.defaultChecked) : null
  if (select) host.selection = selection(model, !!props.multiple)
  if (area && model != null) {
    host.text = hostText(model)
  }
  const names = new Set()
  let count = 0,
    live = false
  for (const key of Object.keys(props)) {
    if (key === 'key' || key === 'ref' || key === 'children') continue
    count++
    const raw = props[key]
    if (/^on/i.test(key)) {
      eventProp(key, raw)
      continue
    }
    const name = attributeName(key, isSVG)
    if (names.has(name)) throw TypeError('Duplicate attribute')
    names.add(name)
    if (
      (control && ['defaultValue', 'value'].includes(key)) ||
      (input && ['checked', 'defaultChecked'].includes(key)) ||
      (tag === 'option' && key === 'selected')
    ) {
      live = true
      continue
    }
    if (
      !isSVG &&
      ['value', 'checked', 'selected', 'muted', 'defaultvalue', 'defaultchecked'].includes(name) &&
      key !== name
    )
      throw TypeError('Unsupported form property spelling')
    if (name === 'muted' || name === 'value') live = true
    const text = attributeValue(tag, name, raw, isSVG)
    if (text != null) host.attrs.set(name, text)
  }
  if (input) {
    if (model != null) {
      const initial = hostText(model)
      const kind = host.attrs.get('type')?.toLowerCase()
      if (initial && (kind === 'file' || kind === 'password'))
        throw TypeError('Do not serialize sensitive input values')
      host.attrs.set('value', initial)
    }
    if (checked) host.attrs.set('checked', '')
  }
  if (tag === 'option') {
    const choice = host.selection
    let selected = !!props.selected
    if (choice) {
      const key = host.attrs.get('value') ?? (host.text ?? '').trim().replace(/[\t\n\f\r ]+/g, ' ')
      selected = (choice.multiple || !choice.found) && choice.values.has(key)
      if (selected) choice.found = true
    }
    if (selected) host.attrs.set('selected', '')
  }
  node.flat = single && !live ? count : -1
  return host
}

// Adjacent text expressions need no marker in the source. Hydration splits
// the browser's coalesced Text node at the original expression boundaries.
function emit(nodes, result) {
  for (const node of nodes) {
    if (typeof node.type === 'function') {
      emit(node.children, result)
      continue
    }
    const host = node.host
    if (!host) {
      if (node.props) result.push(escapeHTML(node.props))
      continue
    }
    const { tag, attrs, text } = host
    result.push('<' + tag)
    for (const [name, value] of attrs) result.push(' ' + name + '="' + escapeHTML(value) + '"')
    result.push('>')
    if (!host.svg && isVoid(tag)) continue
    const at = result.length
    if (text != null) result.push(escapeHTML(text))
    else emit(node.children, result)
    // The HTML parser strips one line feed immediately after these tags.
    if ((tag === 'pre' || tag === 'textarea') && result[at]?.startsWith('\n'))
      result[at] = '\n' + result[at]
    result.push('</' + tag + '>')
  }
}
export function markup(nodes) {
  const result = []
  emit(nodes, result)
  return result.join('')
}
