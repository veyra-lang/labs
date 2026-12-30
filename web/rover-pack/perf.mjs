// Speed: frame time, draw calls, memory, loading.
// Called once, after the hooks in pack.mjs exist. It may add hooks and wrap old ones.
import { pacer, FLOOR } from './pace.mjs'

const KEY = 'rover-rally-speed-1'
/** Screens that show a moving circuit. */
const MOVING = new Set(['race', 'replay', 'award'])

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

  pack.perf = {
    view,
    pacer: pace,
    /** What the machine can carry now: 1 = everything, 0.5 = half the particles. */
    get level() {
      return pace.level
    },
    get hidden() {
      return document.hidden || host.screen() !== 'race'
    },
    /** Sharpness of the picture for the automatic quality. */
    get sharp() {
      return pace.scale
    },
    /** Quality level of a new stage when the choice is automatic. */
    auto: (usual, scene) => (scene === 'track' ? Math.max(0, usual - below) : usual),
    wait,
    worked,
    variant,
    prepare,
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
    if (!on) return false
    return !pace.tick(now, host.settings().quality < 0)
  }
  function worked(began) {
    if (racing) pace.worked(performance.now() - began)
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

  // ---- the renderer asks which program a thing needs ----
  // One material serves single and instanced meshes here (every rover does it).
  // three.js then works out the full list of 120 settings and a text of 600
  // letters for each change, about 70 times a frame. The answer only depends on
  // what is compared here, so it is kept with the material.
  const memo = new WeakMap()
  function variant(material, lights, shadows, scene, object, target, renderer) {
    const g = object.geometry
    if (
      !g ||
      material.isNodeMaterial ||
      object.isBatchedMesh ||
      object.isSkinnedMesh ||
      object.morphTexture ||
      g.morphAttributes.position ||
      g.morphAttributes.normal ||
      g.morphAttributes.color ||
      target?.isXRRenderTarget
    )
      return {}
    const a = g.attributes
    const kind =
      (object.isInstancedMesh ? 1 : 0) |
      (object.instanceColor ? 2 : 0) |
      (a.color?.itemSize === 4 ? 4 : 0) |
      (a.tangent ? 8 : 0) |
      (a.normal ? 16 : 0) |
      (a.uv ? 32 : 0) |
      (a.position ? 64 : 0) |
      (object.isPoints ? 128 : 0) |
      (target ? 256 : 0) |
      (renderer.shadowMap.enabled ? 512 : 0) |
      (material.side << 10) |
      (material.map ? 1 << 12 : 0) |
      (material.alphaMap ? 1 << 13 : 0) |
      (material.alphaTest > 0 ? 1 << 14 : 0) |
      (material.transparent ? 1 << 15 : 0) |
      (material.vertexColors ? 1 << 16 : 0) |
      (material.normalMap ? 1 << 17 : 0) |
      (material.roughnessMap ? 1 << 18 : 0) |
      (material.metalnessMap ? 1 << 19 : 0) |
      (material.emissiveMap ? 1 << 20 : 0) |
      (material.aoMap ? 1 << 21 : 0) |
      (material.lightMap ? 1 << 22 : 0) |
      (material.flatShading ? 1 << 23 : 0) |
      (material.toneMapped ? 1 << 24 : 0) |
      (material.blending << 25)
    let list = memo.get(material)
    if (!list) memo.set(material, (list = []))
    for (let i = 0; i < list.length; i++) {
      const m = list[i]
      if (
        m.kind === kind &&
        m.version === material.version &&
        m.lights === lights &&
        m.shadows === shadows &&
        m.environment === scene.environment &&
        m.fog === scene.fog &&
        m.envMap === material.envMap &&
        m.tone === renderer.toneMapping &&
        m.shade === renderer.shadowMap.type
      )
        return m
    }
    if (list.length > 11) list.length = 0
    const m = {
      kind,
      version: material.version,
      lights,
      shadows,
      environment: scene.environment,
      fog: scene.fog,
      envMap: material.envMap,
      tone: renderer.toneMapping,
      shade: renderer.shadowMap.type,
      settings: null,
      key: null,
    }
    list.push(m)
    return m
  }

  // ---- everything is ready before the race ----
  /** Does this level draw to the canvas without the finishing pass? */
  const direct = quality => quality === 0 || !pack.profile.glow
  /** While the player looks at the menu, bring the pictures that every circuit uses. */
  const ahead = []
  setTimeout(() => {
    if (navigator.connection?.saveData || host.stage()?.current === 'track') return
    const { quality } = host.settings()
    const small = quality < 0 ? view.small : quality === 0
    for (const name of roads(small)) {
      const image = new Image()
      // As the loader of the game asks for them, or they would come twice.
      image.crossOrigin = 'anonymous'
      image.fetchPriority = 'low'
      image.src = host.asset('assets/road/' + name)
      ahead.push(image)
    }
  }, 2500)

  /**
   * Draw the whole circuit once, behind the loading screen: things behind the
   * camera, hidden parts, empty sets of sparks. Their shaders, buffers and
   * textures are then on the graphics card, and no first sight of a bend or a
   * first flame holds up a frame of the race.
   */
  function prepare(renderer, scene, camera, quality) {
    ahead.length = 0
    const was = []
    scene.traverse(o => {
      // Another number of lights would ask for other shaders.
      if (o.isLight) return
      const drawn = o.isMesh || o.isPoints || o.isLine || o.isSprite
      if (o.visible && (!drawn || (!o.frustumCulled && o.count !== 0))) return
      was.push(o, o.visible, o.frustumCulled, o.count)
      o.visible = true
      if (drawn) {
        o.frustumCulled = false
        if (o.count === 0) o.count = 1
      }
    })
    const target = new host.T.Target(8, 8)
    const gl = renderer.getContext()
    try {
      // On the lowest level the picture goes straight to the canvas: a corner of it will do.
      if (direct(quality)) {
        renderer.setScissorTest(true)
        renderer.setScissor(0, 0, 8, 8)
      } else renderer.setRenderTarget(target)
      renderer.render(scene, camera)
      // Wait for the card here and not in the first bend.
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
    } finally {
      renderer.setScissorTest(false)
      renderer.setRenderTarget(null)
      target.dispose()
      for (let i = 0; i < was.length; i += 4) {
        const o = was[i]
        o.visible = was[i + 1]
        o.frustumCulled = was[i + 2]
        if (o.count !== was[i + 3]) o.count = was[i + 3]
      }
    }
  }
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
