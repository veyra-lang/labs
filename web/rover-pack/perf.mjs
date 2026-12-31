// Speed: frame time, draw calls, memory, loading.
// Called once, after the hooks in pack.mjs exist. It may add hooks and wrap old ones.
import { coarse as shapes } from './coarse.mjs'
import { pacer, FLOOR } from './pace.mjs'
import { prepare } from './prepare.mjs'
import { thin } from './thin.mjs'
import { variants } from './variant.mjs'

/** Skip drawing only. The next frame gets all the intervening physics ticks. */
export function batteryLimit() {
  let next = 0
  const period = 1000 / 30
  return (now, on) => {
    if (!on) {
      next = 0
      return false
    }
    if (now < next - 1) return true
    next = (next && now - next < period ? next : now) + period
    return false
  }
}

const KEY = 'rover-rally-speed-1'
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

export function perf(host, pack) {
  const saved = read()
  const pace = pacer({ scale: saved.scale, every: saved.every })
  const limit = batteryLimit()
  const saving = () => pack.touch?.handheld && pack.profile.touch.saver
  const savingDetail = () => saving() && host.settings().quality < 0
  let racing = false
  let { below, until } = saved

  function read() {
    try {
      const x = JSON.parse(localStorage.getItem(KEY)) ?? {}
      const number = (v, a, b, other) => (Number.isFinite(v) && v >= a && v <= b ? v : other)
      return {
        // Start a little sharper than the last race ended: that may have been a hot phone.
        scale: Math.min(1, number(x.scale, FLOOR, 1, 1) + 0.05),
        every: number(x.every, 1, 4, 1) | 0 || 1,
        // A week later the machine gets another chance.
        below: x.until > Date.now() ? number(x.below, 0, 1, 0) | 0 : 0,
        until: number(x.until, 0, Infinity, 0),
      }
    } catch {
      return { scale: 1, every: 1, below: 0, until: 0 }
    }
  }
  function write() {
    try {
      localStorage.setItem(
        KEY,
        JSON.stringify({ scale: +pace.scale.toFixed(3), every: pace.every, below, until }),
      )
    } catch {
      /* Then the next visit starts from the beginning. */
    }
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
  const unmount = pack.unmount
  pack.unmount = () => {
    rough.clear()
    far.clear()
    unmount()
  }

  pack.perf = {
    view,
    pacer: pace,
    /** What the machine can carry now: 1 = everything, 0.5 = half the particles. */
    get level() {
      return savingDetail() ? Math.min(0.7, pace.level) : pace.level
    },
    get hidden() {
      return document.hidden || host.screen() !== 'race'
    },
    /** Sharpness of the picture for the automatic quality. */
    get sharp() {
      // The 30 Hz cap bypasses the pacer. Bound the 3D buffer as well, or
      // a warm phone can draw more pixels per second with the cap than without.
      // Leave menu type, maps and controls at native resolution.
      return savingDetail() ? Math.min(0.8, pace.scale) : pace.scale
    },
    /** Quality level of a new stage when the choice is automatic. */
    auto: (usual, scene) =>
      scene === 'track' ? (saving() ? 0 : Math.max(0, usual - below)) : usual,
    wait,
    worked,
    variant: variants(),
    prepare(renderer, scene, camera, quality, models, players, me, low) {
      ahead.length = 0
      pack.parts?.ready(scene, quality)
      rough.clear()
      rough.rovers(models, players, me, quality, low)
      rough.others(scene)
      canvas = renderer.domElement
      far.take(scene, quality)
      shade(renderer.shadowMap)
      prepare(host.T, renderer, scene, camera, direct(quality), rough.shapes)
    },
    rough,
    cell: (kind, quality) => CELLS[quality]?.[kind],
    /** What is far away takes fewer triangles in this picture. */
    near: camera => canvas && far.step(camera, canvas.height),
    direct,
    warm,
    ear,
  }

  // ---- the loop ----
  /** On every step of the screen. True: do not draw this one. */
  function wait(now) {
    const race = host.race()
    const on = !document.hidden && !!race && (MOVING.has(host.screen()) || !!race.net)
    if (on !== racing) {
      racing = on
      pace.rest(now)
      if (host.settings().quality >= 0) pace.every = 1
      if (!on) end()
    }
    const saver = on && saving()
    if (limit(now, saver)) return true
    if (!on || saver) return false
    return !pace.tick(now, host.settings().quality < 0, pack.touch?.handheld)
  }
  function worked(began) {
    if (racing && !saving()) pace.worked(performance.now() - began)
  }
  function end() {
    // Nothing helped at this level: the next race takes the one below.
    if (host.settings().quality < 0 && pace.scale <= FLOOR + 0.02 && pace.level < 0.75 && !below) {
      below = 1
      until = Date.now() + 7 * 864e5
      pace.scale = 0.9
      pace.level = 1
    }
    write()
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
    const small = quality < 0 ? view.small || saving() || !!below : quality === 0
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
    if (!i) turn++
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
