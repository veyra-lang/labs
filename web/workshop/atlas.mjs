import { useMemo, useRef, useState, useEffect } from 'react'
import { packSprites } from '../../packages/tools/atlas.mjs'
import {
  h,
  row,
  metric,
  select,
  btn,
  slider,
  details,
  ink,
  green,
  red,
  sky,
  warning,
  listOf,
  upload,
  download,
  json,
  useRevision,
} from './ui.mjs'

const sample = listOf(46, i => ({
  width: 15 + ((i * 89) % 54),
  height: 18 + ((i * 47) % 55),
  name: 'glyph-' + i,
}))

export function pngSize(bytes) {
  const block = new DataView(bytes)
  if (
    block.byteLength < 24 ||
    block.getUint32(0) !== 0x89504e47 ||
    block.getUint32(4) !== 0x0d0a1a0a ||
    block.getUint32(8) !== 13 ||
    block.getUint32(12) !== 0x49484452
  )
    throw Error('Choose a valid PNG image.')
  const width = block.getUint32(16),
    height = block.getUint32(20)
  if (!width || !height || width > 224 || height > 224)
    throw Error('Maximum sprite size is 224 × 224 pixels.')
  return { width, height }
}

function paint(canvas, data, images) {
  const ctx = canvas.getContext('2d')
  ctx.clearRect(0, 0, data.width, data.height)
  for (const [i, p] of data.sprites.entries()) {
    const { x, y, width: w, height: h } = p
    if (images[i].src) {
      ctx.drawImage(images[i].src, x, y)
      continue
    }
    // Keep anti-aliased glyph edges inside the exported rectangle, including
    // the subpixel tips of a star at an odd sprite width.
    ctx.save()
    ctx.beginPath()
    ctx.rect(x, y, w, h)
    ctx.clip()
    ctx.translate(x + w / 2, y + h / 2)
    ctx.scale(w / 2, h / 2)
    ctx.fillStyle = [ink, green, sky, red, '#e1a032'][i % 5]
    const rows = 3 + (i % 9)
    ctx.beginPath()
    for (let j = 0; j < rows * 2; j++) {
      const a = (Math.PI * j) / rows,
        r = j % 2 ? 0.42 + (i % 5) * 0.11 : 1
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r)
    }
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = '#fffbec'
    ctx.beginPath()
    ctx.arc(0, 0, 0.17, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
}

export function Atlas() {
  const [images, setImages] = useState(sample)
  const [width, setWidth] = useState(512)
  const [padding, gap] = useState(3)
  const [error, fail] = useState('')
  const [busy, loading] = useState(false)
  const [chosen, pick] = useState(0)
  const canvas = useRef(null)
  const revision = useRevision()
  const data = useMemo(() => packSprites(images, { width, padding }), [images, width, padding])
  const sprite = data.sprites[chosen]
  useEffect(() => paint(canvas.current, data, images), [data, images])
  useEffect(
    () => () => {
      for (const image of images) image.src?.close?.()
    },
    [images],
  )
  async function load(event) {
    const files = [...event.target.files]
    event.target.value = ''
    if (!files.length) return
    const active = revision()
    loading(true)
    fail('')
    const next = []
    try {
      if (files.length > 32) throw Error('Use up to 32 small PNG images.')
      for (const file of files) {
        if (file.size > 1024 * 1024 || (file.type && file.type !== 'image/png'))
          throw Error('Use PNG images no larger than 1 MiB.')
        const header = await file.slice(0, 24).arrayBuffer()
        if (!active()) return
        const { width, height } = pngSize(header)
        const src = await createImageBitmap(file)
        next.push({ src, width, height, name: file.name })
        if (!active()) return
        if (src.width !== width || src.height !== height)
          throw Error('The decoded dimensions do not match the PNG header.')
      }
      if (active()) {
        pick(0)
        setImages(next.slice())
        next.length = 0
      }
    } catch (error) {
      if (active()) fail(error.message)
    } finally {
      for (const image of next) image.src.close?.()
      if (active()) loading(false)
    }
  }
  function reset() {
    revision()
    loading(false)
    pick(0)
    setImages(sample)
    setWidth(512)
    gap(3)
    fail('')
  }
  function inspect(event) {
    const rect = canvas.current.getBoundingClientRect()
    const x = ((event.clientX - rect.left) * data.width) / rect.width
    const y = ((event.clientY - rect.top) * data.height) / rect.height
    const found = data.sprites.findIndex(
      s => x >= s.x && x < s.x + s.width && y >= s.y && y < s.y + s.height,
    )
    if (found >= 0) pick(found)
  }
  function save() {
    // Capture the same coordinates and pixels even if a resize or another
    // upload is triggered before the PNG encoder finishes.
    const snapshot = document.createElement('canvas')
    snapshot.width = data.width
    snapshot.height = data.height
    paint(snapshot, data, images)
    snapshot.toBlob(blob => {
      if (blob) download(blob, 'atlas.png')
      else fail('The browser could not encode this image. Try a smaller set.')
    }, 'image/png')
  }
  return h(
    'div',
    null,
    row(
      select('Sheet width', ['256', '512', '1,024'], Math.log2(width) - 8, i =>
        setWidth(2 ** (8 + i)),
      ),
      slider('Padding', 0, 12, 1, padding, gap),
      metric('Pixels', width + ' × ' + data.height),
      metric('Coverage', (data.occupancy * 100).toFixed(1) + '%'),
    ),
    h(
      'div',
      { className: 'sprite' },
      h(
        'div',
        { className: 'sprite-view', style: { width } },
        h('canvas', {
          ref: canvas,
          width,
          height: data.height,
          onClick: inspect,
          role: 'img',
          'aria-label': images.length + ' sprites in a ' + width + ' by ' + data.height + ' image',
        }),
        h('i', {
          'aria-hidden': true,
          style: {
            left: (sprite.x / width) * 100 + '%',
            top: (sprite.y / data.height) * 100 + '%',
            width: (sprite.width / width) * 100 + '%',
            height: (sprite.height / data.height) * 100 + '%',
          },
        }),
      ),
    ),
    row(
      select(
        'Selected sprite',
        images.map((image, i) => i + 1 + '. ' + image.name),
        chosen,
        pick,
      ),
      metric('Top left', sprite.x + ', ' + sprite.y),
      metric('Sprite size', sprite.width + ' × ' + sprite.height),
    ),
    row(
      upload(
        'Choose PNG sprites',
        busy
          ? 'Reading images…'
          : images.length +
              (images === sample
                ? ' sample shapes'
                : images.length === 1
                  ? ' local image'
                  : ' local images'),
        { multiple: true, accept: 'image/png', onChange: load },
      ),
      btn('Save PNG', save, { disabled: busy, className: 'btn' }),
      btn(
        'Save JSON',
        () =>
          json('atlas.json', {
            width,
            height: data.height,
            padding,
            sprites: data.sprites.map((s, i) => ({ name: images[i].name, ...s })),
          }),
        { disabled: busy },
      ),
      btn('Reset', reset),
    ),
    warning(error),
    busy
      ? h('p', { role: 'status' }, 'Decoding images locally…')
      : details(
          'Click a shape to inspect its rectangle. The outline stays out of the exported PNG. Use up to 32 local PNG images, each at most 224 × 224 pixels and 1 MiB. Coordinates start at the top left.',
        ),
  )
}
