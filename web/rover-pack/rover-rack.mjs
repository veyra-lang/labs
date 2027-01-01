// The rack shares the garage renderer. No camera, scene object or texture
// of the full-size rover is moved while the other liveries are photographed.
import { livery } from './kinds.mjs'
import { plain } from './upgrades.mjs'
import { nearest } from './shop.mjs'

// Reserve the space between the thumbnails and the comparison panel. The
// camera in pit.mjs already widens its lens on narrow windows.
export function rackFrame(tall, wide, height) {
  if (tall) {
    // A portrait tablet is proportionally wider than a phone. Allow the
    // top of the beacon and the largest tire package to clear the controls.
    const zoom = Math.max(0.53, 0.655 - Math.max(0, wide - 0.56) * 0.58)
    return {
      x: 0.5,
      y: wide > 0.65 ? 0.257 : 0.267,
      zoom: height < 690 ? Math.min(0.61, zoom) : zoom,
    }
  }
  const width = wide * height
  const strip = height <= 520
  const left = 0.04 + (strip ? 0 : Math.max(170, Math.min(360, width * 0.21)) / width)
  const right = 0.96 - (strip ? 238 : Math.min(width * 0.27, height * 0.5)) / width
  const fit = ((right - left - 0.035) * Math.max(1.53, wide)) / 0.91
  return {
    x: (left + right) / 2,
    y: strip ? 0.46 : 0.535,
    zoom: Math.min(strip ? 0.67 : 0.79, Math.max(0.46, fit)),
  }
}

const stock = plain()
const SIZE = 192
export function rackKey(kit, artRevision = 0) {
  const build = kit.build ?? stock
  if (
    !kit.flag &&
    !artRevision &&
    kit.skin === livery(kit.kind) &&
    !Object.keys(stock).some(field => build[field] !== stock[field]) &&
    !build.module
  )
    return ''
  return JSON.stringify([kit.kind, kit.skin, build, kit.flag ?? null, artRevision])
}

function cut(pixels) {
  let left = SIZE,
    right = 0,
    bottom = SIZE,
    top = 0
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      if (pixels[4 * (y * SIZE + x) + 3] < 115) continue
      left = Math.min(left, x)
      right = Math.max(right, x)
      bottom = Math.min(bottom, y)
      top = Math.max(top, y)
    }
  if (right - left < 20 || top - bottom < 32) return null
  left = Math.max(0, left - 3)
  right = Math.min(SIZE - 1, right + 3)
  bottom = Math.max(0, bottom - 3)
  top = Math.min(SIZE - 1, top + 3)
  const width = right - left + 1,
    height = top - bottom + 1
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  try {
    const ctx = canvas.getContext('2d')
    const out = ctx.createImageData(width, height)
    // The bottom row of a render target comes first.
    for (let y = 0; y < height; y++) {
      const at = 4 * ((top - y) * SIZE + left)
      out.data.set(pixels.subarray(at, at + 4 * width), 4 * width * y)
    }
    ctx.putImageData(out, 0, 0)
    return canvas.toDataURL('image/webp', 0.9)
  } finally {
    canvas.width = canvas.height = 0
  }
}

async function photograph(host, kit, decal) {
  const stage = host.stage()
  const source = stage?.model?.root?.parent
  const renderer = stage?.renderer
  if (
    !source?.isScene ||
    !renderer ||
    renderer.getRenderTarget() ||
    renderer.getContext().isContextLost()
  )
    return null
  const { T } = host
  const scene = new T.Scene()
  scene.environment = source.environment
  scene.environmentIntensity = source.environmentIntensity
  for (const light of source.children)
    if (light.isLight) {
      const copy = light.clone(false)
      copy.castShadow = false
      scene.add(copy)
      if (copy.target) scene.add(copy.target)
    }
  const camera = new T.Camera(32, 1, 0.1, 10)
  camera.position.set(-1.91, 0.91, -2.32)
  camera.lookAt(0, 0.61, 0)
  camera.updateMatrixWorld()
  const pixels = new Uint8Array(SIZE * SIZE * 4)
  const target = new T.Target(SIZE, SIZE)
  target.texture.colorSpace = renderer.outputColorSpace
  const color = renderer.getClearColor(new T.Color())
  const alpha = renderer.getClearAlpha()
  const before = renderer.getRenderTarget()
  let model, read
  try {
    try {
      // A low-detail rival uses a small texture and never replaces the
      // live designer's paint sheet or the damage model of the active rover.
      model = host.rackModel({ loadout: kit, hero: false, quality: 0, decal })
      model.update({ mastExtension: 0.61 }, 0, 0)
      scene.add(model.root)
      renderer.setRenderTarget(target)
      renderer.setClearColor(0, 0)
      renderer.clear()
      renderer.render(scene, camera)
      read = renderer.readRenderTargetPixelsAsync(target, 0, 0, SIZE, SIZE, pixels)
    } finally {
      // Restore shared state before yielding to another frame.
      renderer.setRenderTarget(before)
      renderer.setClearColor(color, alpha)
      model?.dispose()
      scene.clear()
    }
    await read
    return cut(pixels)
  } finally {
    target.dispose()
  }
}

/** The showroom always shows a new car. An owned preview always uses the
 * saved instance, including a pending wrap. Nothing leaks from another kit. */
export function appearance(host, garage, record, showroom = false) {
  const { id, kind } = record
  const g = showroom ? null : garage.of(id)
  const mine = !!g && id === garage.current
  const p = host.profile()
  const build = g?.build ?? plain()
  const kit = mine
    ? { ...p.kit }
    : { ...host.kit(), ...(g ? nearest(build) : {}), skin: g?.skin ?? livery(kind) }
  if (g?.flag) kit.flag = g.flag
  if (g?.damage) kit.damage = g.damage
  return {
    kit: { ...kit, kind, build },
    art: g?.art ?? null,
    decal: mine && p.selected ? host.art() : null,
    wear: mine ? p.wear : (g?.wear ?? null),
  }
}

/** A single photo service for the showroom, garage parking and home.
 * Calls without an image element use only an existing preview. */
export function roverRack(host, pack) {
  const garage = pack.garage
  const photos = new Map()
  const revisions = new WeakMap()
  const assigned = new WeakMap()
  const jobs = new Map()
  let serial = 0,
    busy = false,
    timer = 0,
    idle = 0,
    observer = null
  const supported = () => ['home', 'garage', 'rover'].includes(host.screen())
  const reset = () => {
    clearTimeout(timer)
    if (idle) globalThis.cancelIdleCallback?.(idle)
    timer = idle = 0
    jobs.clear()
  }
  function detach() {
    observer?.disconnect()
    observer = null
    for (const [img] of jobs) if (!img.isConnected || img.closest('.rover-rack')) jobs.delete(img)
    if (!jobs.size) reset()
  }
  function schedule() {
    if (timer || busy || idle || !jobs.size || document.hidden) return
    timer = setTimeout(
      () => {
        timer = 0
        if (document.hidden) return
        if (!supported()) return reset()
        if (pack.pit.gliding) return schedule()
        if (globalThis.requestIdleCallback) idle = requestIdleCallback(run, { timeout: 700 })
        else void run()
      },
      pack.touch?.handheld ? 150 : 75,
    )
  }
  const valid = job => job.img.isConnected && assigned.get(job.img) === job && supported()
  async function run() {
    idle = 0
    if (document.hidden) return
    if (!supported()) return reset()
    const job = jobs.values().next().value
    if (!job) return
    jobs.delete(job.img)
    if (!valid(job)) return schedule()
    busy = true
    try {
      if (host.stage()?.current !== 'pit') return
      const { kit, art, img, id, key } = job
      let { decal } = job
      if (!decal && art) decal = await pack.paint3d?.load?.(art)
      if (!valid(job)) return
      if (decal && !revisions.has(decal)) revisions.set(decal, ++serial)
      const revision = decal ? revisions.get(decal) : 0
      const old = photos.get(id)
      const url =
        old?.key === key && old.revision === revision ? old.url : await photograph(host, kit, decal)
      if (!url || !valid(job)) return
      photos.delete(id)
      if (photos.size >= garage.capacity) photos.delete(photos.keys().next().value)
      photos.set(id, { key, revision, url })
      if (img.src !== url) img.src = url
    } catch {
      /* Keep the packaged image if the renderer was suspended. */
    } finally {
      // Parking has no placeholder slot. If rendering failed there, reveal
      // the factory photo once, without ever flashing it before custom paint.
      if (job.fallback && valid(job) && !job.img.hasAttribute('src')) job.img.src = job.fallback
      busy = false
      schedule()
    }
  }
  const basic = kind => host.asset('pack/rover-' + kind + '.webp')
  function photo(id, img, record, waitForBuild = false) {
    record ??= garage.list.find(p => p.id === id)
    if (!record) return basic(garage.kind)
    const { kit, art, decal } = appearance(host, garage, record)
    const key = rackKey(kit, art || 0)
    const cached = photos.get(id)
    const hit = key && cached?.key === key
    if (img) {
      const previous = assigned.get(img)
      if (previous?.id === id && previous.key === key && jobs.has(img))
        return waitForBuild && previous.fallback ? null : hit ? cached.url : basic(record.kind)
      jobs.delete(img)
      const job = { img, id, key, kit, art, decal }
      assigned.set(img, job)
      if (key && (!hit || art) && host.rackModel) {
        if (waitForBuild && !hit) job.fallback = basic(record.kind)
        jobs.set(img, job)
        schedule()
        if (job.fallback) return null
      }
    }
    return hit ? cached.url : basic(record.kind)
  }
  pack.rackPhoto = photo
  function watch(root) {
    detach()
    const update = img => {
      const url = photo(img.dataset.roverPhoto, img)
      if (img.getAttribute('src') !== url) img.src = url
    }
    const all = root.querySelectorAll('[data-rover-photo]')
    if (!globalThis.IntersectionObserver) {
      all.forEach(update)
      return
    }
    const local = (observer = new IntersectionObserver(
      entries => {
        if (local !== observer) return
        for (const { target, isIntersecting } of entries) {
          if (isIntersecting) update(target)
          else jobs.delete(target)
        }
      },
      { root, rootMargin: '52px' },
    ))
    for (const img of all) observer.observe(img)
  }
  document.addEventListener('visibilitychange', schedule)
  return { watch, photo, basic, detach }
}
