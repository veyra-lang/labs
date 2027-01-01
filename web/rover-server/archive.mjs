// New records retain only verified controls. Files are independently
// decodable; the browser never receives these bytes. Legacy rows begin
// with 0 or 1. A compressed record starts with the versioned RRZ marker.
import { deflateSync, inflateSync, gzip, gunzipSync } from 'node:zlib'
import { promisify } from 'node:util'
import { CODEC, MAX_LINE, plane } from '../rover-pack/ghost-line.mjs'

const ZIP = promisify(gzip)
const magic = Buffer.from([82, 82, 90, 1])
export const packed = bytes =>
  bytes?.length >= magic.length && magic.every((v, k) => bytes[k] === v)
export function packBytes(data) {
  const plain = typeof data === 'string' ? Buffer.from(data) : data
  if (plain.length < 128) return data
  const zip = deflateSync(plain, { level: 2 })
  return zip.length + magic.length + 16 < plain.length ? Buffer.concat([magic, zip]) : data
}
export function readBytes(value, limit) {
  if (!packed(value)) return value
  return inflateSync(value.subarray(magic.length), { maxOutputLength: limit })
}
export function readState(raw, limit) {
  if (typeof raw === 'string') return JSON.parse(raw)
  return JSON.parse(readBytes(raw, limit).toString('utf8'))
}
export async function packLine(value) {
  const plain = Buffer.from(value)
  if (plain.length < 256 || plain.length > MAX_LINE) return { data: plain }
  const zip = await ZIP(plane(plain), { level: 3 })
  return zip.length + 24 < plain.length ? { data: zip, encoding: CODEC } : { data: plain }
}
export function publicLine(row, supports) {
  const { data, encoding, meta } = row
  const compatible = encoding === CODEC && supports !== CODEC
  const bytes = compatible ? plane(gunzipSync(data, { maxOutputLength: MAX_LINE }), true) : data
  const path = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64url')
  return { ...meta, path, ...(encoding && !compatible ? { encoding } : {}) }
}

// All retained binary and text payloads share one budget. Limit entries
// as well to bound Map and object overhead for very short laps.
export function previews(clock, limit = 2 * 1024 * 1024, capacity = 96, ttl = 120000) {
  const rows = new Map()
  let bytes = 0
  function drop(id) {
    const v = rows.get(id)
    if (v) bytes -= v.size
    rows.delete(id)
  }
  function sweep() {
    const now = clock()
    for (const [id, row] of rows) {
      if (row.expires > now) break
      drop(id)
    }
  }
  function keep(id, row) {
    drop(id)
    if (row.size > limit || capacity === 0) return
    while (bytes + row.size > limit || rows.size >= capacity) drop(rows.keys().next().value)
    rows.set(id, row)
    bytes += row.size
  }
  return {
    get bytes() {
      return bytes
    },
    get length() {
      return rows.size
    },
    sweep,
    delete: drop,
    forget(tag) {
      for (const [id, v] of rows) if (v.meta.tag === tag) drop(id)
    },
    get(id) {
      sweep()
      const row = rows.get(id)
      if (row) {
        row.expires = clock() + ttl
        keep(id, row)
      }
      return row
    },
    set(id, { meta, data, encoding }) {
      sweep()
      const size = data.byteLength + 2 * JSON.stringify(meta).length + 256
      keep(id, { meta, data, encoding, size, expires: clock() + ttl })
    },
  }
}
/** Lazily convert old storage. One write at most per idle turn. The source
 * is checked again by the UPDATE. Failure always leaves its original bytes.
 * A restart simply skips anything marked as compressed. */
export function compactor(db) {
  const tables = [
    ['runs', 'inputs', 'id', 128 * 1024],
    ['careers', 'state', 'player', 384 * 1024],
    ['career_history', 'state', 'player,rev', 384 * 1024],
  ]
  const scans = tables.map(([table, column, key, limit]) => {
    const ids = key.split(',')
    const marks = ids.map(() => '?').join(',')
    const cursor = ids.map(() => -1)
    const read = db.prepare(
      `SELECT ${key}, ${column} AS value FROM ${table} WHERE (${key}) > (${marks}) ORDER BY ${key} LIMIT 1`,
    )
    const write = db.prepare(
      `UPDATE ${table} SET ${column}=? WHERE (${key})=(${marks}) AND ${column}=?`,
    )
    return { read, write, ids, cursor, limit }
  })
  let scanned = 0,
    converted = 0,
    saved = 0
  function step() {
    const job = scans[0]
    if (!job) return false
    const { read, write, ids, cursor, limit } = job
    const row = read.get(...cursor)
    if (!row) {
      scans.shift()
      return !!scans.length
    }
    for (let K = 0; K < ids.length; K++) cursor[K] = row[ids[K]]
    scanned++
    const original = row.value
    if (packed(original) || !original || original.length < 128) return true
    const input = Buffer.from(original)
    if (input.length > limit) return true
    const zip = packBytes(input)
    if (zip === input || !readBytes(zip, limit).equals(input)) return true
    if (write.run(zip, ...cursor, original).changes === 1) {
      saved += input.length - zip.length
      converted++
    }
    return true
  }
  return { step, metrics: () => ({ scanned, converted, saved }) }
}
