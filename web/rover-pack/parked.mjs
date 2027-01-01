import { count } from './shop.mjs'
import { livery } from './kinds.mjs'

// A real view of the owner's other vehicles, using the same photos as the
// Rover shelf. Nothing here takes a frame from the 3D scene or its camera.
export function parkedCars(garage, limit) {
  if (!garage || garage.first || !limit) return []
  // Previously driven and customised instances take precedence over the
  // starter collection. A second copy can have a completely different kit.
  const ranked = []
  for (const record of garage.list) {
    if (record.id === garage.current) continue
    const rover = garage.of(record.id)
    if (!rover) continue
    const custom = !!(rover.art || rover.flag || rover.skin !== livery(record.kind))
    ranked.push({
      record,
      used: rover.used || 0,
      score: count(rover) + Number(custom),
      gift: !!rover.gift,
    })
  }
  return ranked
    .sort((a, b) => b.used - a.used || b.score - a.score || a.gift - b.gift)
    .slice(0, limit)
    .map(entry => entry.record)
}

/** Coordinates in CSS pixels. Match the junction of floor and cabinets on
 * the two photographs (centre-cropped with background-size: cover). */
export function parkingPlaces(page, w, h, tall) {
  if ((page !== 'garage' && page !== 'home') || w < 280 || h < 280) return []
  const plateHeight = Math.max(h, w * (tall ? 2610 / 1440 : 1440 / 2560))
  const line = h * 0.5 + plateHeight * (tall ? -0.039 : 0.121)
  const spots = []
  const park = (x, height, depth, angle) => {
    const base = line + depth * height
    if (base > h * 0.8 || base - height < h * 0.12) return
    spots.push({ x: w * x, base, height, angle })
  }
  if (tall) {
    const size = Math.min(w * 0.167, h * 0.115)
    park(0.904, size, 0.18, 5)
    park(0.096, size * 0.96, 0.13, -4)
  } else {
    const size = Math.min(w * 0.122, h * 0.196)
    const right = h <= 376 || w / h < 1.3
    park(right ? 0.942 : 0.929, size * (right ? 0.82 : 1), 0.24, 6)
    // Never draw an obscured photo through semi-transparent buttons.
    if (page === 'garage' && w / h > 1.47 && h > 376)
      park(w / h > 1.97 ? 0.424 : 0.383, size * 0.92, 0.16, -5)
    if (page === 'garage' && w / h > 2.4 && h > 376) park(0.336, size * 0.87, 0.1, -7)
  }
  return spots
}

export function parking(host, pack, floor) {
  const doc = host.ui.ownerDocument
  const win = doc.defaultView
  const parked = new Map()
  let page,
    portrait,
    request = 0
  function vehicle(record) {
    const spot = doc.createElement('div')
    spot.className = 'parked-rover'
    if (!host.settings().reduced) spot.classList.add('can-fade')
    spot.dataset.parked = record.id
    spot.setAttribute('aria-hidden', 'true')
    const car = new win.Image(),
      reflection = new win.Image()
    for (const img of [car, reflection]) {
      img.alt = ''
      img.draggable = false
      img.decoding = 'async'
      img.fetchPriority = 'low'
    }
    car.className = 'parked-car'
    reflection.className = 'parked-reflection'
    car.onload = () => {
      if (!car.isConnected) return
      // The rack can refine a stock photo with the custom 3D build later.
      // Its reflection uses precisely the same decoded bitmap.
      const src = car.currentSrc || car.src
      if (reflection.src !== src) reflection.src = src
      spot.classList.add('is-loaded')
    }
    car.onerror = () => spot.classList.remove('is-loaded')
    spot.append(car, reflection)
    floor.prepend(spot)
    const src = pack.rackPhoto(record.id, car, record, true)
    if (src) car.src = src
    parked.set(record.id, spot)
    return spot
  }
  function remove(id, spot) {
    parked.delete(id)
    const car = spot.firstChild
    car.onload = car.onerror = null
    spot.remove()
  }
  function paint() {
    request = 0
    const places = parkingPlaces(page, win.innerWidth, win.innerHeight, portrait)
    const records = parkedCars(pack.garage, places.length)
    for (const [id, spot] of parked) if (!records.some(r => r.id === id)) remove(id, spot)
    records.forEach((record, i) => {
      const spot = parked.get(record.id) ?? vehicle(record)
      const { x, base, height, angle } = places[i]
      spot.style.left = x + 'px'
      spot.style.top = base + 'px'
      spot.style.height = height + 'px'
      spot.style.setProperty('--turn', angle + 'deg')
    })
  }
  function update() {
    // Ci() requests a page before mounting its pit and clearing the last
    // gallery. Wait one frame to register new photos with the shared queue.
    if (!request && page) request = win.requestAnimationFrame(paint)
  }
  win.addEventListener?.('resize', update)
  return function show(next, tall) {
    portrait = tall
    if ((next === 'home' || next === 'garage') && pack.rackPhoto && !pack.garage.first) {
      page = next
      update()
    } else {
      page = null
      if (request) win.cancelAnimationFrame(request)
      request = 0
      for (const [id, spot] of parked) remove(id, spot)
    }
  }
}
