// Resolve locally once on connection. Input is the same address used by
// the server's per-network budget, after the configured trusted proxy count.
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { isIP } from 'node:net'
import { countryCode } from '../../rover-pack/regions.mjs'

function bytes(ip) {
  if (typeof ip !== 'string' || ip.length > 46 || ip.includes('%')) return null
  const family = isIP(ip)
  if (family === 4) return Buffer.from(ip.split('.').map(Number))
  if (family !== 6) return null
  if (ip.includes('.')) {
    const at = ip.lastIndexOf(':') + 1
    const [a, b, c, d] = ip.slice(at).split('.').map(Number)
    ip = ip.slice(0, at) + (a * 256 + b).toString(16) + ':' + (c * 256 + d).toString(16)
  }
  const [prefix, tail = ''] = ip.split('::')
  const front = prefix ? prefix.split(':') : []
  const back = tail ? tail.split(':') : []
  const buf = Buffer.alloc(16)
  front.forEach((v, i) => buf.writeUInt16BE(parseInt(v, 16), i * 2))
  back.forEach((v, i) => buf.writeUInt16BE(parseInt(v, 16), (8 - back.length + i) * 2))
  if (buf.readUInt32BE(0) === 0 && buf.readUInt32BE(4) === 0 && buf.readUInt32BE(8) === 65535)
    return buf.subarray(12)
  return buf
}

export function countriesByIP(file = new URL('./country.bin.gz', import.meta.url)) {
  const data = gunzipSync(readFileSync(file), { maxOutputLength: 16 * 1024 * 1024 })
  const v4 = data.readUInt32BE(4),
    v6 = data.readUInt32BE(8)
  if (data.toString('ascii', 0, 4) !== 'RRC1' || data.length !== 12 + 6 * v4 + 18 * v6)
    throw Error('Invalid country map')
  return ip => {
    const key = bytes(ip)
    if (!key) return ''
    const n = key.length,
      stride = n + 2,
      base = n === 4 ? 12 : 12 + v4 * 6
    let low = 0,
      high = n === 4 ? v4 : v6
    while (low < high) {
      const mid = (low + high) >>> 1
      const at = base + stride * mid
      if (key.compare(data, at, at + n) < 0) high = mid
      else low = mid + 1
    }
    if (!low) return ''
    const end = base + low * stride
    return countryCode(data.toString('ascii', end - 2, end))
  }
}

export function localRegion() {
  try {
    const lookup = countriesByIP()
    return (_req, address) => lookup(address)
  } catch {
    console.warn('No country map. Drivers can select flags manually.')
    return () => ''
  }
}
