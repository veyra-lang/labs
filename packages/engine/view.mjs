import { cameraShot } from './appearance.mjs'
import { readAssets } from './assets/index.mjs'
import { readClip } from './assets/clips.mjs'
import { HarbourView } from './render3.mjs'
import { ValleyView } from './render2.mjs'

// A renderer is replaceable. It consumes simulation state and has no access to
// input dispatch or the game clock. Render a paused tick as often as needed.
export class StageView {
  constructor(host, { label = 'Game scene', quality = Infinity, software = false, onLost } = {}) {
    this.host = host
    this.label = label
    this.quality = quality
    this.software = software
    this.onLost = onLost
  }
  setup(game) {
    const level = game.level,
      nodes = game.objects
    this.game = game
    const reset = !this.view || level.mode !== this.mode
    if (reset) {
      this.dispose()
      const canvas = document.createElement('canvas')
      this.mode = level.mode
      canvas.setAttribute('aria-label', this.label)
      canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none'
      this.canvas = canvas
      this.host.append(canvas)
      const gl =
        level.mode === '3d' &&
        !this.software &&
        canvas.getContext('webgl2', { alpha: true, antialias: true })
      this.view = gl ? new HarbourView(canvas, gl) : new ValleyView(canvas, level.mode === '3d')
      this.path = gl ? 'WebGL 2' : level.mode === '3d' ? 'Canvas axonometric' : 'Canvas 2D'
      this.view.quality = gl ? this.quality : Number.isFinite(this.quality) ? this.quality : 2
      canvas.addEventListener('webglcontextlost', event => {
        event.preventDefault()
        if (this.canvas !== canvas) return
        this.software = true
        this.dispose()
        this.setup(this.game)
        this.onLost?.()
      })
    }
    const assets = readAssets(level.assets, nodes)
    this.view.setup(assets.length ? { ...level, assets } : level, nodes)
    this.activeNodes = nodes
    this.canvas.dataset.backdrop = level.appearance?.backdrop ?? 'classic'
    const changed = JSON.stringify(level.shot ?? null) !== JSON.stringify(this.shot ?? null)
    this.shot = level.shot ? cameraShot(level.shot, level.mode) : null
    if (reset || changed) this.home()
  }
  // A transient clip switch belongs to this view. The simulation,
  // editor document and future exports continue to own their original data.
  setClip(id, settings) {
    if (!this.view) throw Error('Set up the view first.')
    const index = this.activeNodes.findIndex(n => n.id === id)
    const previous = this.activeNodes[index]
    if (!previous?.asset) throw Error('Select an object with GLB artwork.')
    const selected = { ...previous }
    if (settings == null) delete selected.clip
    else selected.clip = readClip(settings, selected.kind)
    if (JSON.stringify(previous.clip) === JSON.stringify(selected.clip)) return
    const nodes = this.activeNodes.slice()
    nodes[index] = selected
    const level = this.game.level
    const assets = readAssets(level.assets, nodes)
    this.view.setup({ ...level, assets }, nodes)
    this.activeNodes = nodes
  }
  render({
    editing = false,
    selection = -1,
    grid = false,
    follow = false,
    time = this.game.vm.exports.tick.value / 120,
  } = {}) {
    const w = this.host.clientWidth,
      h = this.host.clientHeight
    if (w < 1 || h < 1 || !this.view) return
    this.view.size(w, h, window.devicePixelRatio || 1)
    this.view.render(this.game.vm, { editing, selection, grid, follow, time })
  }
  snapshot({ editing = false, follow = false, time = this.game.vm.exports.tick.value / 120 } = {}) {
    const w = this.host.clientWidth,
      h = this.host.clientHeight
    if (!this.view || w < 1 || h < 1) throw Error('Display the scene before taking a snapshot.')
    const canvas = this.canvas
    this.view.size(w, h, window.devicePixelRatio || 1)
    this.view.render(this.game.vm, {
      editing,
      follow,
      time,
      selection: -1,
      grid: false,
      snapshot: true,
    })
    // Copy in the same task as WebGL rendering. No permanent back buffer is
    // needed, and exporting a frame never advances the simulation clock.
    const copy = document.createElement('canvas')
    copy.width = canvas.width
    copy.height = canvas.height
    copy.getContext('2d').drawImage(canvas, 0, 0)
    return new Promise((resolve, reject) =>
      copy.toBlob(blob => {
        copy.width = copy.height = 0
        if (blob) resolve(blob)
        else reject(Error('Could not export a PNG snapshot.'))
      }, 'image/png'),
    )
  }
  pick(x, y) {
    return this.view.pick(x, y)
  }
  point(x, y, height = 0) {
    return this.view.point(x, y, height)
  }
  project(x, y, z = 0) {
    return this.view.project(x, y, z)
  }
  recenter(point) {
    this.view.recenter(point)
  }
  get zoom() {
    return this.view.zoom
  }
  set zoom(z) {
    if (Number.isFinite(z)) this.view.zoom = Math.max(0.15, Math.min(8, z))
  }
  orbit(dx, dy) {
    if (this.path !== 'WebGL 2') return
    this.view.yaw += dx
    this.view.pitch = Math.max(0.14, Math.min(1.48, this.view.pitch + dy))
  }
  capture(mode = 'fixed') {
    const { x, y, z } = this.view.center
    const round = n => +n.toFixed(5)
    const webgl = this.path === 'WebGL 2'
    const yaw = webgl ? (this.view.yaw * 180) / Math.PI : (this.shot?.yaw ?? (0.31 * 180) / Math.PI)
    return cameraShot(
      {
        mode,
        x: round(x),
        y: round(y),
        z: round(z),
        zoom: round(this.zoom),
        yaw: round(((((yaw + 180) % 360) + 360) % 360) - 180),
        pitch: round(
          webgl ? (this.view.pitch * 180) / Math.PI : (this.shot?.pitch ?? (0.515 * 180) / Math.PI),
        ),
      },
      this.mode,
    )
  }
  home(saved = true) {
    const shot = saved ? this.shot : null
    this.zoom = shot?.zoom ?? 1
    this.recenter(shot)
    if (this.path === 'WebGL 2') {
      this.view.yaw = shot ? (shot.yaw * Math.PI) / 180 : 0.31
      this.view.pitch = shot ? (shot.pitch * Math.PI) / 180 : 0.515
    }
  }
  dispose() {
    const view = this.view
    if (!view) return
    const canvas = this.canvas
    this.view = null
    this.activeNodes = null
    this.canvas = null
    view.dispose()
    view.renderer?.forceContextLoss()
    canvas.remove()
  }
}
