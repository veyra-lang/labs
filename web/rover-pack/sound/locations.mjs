// Distances are in metres. A pair of side walls and a ceiling define the
// first arrivals. The rest of the room decays at a material-dependent rate.
const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x))
const lerp = (a, b, t) => a + (b - a) * t
const smooth = x => {
  const u = clamp(x)
  return u * u * (3 - 2 * u)
}
const SPEED = 343

export const VENUES = {
  open: 'Open air',
  street: 'City street',
  gallery: 'Gallery',
  tunnel: 'Tunnel',
  hangar: 'Hangar',
  garage: 'Garage',
  tour: 'Drive through',
}
// Half-width, ceiling, wall and overhead reflectivity, late return, T60,
// treble damping in Hz and shelter from weather.
const SPACES = {
  open: [9, 10, 0.11, 0.0, 0.019, 0.23, 3250, 0],
  street: [5.9, 9, 0.55, 0.0, 0.09, 0.6, 5100, 0],
  gallery: [4, 4.6, 0.44, 0.55, 0.13, 0.91, 6280, 0.8],
  tunnel: [3.5, 3.3, 0.86, 0.81, 0.192, 1.58, 4350, 1],
  hangar: [6.6, 6.7, 0.76, 0.69, 0.159, 1.88, 3360, 0.96],
  garage: [2.4, 2.9, 0.75, 0.72, 0.123, 0.68, 5800, 1],
}

export function roomState() {
  return {
    name: 'open',
    cover: 0,
    left: 0.03,
    right: 0.04,
    top: 0.02,
    l: 0,
    r: 0,
    t: 0,
    tail: 0,
    decay: 0.24,
    cut: 3850,
    side: 1,
    amount: 1,
  }
}

// Extra distance of an image source relative to the direct ray. Its
// travel time starts after, not before, the direct sound.
function delay(a, b, d) {
  return clamp((Math.sqrt(d * d + 4 * a * b) - d) / SPEED, 0.0016, 0.085)
}
function response(a, b, k, mix, street, under) {
  return lerp(lerp(lerp(a[k], SPACES.street[k], street), SPACES.gallery[k], under), b[k], mix)
}
function image(
  out,
  room,
  open,
  blend,
  width,
  height,
  source,
  listener,
  vertical,
  distance,
  left,
  right,
  pan,
  amount,
  street = 0,
  under = 0,
) {
  const a = SPACES[open],
    b = SPACES[room]
  const half = Math.max(1.2, width)
  const ls = clamp(half + source, 0.32, 19),
    rs = clamp(half - source, 0.32, 19)
  const ll = clamp(half + listener, 0.32, 19),
    rl = clamp(half - listener, 0.32, 19)
  const leftTime = delay(ls, ll, distance)
  const rightTime = delay(rs, rl, distance)
  const topTime = delay(Math.max(0.33, height - 0.3), Math.max(0.33, height - vertical), distance)
  out.name = blend > 0.5 ? room : open
  out.cover = response(a, b, 7, blend, street, under)
  out.left = leftTime
  out.right = rightTime
  out.top = topTime
  // The stereo balance follows the road normal projected on camera right.
  out.side = clamp(pan, -1, 1)
  const material = response(a, b, 2, blend, street, under)
  out.l = (material * left * 0.33) / (1 + SPEED * leftTime * 0.086)
  out.r = (material * right * 0.33) / (1 + SPEED * rightTime * 0.086)
  out.t = (response(a, b, 3, blend, street, under) * 0.22) / (1 + SPEED * topTime * 0.047)
  out.tail = response(a, b, 4, blend, street, under)
  out.decay = response(a, b, 5, blend, street, under)
  out.cut = response(a, b, 6, blend, street, under)
  out.amount = clamp(amount)
  return out
}

/** A repeatable eight-second A/B lap. Hold engine settings fixed to hear
 * the boundary, including the tail left behind at the exit. */
export function laboratory(name, t = 0, lane = 0, distance = 2, out = roomState(), amount = 1) {
  let base = 'open',
    blend = 1
  if (name === 'tour') {
    const u = t % 8
    if (u < 2.25) {
      name = 'street'
      blend = smooth((u - 0.64) / 0.78)
    } else if (u < 5.85) {
      base = 'street'
      name = 'tunnel'
      blend = smooth((u - 2.25) / 0.65) * smooth((5.85 - u) / 0.8)
    } else {
      name = 'street'
      blend = smooth((7.48 - u) / 0.84)
    }
  }
  if (!Object.hasOwn(SPACES, name)) name = 'open'
  const a = SPACES[base],
    b = SPACES[name]
  const width = lerp(a[0], b[0], blend)
  const side = clamp(lane, -1, 1) * (width - 0.65)
  return image(
    out,
    name,
    base,
    blend,
    width,
    lerp(a[1], b[1], blend),
    side,
    side,
    1.15,
    clamp(distance, 0.25, 32),
    1,
    0.97,
    1,
    amount,
  )
}

const FACE = {
  rail: 0.16,
  quay: 0.21,
  sand: 0.1,
  glass: 1.08,
  wall: 0.98,
  bank: 0.37,
  grove: 0.26,
  quarry: 0.76,
  dock: 1.04,
  snow: 0.34,
  planter: 0.68,
}
const streets = new Set(['market', 'dock', 'tunnel', 'sails', 'glass'])
const behind = (s, length) => s - Math.round(s / length) * length
const unit = (s, length) => s - Math.floor(s / length) * length

/** Cache the audible edges once per mounted circuit. Painted overpasses and
 * authored tunnel spans are separate: crossing on top hears open air. */
export function soundMap(track) {
  const nodes = track?.nodes ?? []
  const n = nodes.length,
    length = track?.length || 1
  const interval = length / (n || 1)
  const theme = track?.theme
  const urban = streets.has(theme) || track?.region === 3
  const walls = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    const node = nodes[i]
    const reflect = side =>
      FACE[track.verge?.(node.s, side)] ?? (node.deck ? 0.12 : urban ? 0.72 : 0.28)
    walls[i * 3] = reflect(-1)
    walls[i * 3 + 1] = reflect(1)
    walls[i * 3 + 2] = node.under ? 1 : 0
  }
  // A row of solid containers or the walls of a hairpin can close in on
  // just one shoulder. Keying by arc length avoids echoes from other decks.
  if (n)
    for (const body of track.solids ?? []) {
      if (!Number.isFinite(body.s) || !(body.y1 - body.y0 > 0.35) || body.hidden) continue
      const index = unit(Math.round(body.s / interval), n)
      const p = nodes[index]
      const d = (body.x - p.x) * Math.cos(p.yaw) + (body.z - p.z) * Math.sin(p.yaw)
      if (Math.abs(d) < 0.5 || Math.abs(d) > p.width + 1.8) continue
      const k = d > 0 ? 1 : 0
      const span = Math.ceil((Math.min(5, body.hz ?? 0.5) + 0.9) / interval)
      for (let j = -span; j <= span; j++) {
        const q = unit(index + j, n) * 3 + k
        walls[q] = Math.max(walls[q], 0.9)
      }
    }
  const roofs = (track?.features ?? [])
    .filter(f => f.type === 'tunnel')
    .map(f => {
      const span = f.length,
        s = f.s
      // Match the glass arcade, snow sheds and metal dock roofs. The pipe
      // follows the same edge-rise test as the scene in pipe.mjs.
      const mid = track.sample?.(s)
      const rise = mid
        ? Math.min(track.sample(s, -mid.width).y, track.sample(s, mid.width).y) - mid.y
        : 0
      const pipe = rise > 0.8
      const name =
        theme === 'glass' || (track.region === 7 && span <= 21)
          ? 'gallery'
          : theme === 'dock' || (track.region === 4 && theme === 'tunnel' && !pipe)
            ? 'hangar'
            : 'tunnel'
      return {
        name,
        s,
        span,
        height: pipe
          ? Math.max(4.5, rise + 2.8)
          : name === 'hangar'
            ? 5.1
            : name === 'gallery'
              ? 4.2
              : theme === 'tunnel'
                ? 3.05
                : 3.4,
      }
    })
  function coverAt(s) {
    let best = 0
    for (const f of roofs) {
      const edge = f.span * 0.5 - Math.abs(behind(s - f.s, length))
      best = Math.max(best, smooth((edge + 2.2) / 4.6) * SPACES[f.name][7])
    }
    if (n) best = Math.max(best, walls[3 * unit(Math.round(s / interval), n) + 2] * 0.67)
    return best
  }
  function sample(car, ear, out = roomState(), zone) {
    if (!n || !Number.isFinite(car?.s))
      return laboratory(zone === 'tunnel' ? 'tunnel' : urban ? 'street' : 'open', 0, 0, 2, out)
    const s = unit(car.s, length)
    const node = nodes[Math.floor(s / interval) % n]
    const sin = Math.sin(node.yaw),
      cos = Math.cos(node.yaw)
    const x = ear ? ear.x - (car.x || 0) : 0,
      z = ear ? ear.z - (car.z || 0) : 0
    const high = clamp(ear ? ear.y - (car.y || 0) : 1, 0.15, 9)
    const distance = Math.hypot(x, z, high)
    const lane = car.d || 0
    const listen = lane + clamp(x * cos + z * sin, -3.5, 3.5)
    const at = unit(s + 0.65 * clamp(x * sin - z * cos, -6, 6), length)
    const eye = ear?.matrix
    const pan = eye ? cos * eye[0] + sin * eye[2] : 1
    const road = at / interval
    const index = Math.floor(road) % n
    const fraction = road - Math.floor(road)
    const half = lerp(nodes[index].width, nodes[(index + 1) % n].width, fraction)
    const radius = Math.ceil(1.68 / interval)
    const surface = k => {
      let sum = 0
      for (let j = -radius; j <= radius; j++) {
        const q = unit(index + j, n)
        sum += lerp(walls[q * 3 + k], walls[((q + 1) % n) * 3 + k], fraction)
      }
      return sum / (2 * radius + 1)
    }
    const left = surface(0),
      right = surface(1)
    const under = surface(2) * 0.84
    let blend = 0,
      room = 'gallery',
      height = 3.6
    for (const f of roofs) {
      const edge = f.span * 0.5 - Math.abs(behind(at - f.s, length))
      const mix = smooth((edge + 2.2) / 4.6)
      if (mix > blend) {
        blend = mix
        room = f.name
        height = f.height
      }
    }
    const screen = clamp((left + right) * 0.65 + (urban ? 0.2 : 0))
    const street = urban ? 1 : smooth((screen - 0.35) / 0.64)
    const close = lerp(under, 1, blend)
    const width =
      half + lerp(lerp(4.1, 0.85, screen), lerp(0.08, room === 'hangar' ? 1.4 : 0.08, blend), close)
    if (under > 0) height = lerp(3.6, height, blend)
    const held = image(
      out,
      room,
      'open',
      blend,
      width,
      height,
      lane,
      listen,
      high,
      distance,
      lerp(left, 1, close),
      lerp(right, 0.97, close),
      pan,
      1,
      street,
      under,
    )
    if (blend <= 0.5) held.name = under > 0.5 ? 'gallery' : street > 0.5 ? 'street' : 'open'
    // A single roadside wall has one audible return even in an open park.
    if (street < 1) {
      held.l += 0.056 * left * left * (1 - close) * (1 - street)
      held.r += 0.056 * right * right * (1 - close) * (1 - street)
    }
    return held
  }
  return { sample, coverAt, bytes: walls.byteLength, roofs }
}
