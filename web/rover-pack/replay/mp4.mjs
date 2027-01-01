// Minimal ISO BMFF writer for WebCodecs' AVC access units and optional
// mono AAC-LC. No transcoding, external upload or second 3D rendering pass.
// Put the index before the media so a saved file is immediately seekable.
const text = s => new TextEncoder().encode(s)
const zeros = n => new Uint8Array(n)
const bytes = (...a) => Uint8Array.of(...a)
const u16 = n => bytes(n >>> 8, n)
const u32 = n => bytes(n >>> 24, n >>> 16, n >>> 8, n)
function join(...items) {
  const result = zeros(items.reduce((n, a) => n + a.length, 0))
  let i = 0
  for (const a of items) {
    result.set(a, i)
    i += a.length
  }
  return result
}
const box = (kind, ...items) =>
  join(u32(8 + items.reduce((n, a) => n + a.length, 0)), text(kind), ...items)
const full = (type, flags, ...body) => box(type, u32(flags), ...body)
const matrix = join(u32(65536), zeros(12), u32(65536), zeros(12), u32(0x40000000))
function table(items, value) {
  const bytes = zeros(items.length * 4)
  const view = new DataView(bytes.buffer)
  for (let k = 0; k < items.length; k++) view.setUint32(4 * k, value(items[k], k))
  return bytes
}
function descriptor(tag, ...fields) {
  const data = join(...fields)
  let size = data.length
  const count = [size & 127]
  while ((size >>>= 7) > 0) count.unshift(128 | (size & 127))
  return join(bytes(tag, ...count), data)
}
function aac(info) {
  // Chromium returns only AudioSpecificConfig. WebKit can provide the
  // complete ES_Descriptor already. Never nest a second one inside tag 05.
  const es =
    info.length > 8 && info[0] === 3
      ? info
      : descriptor(
          3,
          u16(2),
          bytes(0),
          descriptor(4, bytes(0x40, 0x15), zeros(3), u32(160000), u32(128000), descriptor(5, info)),
          descriptor(6, bytes(2)),
        )
  return box(
    'mp4a',
    zeros(6),
    u16(1),
    zeros(8),
    u16(2),
    u16(16),
    zeros(4),
    u32(48000 * 65536),
    full('esds', 0, es),
  )
}
function avc(info, width, height) {
  return box(
    'avc1',
    zeros(6),
    u16(1),
    zeros(16),
    u16(width),
    u16(height),
    u32(72 * 65536),
    u32(72 * 65536),
    zeros(4),
    u16(1),
    zeros(32),
    u16(24),
    u16(65535),
    box('avcC', info),
    box('pasp', u32(1), u32(1)),
  )
}
function track(samples, description, duration, settings) {
  const sound = !settings
  const { width = 0, height = 0, fps = 0 } = settings ?? {}
  const rate = sound ? 48000 : fps * 1000
  const stride = sound ? 1024 : 1000
  const count = samples.length
  const id = sound ? 2 : 1
  const keyframes = []
  if (!sound) for (let i = 0; i < count; i++) if (samples[i].key) keyframes.push(i + 1)
  const head = full(
    'tkhd',
    7,
    zeros(8),
    u32(id),
    zeros(4),
    u32(duration),
    zeros(12),
    u16(sound ? 256 : 0),
    zeros(2),
    matrix,
    u32(width * 65536),
    u32(height * 65536),
  )
  const priming = sound ? Math.max(0, Math.round((-samples[0].time * rate) / 1e6)) : 0
  const edit = sound
    ? box('edts', full('elst', 0, u32(1), u32(duration), u32(priming), u32(65536)))
    : zeros(0)
  const media = full('mdhd', 0, zeros(8), u32(rate), u32(count * stride), u16(0x55c4), zeros(2))
  const handler = full(
    'hdlr',
    0,
    zeros(4),
    text(sound ? 'soun' : 'vide'),
    zeros(12),
    text(sound ? 'Rover engine' : 'Rover Rally'),
    bytes(0),
  )
  const kind = sound ? full('smhd', 0, zeros(4)) : full('vmhd', 1, zeros(8))
  const data = box('dinf', full('dref', 0, u32(1), full('url ', 1)))
  const index = box(
    'stbl',
    full('stsd', 0, u32(1), sound ? aac(description) : avc(description, width, height)),
    full('stts', 0, u32(1), u32(count), u32(stride)),
    sound
      ? zeros(0)
      : full(
          'stss',
          0,
          u32(keyframes.length),
          table(keyframes, n => n),
        ),
    full('stsc', 0, u32(1), u32(1), u32(1), u32(1)),
    full(
      'stsz',
      0,
      u32(0),
      u32(count),
      table(samples, s => s.data.length),
    ),
    full(
      'stco',
      0,
      u32(count),
      table(samples, s => s.offset),
    ),
  )
  return box('trak', head, edit, box('mdia', media, handler, box('minf', kind, data, index)))
}

export function mp4(settings, video, audio) {
  const v = video.samples
  const a = audio?.samples ?? []
  if (
    !video.info?.length ||
    !v.length ||
    !v[0].key ||
    (audio && (!a.length || !audio.info?.length))
  )
    throw Error('This encoder did not finish the video.')
  const duration = Math.round((v.length * 1000) / settings.fps)
  const file = box('ftyp', text('isom'), u32(512), text('isomiso2avc1mp41'))
  const head = full(
    'mvhd',
    0,
    zeros(8),
    u32(1000),
    u32(duration),
    u32(65536),
    u16(256),
    zeros(10),
    matrix,
    zeros(24),
    u32(audio ? 3 : 2),
  )
  const header = () =>
    box(
      'moov',
      head,
      track(v, video.info, duration, settings),
      audio ? track(a, audio.info, duration) : zeros(0),
    )
  const start = file.length + header().length + 8
  const samples = v.concat(a).sort((p, q) => p.time - q.time)
  let offset = start
  for (const s of samples) {
    s.offset = offset
    offset += s.data.length
  }
  return new Blob(
    [file, header(), u32(offset - start + 8), text('mdat'), ...samples.map(s => s.data)],
    { type: 'video/mp4' },
  )
}
