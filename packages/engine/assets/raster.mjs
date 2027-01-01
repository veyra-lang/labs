import { setBasis } from '../transforms.mjs'
import { Box3, Mat3, Mat4, Vec3 } from '../render/math.mjs'
import { decodeAsset, createPose } from './index.mjs'
import { clipFrame } from './clips.mjs'
import { instanceKey, placement, ResourceSet } from './placement.mjs'

const clamp = v => Math.min(1, Math.max(0, v))
const toLinear = Float32Array.from({ length: 256 }, (_, i) =>
  i <= 10 ? i / 3294.6 : ((i / 255 + 0.055) / 1.055) ** 2.4,
)
const toByte = Uint8Array.from({ length: 4097 }, (_, i) =>
  Math.round(255 * (i <= 12 ? (12.92 * i) / 4096 : 1.055 * (i / 4096) ** (1 / 2.4) - 0.055)),
)
const byte = v => toByte[Math.round(4096 * clamp(v))]
function picture(width, height, pixels, image) {
  const canvas = image ?? document.createElement('canvas')
  if (canvas.width !== width) canvas.width = width
  if (canvas.height !== height) canvas.height = height
  const c = canvas.getContext('2d')
  const rgba = new Uint8ClampedArray(pixels.buffer, pixels.byteOffset, pixels.length)
  c.putImageData(new ImageData(rgba, width, height), 0, 0)
  return canvas
}

function stamp(image, pixels, transform) {
  const [a, b, c, d, x, y] = transform
  const det = a * d - b * c
  const w = image.width,
    h = image.height
  function inside(localX, localY) {
    if (Math.abs(det) < 1e-14) return false
    const px = localX - x,
      py = localY - y
    const i = Math.floor((d * px - c * py) / det + w * 0.5)
    const j = Math.floor((a * py - b * px) / det + h * 0.5)
    return i >= 0 && i < w && j >= 0 && j < h && pixels[(j * w + i) * 4 + 3] > 0
  }
  function draw(g, selected, unit) {
    g.save()
    g.transform(a, b, c, d, x, y)
    g.drawImage(image, -w * 0.5, -h * 0.5)
    g.restore()
    if (!selected) return
    g.beginPath()
    for (const [u, v] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      const sx = (w * 0.5 + 1) * u,
        sy = (h * 0.5 + 1) * v
      g.lineTo(x + a * sx + c * sy, y + b * sx + d * sy)
    }
    g.closePath()
    g.lineWidth = 1.6 / unit
    g.strokeStyle = '#fffbab'
    g.stroke()
  }
  return { draw, inside, image }
}

function sprite(model, n, depth, image, frame) {
  const matrix = placement(model, n, depth)
  if (frame) matrix.premultiply(setBasis(new Mat4(), frame))
  const m = matrix.elements
  const k = depth ? 0.28 : 0,
    l = depth ? 0.45 : 0
  return stamp(image, model.pixels, [
    m[0] - k * m[2],
    -m[1] + l * m[2],
    -m[4] + k * m[6],
    m[5] - l * m[6],
    m[12] - k * m[14],
    -m[13] + l * m[14],
  ])
}

function wrap(v, rule) {
  if (rule === 33071) return clamp(v)
  const base = Math.floor(v)
  if (rule === 33648 && Math.abs(base) % 2 === 1) return 1 - (v - base)
  return v - base
}

function texel(map, u, v) {
  const { texture, offset, scale, rotation } = map
  const r = Math.cos(rotation),
    s = Math.sin(rotation)
  const { image, sampler } = texture
  const x = wrap(offset[0] + u * scale[0] * r - v * scale[1] * s, sampler.wrapS)
  const y = wrap(offset[1] + u * scale[0] * s + v * scale[1] * r, sampler.wrapT)
  return (
    4 *
    (Math.min(image.width - 1, Math.floor(x * image.width)) +
      Math.min(image.height - 1, Math.floor(y * image.height)) * image.width)
  )
}

// When WebGL is unavailable, project the model once and retain the result
// through ordinary movement and replay. A shared pixel budget also limits
// the number of depth samples on highly overlapping triangles.
function modelImage(model, node, cap, work, pose = null, yaw = 0, scratch = {}, frame) {
  const matrix = placement(model, node, true)
  if (yaw) matrix.premultiply(new Mat4().makeRotationY(yaw))
  if (frame) matrix.premultiply(setBasis(new Mat4(), frame))
  const normals = frame ? new Mat3().getNormalMatrix(matrix) : null
  // Fitting uses the bind pose. Only the image crop follows the limbs.
  const { parts, bounds } = pose ?? model
  const box = new Box3(bounds.min.clone(), bounds.max.clone()).applyMatrix4(matrix)
  const left = box.min.x - 0.28 * box.max.z,
    right = box.max.x - 0.28 * box.min.z
  const top = -box.max.y + 0.45 * box.min.z,
    bottom = -box.min.y + 0.45 * box.max.z
  const extent = Math.max(right - left, bottom - top, 1e-8)
  const projected = (scratch.arrays ??= [])
  const p = new Vec3()
  let area = 0
  for (const [partIndex, part] of parts.entries()) {
    const xyz = part.attrs.POSITION
    const q = (projected[partIndex] ??= new Float32Array(xyz.length))
    for (let i = 0; i < xyz.length; i += 3) {
      p.fromArray(xyz, i).applyMatrix4(matrix)
      q[i] = (p.x - 0.28 * p.z - left) / extent
      q[i + 1] = (-p.y + 0.45 * p.z - top) / extent
      q[i + 2] = p.z + 0.28 * p.x + 0.45 * p.y
    }
    const order = part.order
    for (let i = 0; i < order.length; i += 3) {
      const a = 3 * order[i],
        b = 3 * order[i + 1],
        c = 3 * order[i + 2]
      area +=
        (Math.max(q[a], q[b], q[c]) - Math.min(q[a], q[b], q[c])) *
        (Math.max(q[a + 1], q[b + 1], q[c + 1]) - Math.min(q[a + 1], q[b + 1], q[c + 1]))
    }
  }
  const span = Math.max(2, Math.min(cap, Math.floor(Math.sqrt(work / Math.max(0.001, area)))))
  const w = Math.max(1, Math.ceil((span * (right - left)) / extent))
  const h = Math.max(1, Math.ceil((span * (bottom - top)) / extent))
  if (!scratch.pixels || scratch.pixels.length < w * h * 4) {
    scratch.pixels = new Uint8ClampedArray(w * h * 4)
    scratch.depth = new Float32Array(w * h)
  }
  const pixels = scratch.pixels.subarray(0, w * h * 4).fill(0)
  const zbuffer = scratch.depth.subarray(0, w * h).fill(-Infinity)
  const normal = new Vec3(),
    uVector = new Vec3(),
    vVector = new Vec3()
  for (const [j, part] of parts.entries()) {
    const q = projected[j]
    const { order, attrs, paint, colorSize } = part
    const colors = attrs.COLOR_0
    const tex = paint.map
    const uv = tex ? attrs['TEXCOORD_' + tex.channel] : null
    for (let i = 0; i < order.length; i += 3) {
      const i0 = order[i],
        i1 = order[i + 1],
        i2 = order[i + 2]
      const a = 3 * i0,
        b = 3 * i1,
        c = 3 * i2
      const x0 = q[a] * span,
        y0 = q[a + 1] * span,
        x1 = q[b] * span,
        y1 = q[b + 1] * span,
        x2 = q[c] * span,
        y2 = q[c + 1] * span
      const den = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0)
      if (Math.abs(den) < 1e-8 || (den > 0 && !paint.double)) continue
      const xMin = Math.max(0, Math.floor(Math.min(x0, x1, x2))),
        xMax = Math.min(w, Math.ceil(Math.max(x0, x1, x2)))
      const yMin = Math.max(0, Math.floor(Math.min(y0, y1, y2))),
        yMax = Math.min(h, Math.ceil(Math.max(y0, y1, y2)))
      p.fromArray(attrs.POSITION, a)
      uVector.fromArray(attrs.POSITION, b).sub(p)
      vVector.fromArray(attrs.POSITION, c).sub(p)
      normal.crossVectors(uVector, vVector)
      if (normals) normal.applyMatrix3(normals).normalize()
      else normal.transformDirection(matrix)
      if (den > 0) normal.negate()
      const light = paint.unlit
        ? 1
        : 0.48 + 0.65 * Math.max(0, -0.45 * normal.x + 0.8 * normal.y + 0.39 * normal.z)
      for (let y = yMin; y < yMax; y++)
        for (let x = xMin; x < xMax; x++) {
          const dx = x + 0.5 - x0,
            dy = y + 0.5 - y0
          const s = (dx * (y2 - y0) - dy * (x2 - x0)) / den
          const t = (dy * (x1 - x0) - dx * (y1 - y0)) / den
          const r = 1 - s - t
          if (s < 0 || t < 0 || r < 0) continue
          const z = r * q[a + 2] + s * q[b + 2] + t * q[c + 2]
          const index = y * w + x
          if (z <= zbuffer[index]) continue
          let red = paint.color[0],
            green = paint.color[1],
            blue = paint.color[2],
            alpha = paint.color[3]
          if (colors) {
            const u = i0 * colorSize,
              v = i1 * colorSize,
              w = i2 * colorSize
            red *= r * colors[u] + s * colors[v] + t * colors[w]
            green *= r * colors[u + 1] + s * colors[v + 1] + t * colors[w + 1]
            blue *= r * colors[u + 2] + s * colors[v + 2] + t * colors[w + 2]
            if (colorSize === 4) alpha *= r * colors[u + 3] + s * colors[v + 3] + t * colors[w + 3]
          }
          if (tex) {
            const px = texel(
              tex,
              r * uv[i0 * 2] + s * uv[i1 * 2] + t * uv[i2 * 2],
              r * uv[i0 * 2 + 1] + s * uv[i1 * 2 + 1] + t * uv[i2 * 2 + 1],
            )
            const rgb = tex.texture.image.pixels
            red *= toLinear[rgb[px]]
            green *= toLinear[rgb[px + 1]]
            blue *= toLinear[rgb[px + 2]]
            alpha *= rgb[px + 3] / 255
          }
          if (
            (paint.alpha === 'MASK' && alpha < paint.cutoff) ||
            (paint.alpha === 'BLEND' && alpha <= 0)
          )
            continue
          zbuffer[index] = z
          const p4 = 4 * index
          pixels[p4] = byte(red * light + paint.glow[0])
          pixels[p4 + 1] = byte(green * light + paint.glow[1])
          pixels[p4 + 2] = byte(blue * light + paint.glow[2])
          pixels[p4 + 3] = paint.alpha === 'BLEND' ? Math.round(255 * alpha) : 255
        }
    }
  }
  const image = (scratch.image = picture(w, h, pixels, scratch.image))
  return stamp(image, pixels, [
    extent / span,
    0,
    0,
    extent / span,
    (left + right) * 0.5,
    (top + bottom) * 0.5,
  ])
}

function movingImage(model, node, cap, work, basis) {
  const pose = createPose(model),
    scratch = {}
  let lastYaw, current
  function sampleClip(tick, state) {
    const frame = clipFrame(model.clips, node.clip, tick, state)
    if (!pose.seek(frame.index, frame.seconds) && lastYaw === frame.yaw) return
    lastYaw = frame.yaw
    current = modelImage(model, node, Math.min(cap, 224), work, pose, lastYaw, scratch, basis)
  }
  sampleClip(0, { grounded: true })
  return {
    sampleClip,
    draw: (g, selected, unit) => current.draw(g, selected, unit),
    inside: (x, y) => current.inside(x, y),
    get image() {
      return current.image
    },
  }
}

const rasterKey = (node, basis) => instanceKey(node) + (basis ? '|' + basis.join(',') : '')
function build(file) {
  const model = decodeAsset(file)
  const spriteImage = model.kind === 'png' ? picture(model.width, model.height, model.pixels) : null
  const variants = new Map()
  function get(node, depth, cap, work, basis) {
    if (spriteImage) return sprite(model, node, depth, spriteImage, basis)
    const key = rasterKey(node, basis)
    if (!variants.has(key))
      variants.set(
        key,
        node.clip
          ? movingImage(model, node, cap, work, basis)
          : modelImage(model, node, cap, work, null, 0, {}, basis),
      )
    return variants.get(key)
  }
  function trim(keys, cap = Infinity) {
    for (const [key, value] of variants)
      if (
        !keys.has(key) ||
        value.sampleClip ||
        Math.max(value.image.width, value.image.height) > cap
      ) {
        value.image.width = value.image.height = 0
        variants.delete(key)
      }
  }
  function dispose() {
    trim(new Set())
    if (spriteImage) spriteImage.width = spriteImage.height = 0
  }
  return { get, trim, dispose }
}

export class FlatAssets extends ResourceSet {
  constructor() {
    super(build)
  }
  setup(level, nodes, depth, frames) {
    super.setup(level, nodes)
    const key = n => rasterKey(n, frames?.get(n.id))
    const keys = new Set(nodes.filter(n => n.asset && this.get(n.asset).kind === 'glb').map(key))
    const count = Math.max(1, keys.size)
    const cap = Math.min(512, Math.floor(Math.sqrt(4194304 / count)))
    for (const resource of this.entries.values()) resource.trim(keys, cap)
    const liveCount = Math.max(1, new Set(nodes.filter(n => n.clip).map(key)).size)
    return nodes.map(n =>
      n.asset
        ? this.get(n.asset).get(
            n,
            depth,
            cap,
            n.clip ? 1400000 / liveCount : 16000000 / count,
            frames?.get(n.id),
          )
        : null,
    )
  }
}

export function animationPreview(file, canvas) {
  const model = decodeAsset(file)
  const pose = createPose(model),
    scratch = {}
  const node = { kind: 'decor', width: 2, height: 2, depth: 2 }
  const g = canvas.getContext('2d')
  return {
    draw(index, time, yaw = 0) {
      if (index === null) pose.rest()
      else pose.seek(index, time)
      const image = modelImage(model, node, 320, 1800000, pose, yaw, scratch)
      const { width: w, height: h } = canvas
      g.clearRect(0, 0, w, h)
      g.save()
      g.translate(w * 0.5, h * 0.82)
      const unit = Math.min(w * 0.38, h * 0.34)
      g.scale(unit, unit)
      image.draw(g, false, unit)
      g.restore()
    },
    dispose() {
      if (scratch.image) scratch.image.width = scratch.image.height = 0
      canvas.width = canvas.height = 0
    },
  }
}

export function preview(file, canvas) {
  const model = decodeAsset(file)
  const source =
    model.kind === 'png'
      ? picture(model.width, model.height, model.pixels)
      : modelImage(model, { kind: 'decor', width: 2, height: 2, depth: 2 }, 192, 2000000).image
  const w = canvas.width,
    h = canvas.height
  const scale = Math.min(w / source.width, h / source.height)
  const ctx = canvas.getContext('2d')
  ctx.clearRect(0, 0, w, h)
  ctx.drawImage(
    source,
    (w - source.width * scale) * 0.5,
    (h - source.height * scale) * 0.5,
    source.width * scale,
    source.height * scale,
  )
  source.width = source.height = 0
}
