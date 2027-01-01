// Read *coordinates* from a user-selected file. Never load any referenced
// tiles, templates, XML links, scripts, materials, media or network files.
import { decode } from './editor-link.mjs'
import { nameOf } from './editor-sketch.mjs'

export const MAX_ROUTE_BYTES = 2 * 1024 * 1024
const MAX_ROUTES = 256
const MAX_POINTS = 40000
const malformed = 'Choose a road with at least three distinct points.'
const wrong = 'Use a BeamNG road, TORCS XML, Tiled path, GPX, GeoJSON, CSV or Rover file.'
const long = 'Choose a smaller file or export a single path.'
const invalid = 'The file contains invalid coordinates.'
const fail = message => {
  throw Error(message)
}
const number = value => {
  if (
    value === null ||
    !['number', 'string'].includes(typeof value) ||
    (typeof value === 'string' &&
      (!value.trim() || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d+)?$/.test(value.trim())))
  )
    fail(invalid)
  const n = Number(value)
  if (!Number.isFinite(n) || Math.abs(n) > 1e9) fail(invalid)
  return n
}
function point(x, z, h, width) {
  return {
    x: number(x),
    z: number(z),
    ...(h == null ? {} : { h: number(h) }),
    ...(width == null ? {} : { width: number(width) }),
  }
}

// Longitudes can wrap across 180°. Drop absolute coordinates and metadata
// before a part ever reaches the canvas, editor state, storage or the network.
function local(points) {
  const east = points[0].x,
    north = points[0].z
  const unit = (6371000 * Math.PI) / 180
  const width =
    unit * Math.cos(((points.reduce((n, p) => n + p.z, 0) / points.length) * Math.PI) / 180)
  return points.map(p => {
    if (Math.abs(p.x) > 180 || Math.abs(p.z) > 90) fail(invalid)
    const dx = ((p.x - east + 540) % 360) - 180
    return { ...p, x: dx * width, z: (north - p.z) * unit }
  })
}
function short(points) {
  const out = []
  let prev
  for (const p of points) {
    if (prev && prev.x === p.x && prev.z === p.z) continue
    out.push(p)
    prev = p
  }
  if (out.length > 2 && out[0].x === prev.x && out[0].z === prev.z) out.pop()
  return out
}

function csv(text, add) {
  const rows = text
    .split(/\r\n?|\n/)
    .map(v => v.trim())
    .filter(v => v && !v.startsWith('#'))
  const first = rows[0] || ''
  const sep = first.includes(';') ? ';' : first.includes('\t') ? '\t' : ','
  if (!first.includes(sep)) fail(wrong)
  const read = row =>
    row.split(sep).map(value =>
      value
        .trim()
        .replace(/^"(.*)"$/, '$1')
        .trim(),
    )
  const labels = read(first).map(v => v.toLowerCase())
  const find = (...names) => labels.findIndex(v => names.includes(v))
  let x = 0,
    z = 1,
    h = 2,
    w = 3,
    geo = false
  if (labels.some(label => /[a-df-z]/i.test(label))) {
    rows.shift()
    x = find('x', 'lon', 'lng', 'longitude')
    geo = x >= 0 && labels[x] !== 'x'
    z = geo ? find('lat', 'latitude') : find('z')
    h = find('height', 'h', 'elevation', 'ele', 'altitude', 'alt')
    if (z === -1 && !geo) z = find('y')
    if (h === -1 && z !== find('y') && !geo) h = find('y')
    w = find('width', 'roadwidth', 'width_m')
    if (x < 0 || z < 0)
      fail('Use x,z,height,width or longitude,latitude,elevation as the CSV header.')
  }
  if (rows.length > MAX_POINTS) fail(long)
  const p = rows.map(line => {
    const values = read(line)
    return point(values[x], values[z], values[h] || undefined, values[w] || undefined)
  })
  add('CSV', null, p, geo)
}

// TORCS v4 and compatible Speed Dreams segment lists. Convert only
// straight lengths and turn geometry. No side assets, pits or 3D models.
function segmentTrack(doc, add) {
  const child = (parent, key) =>
    [...parent.children].find(t => t.localName === 'section' && t.getAttribute('name') === key)
  const main = child(doc.documentElement, 'Main Track')
  const segments = main && child(main, 'Track Segments')
  if (!segments) fail('Choose a TORCS file with Main Track and Track Segments.')
  const attrs = parent => {
    const data = new Map()
    for (const n of parent.children) {
      const key = n.getAttribute('name')
      if (n.localName === 'attnum') {
        const v = number(n.getAttribute('val'))
        const unit = n.getAttribute('unit')
        const factor =
          unit === 'deg'
            ? Math.PI / 180
            : unit === 'ft'
              ? 0.3048
              : unit === 'km'
                ? 1000
                : unit === '%'
                  ? 0.01
                  : 1
        data.set(key, v * factor)
      } else if (n.localName === 'attstr' && key === 'type') data.set(key, n.getAttribute('val'))
    }
    return (key, fallback) => data.get(key) ?? fallback
  }
  let x = 0,
    z = 0,
    h = 0,
    heading = 0,
    w = attrs(main)('width', 6)
  const out = []
  for (const part of segments.children) {
    if (part.localName !== 'section') continue
    const get = attrs(part),
      kind = get('type')
    if (!['str', 'lft', 'rgt'].includes(kind)) fail('Use straight and left or right turn segments.')
    const bend = kind !== 'str',
      r = bend ? get('radius') : 0,
      end = get('end radius', r)
    const arc = bend ? get('arc') : 0
    if (bend && !(r > 0 && end > 0 && arc > 0 && arc <= Math.PI * 2 + 0.001))
      fail('Check the radius and angle of each turn.')
    const length = bend ? ((r + end) * arc) / 2 : get('lg')
    if (!(length > 0 && length < 1e6)) fail('Check the segment lengths.')
    const count = bend
      ? Math.max(3, Math.ceil(arc * 18))
      : Math.min(180, Math.max(2, Math.ceil(length / 15)))
    if (out.length + count >= MAX_POINTS) fail(long)
    h = get('z start', h)
    w = get('start width', w)
    const last = get('z end', h + length * get('grade', 0))
    const to = get('end width', w)
    const delta = (arc / count) * (kind === 'rgt' ? 1 : -1)
    for (let i = 0; i < count; i++) {
      out.push(point(x, z, h + ((last - h) * i) / count, w + ((to - w) * i) / count))
      const radius = r + ((end - r) * (i + 0.5)) / count
      const chord = bend ? 2 * radius * Math.sin(Math.abs(delta) / 2) : length / count
      x += Math.cos(heading + delta / 2) * chord
      z += Math.sin(heading + delta / 2) * chord
      heading += delta
    }
    h = last
    w = to
  }
  out.push(point(x, z, h, w))
  add('TORCS XML', null, out)
}

function xml(raw, add) {
  // TORCS commonly declares a local params.dtd. Strip a plain declaration
  // without resolving it. Reject all internal subsets, references and scripts.
  const text = raw.replace(
    /<!DOCTYPE\s+params\s+SYSTEM\s+(?:"[^"<>\[\]]{1,180}"|'[^'<>\[\]]{1,180}')\s*>/i,
    '',
  )
  if (
    /<!\s*(doctype|entity)|<\?xml-stylesheet|<(?:[\w-]+:)?(?:script|image|style|iframe|svg|object|embed)\b/i.test(
      text,
    )
  )
    fail('Choose a plain route XML without external content.')
  if (typeof DOMParser !== 'function') fail('Open XML routes in the game.')
  const doc = new DOMParser().parseFromString(text, 'application/xml')
  if (doc.querySelector('parsererror')) fail('Choose a valid XML route.')
  if (doc.documentElement.localName === 'params') return segmentTrack(doc, add)
  if (doc.documentElement.localName !== 'gpx') fail('Choose a GPX or TORCS route.')
  let total = 0
  for (const [tag, child] of [
    ['trkseg', 'trkpt'],
    ['rte', 'rtept'],
  ]) {
    for (const group of doc.getElementsByTagNameNS('*', tag)) {
      const pts = []
      for (const p of group.children) {
        if (p.localName !== child) continue
        if (++total > MAX_POINTS) fail(long)
        const ele = [...p.children].find(n => n.localName === 'ele')?.textContent
        pts.push(point(p.getAttribute('lon'), p.getAttribute('lat'), ele))
      }
      add('GPX', null, pts, true)
    }
  }
}

function json(text, add) {
  let data
  try {
    data = JSON.parse(text)
  } catch {
    // BeamNG items.level.json has one object per line, including non-road objects.
    const rows = text.split(/\r?\n/).filter(l => l.trim())
    if (rows.length === 1 || rows.length > 20000) fail('Check the JSON file and try again.')
    try {
      data = rows.map(row => JSON.parse(row))
    } catch {
      fail('Check the JSON file and try again.')
    }
  }
  if (data?.type === 'Rover Rally' && typeof data.code === 'string') return data.code
  const walk = (o, depth = 0) => {
    if (depth > 12) fail(long)
    if (!o || typeof o !== 'object') return
    if (Array.isArray(o)) {
      for (const v of o) walk(v, depth + 1)
      return
    }
    if (o.type === 'FeatureCollection' && Array.isArray(o.features))
      return walk(o.features, depth + 1)
    if (o.type === 'Feature') return walk(o.geometry, depth + 1)
    if (o.type === 'GeometryCollection') return walk(o.geometries, depth + 1)
    if (['LineString', 'MultiLineString', 'Polygon', 'MultiPolygon'].includes(o.type)) {
      const lines =
        o.type === 'LineString'
          ? [o.coordinates]
          : o.type === 'Polygon'
            ? [o.coordinates?.[0]]
            : o.type === 'MultiPolygon'
              ? o.coordinates.map(p => p?.[0])
              : o.coordinates
      if (!Array.isArray(lines)) fail(invalid)
      for (const line of lines) {
        if (!Array.isArray(line)) fail(invalid)
        add(
          'GeoJSON',
          null,
          line.map(v => point(v?.[0], v?.[1], v?.[2])),
          true,
        )
      }
    } else if (['DecalRoad', 'MeshRoad'].includes(o.class)) {
      if (!Array.isArray(o.nodes)) return
      const line = o.nodes.map(v => {
        if (!Array.isArray(v)) fail(invalid)
        return point(v[0], -number(v[1]), v[2], v[3])
      })
      if (o.flipDirection === true) line.reverse()
      add('BeamNG · ' + o.class, o.name, line)
    } else if (Array.isArray(o.layers)) walk(o.layers, depth + 1)
    else if (Array.isArray(o.objects) && (!o.type || o.type === 'objectgroup'))
      walk(o.objects, depth + 1)
    else if (Array.isArray(o.polyline) || Array.isArray(o.polygon)) {
      const angle = (number(o.rotation ?? 0) * Math.PI) / 180
      const cs = Math.cos(angle),
        sn = Math.sin(angle)
      // An object is a separate movable path. Absolute layer and object offsets
      // cancel when the selected path is centred on the local island.
      const pts = (o.polyline ?? o.polygon).map(p => {
        const x = number(p?.x),
          y = number(p?.y)
        return point(cs * x - sn * y, sn * x + cs * y)
      })
      add('Tiled', o.name, pts)
    }
  }
  try {
    walk(data)
  } catch (e) {
    if ([invalid, long].includes(e.message)) throw e
    fail(invalid)
  }
}

// Re-opening a downloaded compact file always uses the original link decoder.
// Never restore an imported time, author proof or ownership token.
export function readRoutes(value) {
  if (
    typeof value !== 'string' ||
    value.length > MAX_ROUTE_BYTES ||
    new TextEncoder().encode(value).length > MAX_ROUTE_BYTES
  )
    fail(long)
  const text = value.trim()
  if (!text || text.includes('\u0000')) fail(wrong)
  const choices = []
  let total = 0
  function add(format, title, list, geo = false) {
    if ((total += list.length) > MAX_POINTS || choices.length >= MAX_ROUTES) fail(long)
    const points = short(geo ? localIfAny(list) : list)
    if (points.length < 3) return
    const name = (typeof title === 'string' && nameOf(title)) || 'Imported lap'
    choices.push({ format, name, points })
  }
  const localIfAny = a => (a.length ? local(a) : [])
  const fragment = /(?:^|#|&)circuit=([\w-]+)$/.exec(text)
  let code
  if (fragment) code = fragment[1]
  else if (/^[\w-]{12,4000}$/.test(text)) code = text
  else if (text[0] === '<') xml(text, add)
  else if (/^[{\[]/.test(text)) code = json(text, add)
  else csv(text, add)
  if (code) {
    const { sketch } = decode(code)
    return [{ format: 'Rover Rally', name: sketch.name, sketch: { ...sketch, by: '' } }]
  }
  if (!choices.length) fail(malformed)
  return choices
}
