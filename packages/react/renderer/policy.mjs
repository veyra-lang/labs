// One host vocabulary for HTML, live updates and attaching to existing nodes.
// Components and event handlers are trusted application code. Data must never
// turn into a raw tag, handler string, stylesheet or executable URL.
export const html = 'http://www.w3.org/1999/xhtml'
export const svg = 'http://www.w3.org/2000/svg'
const words = s => new Set(s.trim().split(/\s+/))
const htmlTags = words(
  'a abbr address area article aside audio b bdi bdo blockquote br button canvas caption cite code ' +
    'col colgroup data datalist dd del details dfn dialog div dl dt em fieldset figcaption figure ' +
    'footer form h1 h2 h3 h4 h5 h6 header hgroup hr i img input ins kbd label legend li main map ' +
    'mark menu meter nav ol optgroup option output p picture pre progress q rp rt ruby s samp search ' +
    'section select slot small source span strong sub summary sup table tbody td textarea tfoot th ' +
    'thead time tr track u ul var video wbr',
)
const svgTags = words(
  'svg a circle clipPath defs desc ellipse g image line linearGradient marker mask path pattern ' +
    'polygon polyline radialGradient rect stop symbol text textPath title tspan use view',
)
const voidTags = words('area br col hr img input source track wbr')
export const isVoid = tag => voidTags.has(tag)
export function checkTag(tag, inSVG) {
  if (typeof tag !== 'string' || !(inSVG || tag === 'svg' ? svgTags : htmlTags).has(tag))
    throw TypeError('Unsupported tag')
}

const aliases = new Map([
  ['className', 'class'],
  ['htmlFor', 'for'],
  ['acceptCharset', 'accept-charset'],
  ['httpEquiv', 'http-equiv'],
  ['xlinkHref', 'xlink:href'],
  ['xmlSpace', 'xml:space'],
  ['xmlLang', 'xml:lang'],
  ['xmlnsXlink', 'xmlns:xlink'],
])
const hyphenated = words(
  'alignmentBaseline baselineShift clipPath clipRule colorInterpolation colorRendering ' +
    'dominantBaseline fillOpacity fillRule floodColor floodOpacity fontFamily fontSize fontStyle ' +
    'fontWeight imageRendering letterSpacing markerEnd markerMid markerStart pointerEvents ' +
    'shapeRendering stopColor stopOpacity strokeDasharray strokeDashoffset strokeLinecap ' +
    'strokeLinejoin strokeMiterlimit strokeOpacity strokeWidth textAnchor textDecoration ' +
    'transformOrigin vectorEffect wordSpacing writingMode',
)
const forbidden = words(
  'srcdoc innerhtml outerhtml dangerouslysetinnerhtml is srcset imagesrcset ping ' +
    'attributionsrc __proto__ constructor prototype',
)
const addresses = words(
  'href xlink:href src action formaction poster cite background longdesc usemap',
)
const booleanText = words(
  'contenteditable draggable spellcheck focusable preservealpha externalresourcesrequired',
)
const dashed = name => name.replace(/[A-Z]/g, c => '-' + c.toLowerCase())
export function attributeName(name, inSVG) {
  if (!/^[a-zA-Z_][\w:-]*$/.test(name) || forbidden.has(name.toLowerCase()))
    throw TypeError('Unsupported attribute')
  const n = aliases.get(name) ?? name
  if (/^on/i.test(n) || (n.toLowerCase() === 'style' && name !== 'style'))
    throw TypeError('Unsupported attribute')
  return inSVG ? (hyphenated.has(n) ? dashed(n) : n) : n.toLowerCase()
}
export function eventProp(name, fn) {
  if (!/^on[a-zA-Z][a-zA-Z0-9]*$/.test(name) || (fn != null && typeof fn !== 'function'))
    throw TypeError('Event handlers must be functions on a valid event name')
}
export function hostText(value) {
  if (!['string', 'number', 'bigint', 'boolean'].includes(typeof value))
    throw TypeError('Expected a scalar attribute value')
  const text = String(value)
  if (text.includes('\0')) throw TypeError('Unsupported NUL in markup')
  return text
}

function checkURL(tag, name, value) {
  // The parser ignores tab and newline characters in a scheme. Reject the
  // ambiguous spelling entirely, including backslashes and network paths.
  const text = value.trim()
  const scheme = text.match(/^([a-z][a-z0-9+.-]*):/i)?.[1]?.toLowerCase()
  if (
    /[\u0000-\u001f\u007f\\]/.test(value) ||
    text.startsWith('//') ||
    (scheme &&
      scheme !== 'https' &&
      scheme !== 'http' &&
      !(
        (tag === 'a' || tag === 'area') &&
        name === 'href' &&
        (scheme === 'mailto' || scheme === 'tel')
      ))
  )
    throw TypeError('Unsupported URL scheme')
  if (tag === 'use' && !text.startsWith('#')) throw TypeError('Unsupported external SVG reference')
}

const unitless = words(
  'animationIterationCount aspectRatio borderImageOutset borderImageSlice borderImageWidth ' +
    'boxFlex boxFlexGroup boxOrdinalGroup columnCount columns counterIncrement fillOpacity ' +
    'flex flexGrow flexPositive flexShrink flexNegative flexOrder floodOpacity fontWeight ' +
    'gridArea gridRow gridRowEnd gridRowSpan gridRowStart gridColumn gridColumnEnd gridColumnSpan ' +
    'gridColumnStart lineClamp lineHeight opacity order orphans scale stopOpacity strokeDasharray ' +
    'strokeDashoffset strokeMiterlimit strokeOpacity strokeWidth tabSize widows zIndex zoom',
)
const functions = words(
  'rgb rgba hsl hsla hwb lab lch oklab oklch color color-mix calc clamp min max var ' +
    'matrix matrix3d translate translatex translatey translatez translate3d scale scalex scaley ' +
    'scalez scale3d rotate rotatex rotatey rotatez rotate3d skew skewx skewy perspective ' +
    'linear-gradient radial-gradient conic-gradient repeating-linear-gradient repeating-radial-gradient ' +
    'repeat minmax fit-content cubic-bezier steps blur brightness contrast drop-shadow grayscale ' +
    'hue-rotate invert opacity saturate sepia inset circle ellipse polygon',
)
const unsafeCSS = /[\\;{}<>\u0000-\u001f\u007f@]|\/\*/
function styleText(style) {
  if (typeof style !== 'object' || Array.isArray(style)) throw TypeError('Style must be an object')
  const pairs = []
  for (const [name, value] of Object.entries(style)) {
    if (
      !/^(?:--[a-zA-Z0-9_-]+|[a-zA-Z][a-zA-Z0-9-]*)$/.test(name) ||
      /^(?:cssText|constructor|prototype)$/i.test(name)
    )
      throw TypeError('Unsupported style key')
    if (value == null || value === '') continue
    if (typeof value !== 'string' && !Number.isFinite(value))
      throw TypeError('Unsupported style value')
    const custom = name.startsWith('--')
    const key = custom ? name : dashed(name).replace(/^ms-/, '-ms-')
    const text =
      typeof value === 'number' && value !== 0 && !custom && !unitless.has(name)
        ? value + 'px'
        : String(value).trim()
    if (unsafeCSS.test(text)) throw TypeError('Unsupported style value')
    for (const match of text.matchAll(/([a-zA-Z_-][a-zA-Z0-9_-]*)\s*\(/g))
      if (!functions.has(match[1].toLowerCase())) throw TypeError('Unsupported style function')
    pairs.push(key + ':' + text)
  }
  return pairs.join(';') || null
}
export function attributeValue(tag, name, value, inSVG) {
  if (value == null) return null
  if (name === 'style') return styleText(value)
  const lower = name.toLowerCase()
  if (
    typeof value === 'boolean' &&
    lower !== 'value' &&
    !booleanText.has(lower) &&
    !/^(aria|data)-/.test(lower)
  )
    return value ? '' : null
  const text = hostText(value)
  if (addresses.has(lower)) checkURL(tag, lower, text)
  if (
    inSVG &&
    /^(?:fill|stroke|clip-path|filter|mask|cursor|marker(?:-start|-mid|-end)?)$/.test(lower)
  ) {
    if (
      (unsafeCSS.test(text) || /url\s*\(/i.test(text)) &&
      !/^url\(#[a-zA-Z_][\w:.-]*\)$/.test(text)
    )
      throw TypeError('Unsupported SVG paint')
  }
  return text
}

const htmlEntities = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
  '\r': '&#13;',
}
export const escapeHTML = value => value.replace(/[&<>"'\r]/g, c => htmlEntities[c])

// For the text of an inert application/json block only. Never emit a script
// element or splice JSON into an HTML attribute or JavaScript expression.
export function serializeData(value) {
  let json
  try {
    json = JSON.stringify(value, (_, v) => {
      if (
        v === undefined ||
        typeof v === 'bigint' ||
        typeof v === 'function' ||
        typeof v === 'symbol' ||
        (typeof v === 'number' && !Number.isFinite(v))
      )
        throw new TypeError()
      return v
    })
  } catch {
    throw TypeError('Expected finite, acyclic JSON data')
  }
  return json.replace(
    /[<>&\u2028\u2029]/g,
    char => '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0'),
  )
}
export function prefix(value = '') {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{0,80}$/.test(value))
    throw TypeError(
      'Use up to 80 ASCII letters, digits, hyphens or underscores for identifierPrefix',
    )
  return value
}

export function setAttribute(el, name, value) {
  if (value == null) el.removeAttribute(name)
  else if (name === 'xlink:href') el.setAttributeNS('http://www.w3.org/1999/xlink', name, value)
  else if (name === 'xmlns:xlink') el.setAttributeNS('http://www.w3.org/2000/xmlns/', name, value)
  else if (name === 'xml:space' || name === 'xml:lang')
    el.setAttributeNS('http://www.w3.org/XML/1998/namespace', name, value)
  else el.setAttribute(name, value)
}
