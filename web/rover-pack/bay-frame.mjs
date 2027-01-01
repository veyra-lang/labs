// Fit the subject to the actual space between garage controls. Coordinates
// here are CSS pixels, independent of the resolution of the 3D canvas.
const clamp = (v, min, max) => Math.max(min, Math.min(max, v))
const halfMast = 0.531 * 0.61 // workshop extension, shared by all chassis
const box = () => ({ left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity })

/** Perspective extents at unit focal length. Work in the rover's local
 * frame so neither a springing flag nor a turning wheel can pump the zoom. */
export function silhouette(kit, pose, see) {
  const m = kit.at()
  const { wheel, hull, lid, pennant, up = 0 } = m
  const body = box(),
    flag = box()
  const angle = (see * Math.PI) / 180,
    sin = Math.sin(angle),
    cos = Math.cos(angle)
  const distance = Math.hypot(pose.far, pose.high - pose.aim)
  const level = pose.far / distance,
    tilt = (pose.high - pose.aim) / distance
  const point = (out, x, y, z) => {
    const front = sin * x - cos * z
    const above = y - pose.aim
    const depth = distance - front * level - above * tilt
    const u = (-cos * x - sin * z) / depth,
      v = (front * tilt - above * level) / depth
    out.left = Math.min(out.left, u)
    out.right = Math.max(out.right, u)
    out.top = Math.min(out.top, v)
    out.bottom = Math.max(out.bottom, v)
  }
  function bounds(lo, hi) {
    for (const x of [lo[0], hi[0]])
      for (const z of [lo[2], hi[2]]) {
        point(body, x, lo[1] + up, z)
        point(body, x, hi[1] + up, z)
      }
  }
  bounds([-hull.w, hull.y0 - 0.018, hull.z0], [hull.w, lid.y + 0.01, hull.z1])
  for (const sign of [-1, 1]) {
    const x = sign * (wheel.x + wheel.w + 0.008)
    for (const z of m.axles) {
      point(body, x, 0, z)
      point(body, x, wheel.r, z - wheel.r)
      point(body, x, wheel.r, z + wheel.r)
    }
    // The high sensor head on Goose and the protective hoop on Barrow
    // rise above the standard round cover.
    const rise = m.id === 'barrow' || m.id === 'goose' ? 0.19 : 0.125
    if (m.mast.r) point(body, sign * m.mast.r, m.mast.y + rise + up, m.mast.z)
  }
  for (const part of kit.parts) if (!part.lost) bounds(part.min, part.max)
  // A lamp or a radiator can overhang the sheet even on a stock chassis.
  for (const sign of [-1, 1]) {
    point(body, sign * (hull.w + 0.012), hull.y0 + up, hull.z0 - 0.025)
    point(body, sign * (hull.w + 0.012), hull.y0 + up, hull.z1 + 0.032)
  }
  const [x, y, z] = pennant
  // The glow box excludes tails, bows and the duck's beak. Measure the real
  // shared geometry once, then rotate the corners like flag/hang.mjs.
  const hanging = kit.root.userData.flag
  const geometry = hanging?.head?.geometry
  if (geometry && !geometry.boundingBox) geometry.computeBoundingBox()
  const { min, max } = geometry?.boundingBox ?? {
    min: { x: -0.1, y: 0, z: 0 },
    max: { x: 0.01, y: 0.19, z: 0 },
  }
  const shape = hanging?.choice?.shape
  const turn = shape === 'ball' || shape === 'duck' ? 0 : 0.56
  const c = Math.cos(turn),
    s = Math.sin(turn)
  for (const side of [min.x, max.x])
    for (const depth of [min.z, max.z]) {
      const u = x + side * c + depth * s,
        v = z - side * s + depth * c
      point(flag, u, y + up + halfMast + min.y, v)
      point(flag, u, y + up + halfMast + max.y + 0.012, v)
    }
  return { body, flag }
}

/** Leave space below the wheels and above the beacon. The upper left tabs
 * can share the height of the pennant when it is on the other side. */
export function frameOf({ body, flag }, space, focus) {
  const { w, h, left, top, right, bottom, banner } = space
  const upper = banner?.bottom ?? top
  const cx = (left + right) * 0.5
  const offset = (x, y, k) => ({
    x: x / w,
    y: y / h,
    lens: (Math.atan(h / (2 * k)) * 360) / Math.PI,
  })
  if (focus) {
    // Style → Flag is a detail view. Keep even large shapes in the clear
    // centre between the shape selector and the palette.
    const k = Math.min(
      ((right - left) * 0.7) / Math.max(0.04, flag.right - flag.left),
      ((bottom - upper) * 0.57) / Math.max(0.06, flag.bottom - flag.top),
      h * 2.2,
    )
    return offset(
      cx - k * (flag.left + flag.right) * 0.5,
      upper + (bottom - upper) * 0.45 - k * (flag.top + flag.bottom) * 0.5,
      k,
    )
  }
  const x0 = Math.min(body.left, flag.left),
    x1 = Math.max(body.right, flag.right)
  const y0 = Math.min(body.top, flag.top),
    y1 = body.bottom
  const width = x1 - x0,
    height = y1 - y0
  let k = Math.min((right - left) / width, (bottom - top) / height)
  // Put the tyres on the floor even when a narrow column limits the scale.
  let dx = 0
  if (banner && banner.right > left) {
    if (cx - width * k * 0.5 < banner.right) k = Math.min(k, (bottom - upper) / (y1 - body.top))
    const flagStart = cx + (flag.left - (x0 + x1) * 0.5) * k
    if (flagStart < banner.right && bottom - (y1 - flag.top) * k < upper) {
      const room = (right - left - width * k) * 0.5
      const move = banner.right - flagStart
      if (move < Math.min(room, (right - left) * 0.16)) dx = move
      else k = Math.min(k, (bottom - upper) / height)
    }
  }
  const spare =
    bottom - Math.max(top, banner && cx - width * k * 0.5 < banner.right ? upper : top) - height * k
  const base = bottom - clamp(spare * 0.3, 0, 0.095 * h)
  return offset(cx + dx - k * (x0 + x1) * 0.5, base - k * y1, k)
}

function opening(ui, tall, w, h) {
  const read = selector => {
    const node = ui.querySelector(selector)
    if (!node) return null
    const r = node.getBoundingClientRect()
    return r.height > 0 && r.width > 0 ? r : null
  }
  const gap = clamp(Math.min(w, h) * 0.017, 6, 19)
  const header = read('.top')
  const label = read(tall ? '.bench-kind' : '.bench-tabs')
  const banner = label && { right: label.right + gap, bottom: label.bottom + gap }
  const top = tall ? (header?.bottom ?? 0) + gap : Math.max(gap, header?.top ?? 0)
  const bottom = (read(tall ? '.bench' : '.bench-steps')?.top ?? h * 0.89) - gap
  const left = tall ? gap : (read('.bench-lines')?.right ?? w * 0.12) + gap * 1.15
  const right = tall ? w - gap : (read('.bench-info')?.left ?? w * 0.92) - gap * 1.15
  if (right - left < 60 || bottom - (banner?.bottom ?? top) < 60) return null
  return { w, h, left, top, right, bottom, banner }
}

/** Read layout once per choice or rotation, never per animation frame. */
export function benchCamera(ui) {
  let key, build, previous
  return ({ wide, tall, look, pose, name }, kit, choice) => {
    if (!kit || !look) return {}
    const w = innerWidth,
      h = innerHeight
    const next = [
      name,
      choice,
      w,
      h,
      wide,
      tall,
      look.see,
      kit.root.userData.flag?.choice?.shape,
    ].join('/')
    if (key === next && build === kit.build) return previous
    const space = opening(ui, tall, w, h)
    if (!space) return { x: tall ? 0.5 : 0.44, y: tall ? 0.26 : 0.47, zoom: tall ? 0.6 : 0.64 }
    key = next
    build = kit.build
    previous = frameOf(silhouette(kit, pose, look.see), space, name === 'flag')
    return previous
  }
}

/** The main garage and the start grid share a still shot. Avoid the actual
 * menu rectangle, including the two-column layout on a landscape phone.
 * Don't move a transient portrait just because it uses stage.pit(). */
export function displayCamera(host) {
  const shots = new WeakMap()
  return (page, tall, pose) => {
    if (host.screen?.() !== page) return
    const kit = host.stage()?.model?.kit
    const home = page === 'home'
    const ui = host.ui
    if (!kit || !ui) return
    const nav = ui.querySelector(home ? '.grid-start, .nav-stack' : '.menu .nav-stack')
    if (!nav) return
    const w = innerWidth,
      h = innerHeight
    const next = [page, w, h, tall, pose.angle].join('/')
    const previous = shots.get(nav)
    if (previous?.key === next && previous.build === kit.build) return previous.shot
    const row = nav.getBoundingClientRect()
    const label = ui.querySelector(home ? '.wordmark' : '.menu .whose')?.getBoundingClientRect()
    const gap = clamp(Math.min(w, h) * 0.022, 6, 18)
    const left = tall ? w * 0.09 : Math.max(w * 0.4, row.right + gap)
    const right = tall ? w * 0.91 : w * (left > w * 0.56 ? 0.91 : 0.896)
    const top = tall ? (label?.bottom ?? h * 0.19) + gap : h * 0.064
    const bottom = tall ? row.top - gap : h * 0.887
    if (right - left < 80 || bottom - top < 80) return
    const { body, flag } = silhouette(kit, pose, (-pose.angle * 180) / Math.PI)
    const x0 = Math.min(body.left, flag.left),
      x1 = Math.max(body.right, flag.right)
    const y0 = Math.min(body.top, flag.top),
      y1 = body.bottom
    const normal = h / (2 * Math.tan((pose.lens * Math.PI) / 360))
    const scale = Math.min(
      normal * (tall ? 1.15 : 1),
      (right - left) / (x1 - x0),
      (bottom - top) / (y1 - y0),
    )
    const x = clamp((tall ? 0.5 : pose.x) * w, left - x0 * scale, right - x1 * scale)
    const y = top + (bottom - top - (y1 - y0) * scale) * 0.64 - y0 * scale
    const shot = { x: x / w, y: y / h, lens: (Math.atan(h / (2 * scale)) * 360) / Math.PI }
    shots.set(nav, { key: next, build: kit.build, shot })
    return shot
  }
}
