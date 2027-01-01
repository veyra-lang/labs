// Speed: frame time, draw calls, memory, loading.
// Called once, after the hooks in pack.mjs exist. It may add hooks and wrap old ones.
import { coarse as shapes } from './coarse.mjs'
import { fleet, together } from './fleet.mjs'
import { BATCH_AT, massStart } from './mass-start.mjs'
import { pacer, FLOOR } from './pace.mjs'
import { prepare } from './prepare.mjs'
import { thin } from './thin.mjs'
import { budget, ratio, LARGE_FIELD, RGB11, supportsRGB11 } from './quality.mjs'
import { variants } from './variant.mjs'

/** Skip drawing only. The next frame gets all the intervening physics ticks. */
export function batteryLimit() {
  let next = 0
  let cap = 0
  return (now, on) => {
    const fps = on === true ? 30 : on
    if (!on) {
      next = 0
      return false
    }
    if (cap !== fps) {
      cap = fps
      next = 0
    }
    if (now < next - 1) return true
    const period = 1000 / fps
    next = (next && now - next < period ? next : now) + period
    return false
  }
}

/** Use existing WebGL limits, never the GPU name. Width alone says nothing
 * about a laptop running in a narrow window. Safari may withhold RAM/cores. */
export function initialDetail({ cores, memory, texture, samples, handheld, small, saver }) {
  if (saver || cores <= 2 || memory <= 2 || texture <= 4096) return 0
  if (handheld) {
    if (small || memory <= 4 || cores <= 4) return 0
    return 1
  }
  if (cores >= 6 && !(memory < 8) && texture >= 16384 && samples >= 4) return 2
  return 1
}

/** Screens that show a moving circuit. */
const MOVING = new Set(['race', 'replay', 'award'])

/**
 * Still things are put together in square cells, one mesh for each kind. These
 * kinds have few triangles in a cell, so their cells can be bigger (metres).
 */
const CELLS = [
  {
    groves: 60,
    undergrowth: 40,
    foliage: 45,
    light: 45,
    cable: 45,
    glass: 45,
    detail: 26,
    scatter: 20,
  },
  { groves: 50, undergrowth: 26, foliage: 40, light: 40, cable: 40, glass: 40 },
  { groves: 40, light: 40, cable: 40, glass: 40 },
]

/** Pictures of the road and the plants, for the lowest level or for the others. */
export const roads = small => [
  small ? 'matter-small.jpg' : 'matter.jpg',
  small ? 'relief-small.jpg' : 'relief.jpg',
  'cloud.jpg',
  'foliage.webp',
  'groves.webp',
]

import { frameStats } from './frame-stats.mjs'
export function perf(host, pack) {
  const stats = frameStats()
  const pace = pacer()
  const limit = batteryLimit()
  const saving = () => pack.touch?.handheld && pack.profile.touch.saver
  const savingDetail = () => saving() && host.settings().quality < 0
  let racing = false
  let busyUntil = 0
  let screen
  let caps
  let tier
  let detail
  let packed
  let pressure = 0
  let coolUntil = 0

  // A paused, hidden, or hot tab must not penalise the next day's races.
  // Re-evaluate on the next stage. Never exchange a live stage's model or shaders.
  function recommended() {
    const normal = initialDetail({
      cores: navigator.hardwareConcurrency,
      memory: navigator.deviceMemory,
      texture: caps?.maxTextureSize,
      samples: caps?.maxSamples,
      handheld: pack.touch?.handheld ?? view.touch,
      small: view.small,
      saver: saving(),
    })
    return performance.now() < coolUntil ? Math.max(0, normal - 1) : normal
  }

  function begin(scene, capabilities, quality) {
    caps = capabilities
    tier = recommended()
    detail = budget({
      quality: quality < 0 ? tier : quality,
      handheld: pack.touch?.handheld ?? view.touch,
      saver: quality < 0 && saving(),
      cores: navigator.hardwareConcurrency,
      memory: navigator.deviceMemory,
      texture: caps.maxTextureSize,
      samples: caps.maxSamples,
      autoDrivers: scene === 'track' && quality < 0 ? host.race()?.players?.length : 0,
      theme: scene === 'track' ? host.race()?.track?.theme : undefined,
    })
    if (scene === 'track') {
      pressure = 0
      pace.restart()
      if (detail.highField || detail.winter) {
        packed ??= supportsRGB11(host.stage()?.renderer)
        detail.packed = packed
        pace.highField = detail.highField
      }
    }
    return pack.perf.sharp
  }

  // ---- the size of the page, known without asking for a layout ----
  const view = { w: innerWidth, h: innerHeight, small: false, touch: false }
  const coarse = matchMedia('(pointer:coarse)')
  const look = () => {
    view.w = Math.max(1, host.ui.clientWidth || innerWidth)
    view.h = Math.max(1, host.ui.clientHeight || innerHeight)
    view.small = Math.min(view.w, view.h) < 510
    view.touch = coarse.matches
  }
  new ResizeObserver(look).observe(host.ui)
  coarse.addEventListener?.('change', look)
  look()

  // Set for the pages that have no access to the pack.
  host.view = view

  // ---- rougher shapes for the shadow and the reflection ----
  const rough = shapes(host.T)
  const far = thin(host.T)
  let canvas = null
  let shaded = null
  function shade(map) {
    if (shaded === map) return
    shaded = map
    const draw = map.render
    map.render = (lights, scene, camera) => {
      // The reflection keeps the shadow of the picture before it.
      if (!map.autoUpdate && !map.needsUpdate) return
      rough.use('shade')
      try {
        draw.call(map, lights, scene, camera)
      } finally {
        rough.use(null)
      }
    }
  }
  // The road samples a roughness-dependent mip of this picture. Keep it
  // current every frame, even on wet ice. Its depth stays off screen.
  const pool = pack.pool
  pack.pool = quality => {
    const picture = pool(quality)
    if (!detail?.highField && !detail?.winter) return picture
    const { target } = picture
    if (detail.highField) {
      picture.w = 736
      picture.h = 414
    }
    target.samples = 0
    if (detail.packed) Object.assign(target.texture, RGB11)
    target.setSize(picture.w, picture.h)
    return picture
  }
  let crowd = null
  const unmount = pack.unmount
  pack.unmount = () => {
    crowd?.dispose()
    crowd = null
    rough.clear()
    stats.reset()
    far.clear()
    unmount()
  }

  pack.perf = {
    stats,
    view,
    get crowd() {
      return crowd
    },
    roster(scene, camera, quality, players, me, make) {
      if (players.length < BATCH_AT) return null
      crowd = massStart(host, pack, scene, camera, quality, players, me, make, together)
      return crowd.models
    },
    pacer: pace,
    /** What the machine can carry now: 1 = everything, 0.5 = half the particles. */
    get level() {
      return savingDetail() ? Math.min(0.7, pace.level) : pace.level
    },
    get hidden() {
      return document.hidden || !MOVING.has(host.screen())
    },
    /** Sharpness of the picture for the automatic quality. */
    get sharp() {
      // The 30 Hz cap bypasses the pacer. Bound the 3D buffer as well, or
      // a warm phone can draw more pixels per second with the cap than without.
      // Leave menu type, maps and controls at native resolution.
      return savingDetail() ? Math.min(0.8, pace.scale) : pace.scale
    },
    /** Quality level of a new stage when the choice is automatic. */
    begin,
    auto: recommended,
    get ultra() {
      return !!detail?.ultra
    },
    get full() {
      return !!detail?.full
    },
    get budget() {
      return detail
    },
    base(q, scene) {
      if (scene === 'track' && detail) return detail.base
      if (q < 0) return tier ?? recommended()
      if (q === 3 && detail?.ultra) return detail.base
      return Math.min(q, 2)
    },
    ratio: (scene, q, w, h, dpr) => ratio(detail, scene, q, w, h, dpr),
    reach: metres => (detail?.full ? Math.min(185, metres * 1.23) : metres),
    label: () => 'Auto · ' + ['Low', 'Medium', 'High'][recommended()],
    wait,
    measure() {
      if ((racing && pack.profile.diagnostics >= 2) || pack.debug?.active)
        stats.begin(host.stage()?.renderer)
    },
    worked,
    variant: variants(),
    prepare(renderer, scene, camera, quality, models, players, me, low) {
      ahead.length = 0
      pace.crowded = quality > 0 && models.length >= LARGE_FIELD && !pack.touch?.handheld
      // The root never moves. Let the fixed scenery retain its world matrices.
      scene.updateMatrix()
      scene.matrixAutoUpdate = false
      pack.parts?.ready(scene, quality)
      rough.clear()
      const shadows = detail?.highField ? 1 : quality
      if (crowd) {
        rough.gridPass = crowd.pass
        rough.rovers([models[me]], [players[me]], 0, shadows, low)
      } else rough.rovers(models, players, me, shadows, low)
      rough.others(scene)
      if (!crowd) fleet(host.T, scene, camera, models, me, quality, rough, pack.perf)
      canvas = renderer.domElement
      far.take(scene, detail?.full ? 3 : quality)
      shade(renderer.shadowMap)
      prepare(host.T, renderer, scene, camera, direct(quality), rough.shapes)
    },
    rough,
    cell: (kind, quality) => CELLS[quality]?.[kind],
    /** What is far away takes fewer triangles in this picture. */
    near: camera => canvas && far.step(camera, canvas.height),
    direct,
    warm,
    audience() {
      turn++
    },
    ear,
  }

  // ---- the loop ----
  // Keep animation fluid while the camera moves. Once the player lets go,
  // only the idling rover, flag and workshop lighting still need frames.
  function wake() {
    busyUntil = performance.now() + 1250
  }
  for (const event of ['pointerdown', 'pointerup', 'keydown', 'wheel', 'resize'])
    window.addEventListener(event, wake, { passive: true, capture: true })
  window.addEventListener(
    'pointermove',
    e => {
      if (e.buttons && !racing) wake()
    },
    { passive: true, capture: true },
  )

  /** On every step of the screen. True: do not draw this one. */
  function wait(now) {
    const race = host.race()
    const name = host.screen()
    const on =
      !document.hidden && (name === 'replay' || (name === 'race' && !!race && !race.results))
    if (screen !== name) {
      screen = name
      busyUntil = now + 1250
    }
    if (on !== racing) {
      racing = on
      stats.reset()
      pace.rest(now)
      pressure = 0
    }
    if (document.hidden) return true
    // The network race behind a menu must keep receiving all its time steps.
    const saver = saving()
    const idle = now < busyUntil || name === 'service' ? 60 : race ? 30 : saver ? 12 : 20
    if (limit(now, on ? (saver ? 30 : 0) : saver ? Math.min(idle, 30) : idle)) return true
    if (!on || saver) return false
    const automatic = host.settings().quality < 0
    if (automatic && pace.level < 0.75 && (pace.scale <= FLOOR + 0.02 || pace.script > 22)) {
      if (!pressure) pressure = now
      if (now - pressure > 8000) coolUntil = now + 120000
    } else pressure = 0
    return !pace.tick(now, automatic, pack.touch?.handheld)
  }
  function worked(began) {
    const took = performance.now() - began
    if (stats.active) stats.end(began, took)
    if (pack.debug?.active) pack.debug.sample(began, took, stats)
    if (racing && !saving()) pace.worked(took)
  }

  // ---- everything is ready before the race ----
  /** Does this level draw to the canvas without the finishing pass? */
  function direct(quality) {
    return quality === 0 || !pack.profile.glow
  }
  /** While the player looks at the menu, bring the pictures that every circuit uses. */
  const ahead = []
  setTimeout(() => {
    if (navigator.connection?.saveData || host.stage()?.current === 'track') return
    const { quality } = host.settings()
    const small = (quality < 0 ? recommended() : quality) === 0
    for (const name of roads(small)) {
      const image = new Image()
      // As the loader of the game asks for them, or they would come twice.
      image.crossOrigin = 'anonymous'
      image.fetchPriority = 'low'
      image.src = host.asset('assets/road/' + name)
      ahead.push(image)
    }
  }, 2500)

  /** Shaders of something that appears later. Give it to the loader, not to a race. */
  function warm(object) {
    const stage = host.stage()
    if (stage && object)
      stage.renderer.compile(object, stage.camera, object.parent ? null : stage.scene)
  }

  // ---- sound ----
  let turn = 0
  const waited = []
  /** Seconds since the sound of rover i was last set, or 0 to leave it for now. */
  function ear(i, focus, distance, dt, playing) {
    if (focus || !playing || distance < 3) {
      waited[i] = 0
      return dt
    }
    const all = (waited[i] || 0) + dt
    if ((turn + i) % (distance < 9 ? 2 : 3)) {
      waited[i] = all
      return 0
    }
    waited[i] = 0
    return all
  }
}
