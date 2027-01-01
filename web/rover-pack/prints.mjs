// Puts the maps of the tracks on the graphics card, a small rectangle at a time.
import { farMap, nearMap, treadLog } from './treads.mjs'

export function printBands(data, dirty, rows, cols) {
  // A long winter lap can have thousands of untouched rows. Repaint only
  // the marked lateral range within each band. Adjacent uploads coalesce
  // through the same bounded list as ordinary wheel strokes.
  const bandSize = 32
  const bands = Math.ceil(rows / bandSize)
  const first = new Uint16Array(bands).fill(cols)
  const last = new Uint16Array(bands)
  function repaint(keep) {
    for (let band = 0; band < bands; band++) {
      const right = last[band]
      if (!right) continue
      const left = first[band]
      const a = band * bandSize
      const b = Math.min(rows, a + bandSize)
      for (let row = a; row < b; row++) {
        const from = (row * cols + left) * 2
        const to = (row * cols + right) * 2
        if (!keep) data.fill(0, from, to)
        else for (let i = from; i < to; i++) data[i] *= keep
      }
      dirty.add(a, b, left, right)
      if (!keep) {
        first[band] = cols
        last[band] = 0
      }
    }
  }

  function mark(row, left, right) {
    const band = Math.floor(row / bandSize)
    first[band] = Math.min(first[band], left)
    last[band] = Math.max(last[band], right)
  }
  return { mark, repaint }
}

const RGBA = 1023
const RG = 1030
const LINEAR = 1006
const REPEAT = 1000
const BYTE = 1009
const DYNAMIC_FLAGS = 37440 // UNPACK_FLIP_Y_WEBGL
const PREMULTIPLY = 37441 // UNPACK_PREMULTIPLY_ALPHA_WEBGL

/** Sizes for a weak phone, a normal device and the high setting. */
export const SIZES = [
  { cols: 512, rows: 1024, cell: 0.0216, lean: true },
  { cols: 1024, rows: 2048, cell: 0.0108 },
  { cols: 1024, rows: 2048, cell: 0.0108 },
  { cols: 1536, rows: 3072, cell: 0.0072 },
]

/** Keep complete laps on small GPUs. Road IDs are categorical, so
 * resample whole rows without averaging one surface into another. */
export function fitStrip(texture, maximum) {
  const image = texture?.image
  if (!image?.data || !(image.height > maximum)) return
  const stride = image.data.length / image.height
  const data = new image.data.constructor(stride * maximum)
  for (let row = 0; row < maximum; row++) {
    const source = Math.floor((row * image.height) / maximum) * stride
    data.set(image.data.subarray(source, source + stride), row * stride)
  }
  texture.image = { ...image, height: maximum, data }
  texture.needsUpdate = true
}

/** Copy the rectangles that changed. Rows of a ring wrap at its end. */
export function upload(renderer, texture, map, bytes) {
  if (!map.dirty.list.length) return 0
  const store = renderer.properties?.get(texture)
  if (!store?.__webglTexture) return 0 // three.js sends the whole picture first
  const gl = renderer.getContext()
  const state = renderer.state
  state.activeTexture(gl.TEXTURE0)
  state.bindTexture(gl.TEXTURE_2D, store.__webglTexture)
  state.pixelStorei(DYNAMIC_FLAGS, false)
  state.pixelStorei(PREMULTIPLY, false)
  state.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
  state.pixelStorei(gl.UNPACK_ROW_LENGTH, map.cols)
  let sent = 0
  const format = bytes === 4 ? gl.RGBA : gl.RG
  const part = (r, rows, c, cols) => {
    if (rows <= 0) return
    state.pixelStorei(gl.UNPACK_SKIP_ROWS, r)
    state.pixelStorei(gl.UNPACK_SKIP_PIXELS, c)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, c, r, cols, rows, format, gl.UNSIGNED_BYTE, map.data)
    sent += rows * cols * bytes
  }
  for (const [r0, r1, c0, c1] of map.dirty.list) {
    const count = Math.min(map.rows, r1 - r0)
    const at = r0 - map.rows * Math.floor(r0 / map.rows)
    const first = Math.min(count, map.rows - at)
    part(at, first, c0, c1 - c0)
    part(0, count - first, c0, c1 - c0)
  }
  state.pixelStorei(gl.UNPACK_ROW_LENGTH, 0)
  state.pixelStorei(gl.UNPACK_SKIP_ROWS, 0)
  state.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0)
  state.pixelStorei(gl.UNPACK_ALIGNMENT, 4)
  map.dirty.clear()
  return sent
}

/**
 * The tracks of one stage. `log` is the log of a race that is simulated here;
 * without one the tracks follow the rovers that the stage shows.
 */
export function prints(T, stage, log, full = false, snow = false) {
  const { track, quality, camera, renderer, roadUniforms, maps } = stage
  const own = log ? null : treadLog(track)
  const book = log ?? own
  const near = nearMap(book, {
    ...(SIZES[full ? 3 : quality] ?? SIZES[1]),
    snow: snow && quality > 0,
  })
  if (near.bands) roadUniforms.printSpan = { value: near.bands.bounds }
  const limit = renderer.capabilities?.maxTextureSize ?? 8192
  fitStrip(maps.roadAtlas, limit)
  const far = farMap(book, {
    bands: printBands,
    cols: full ? 256 : quality ? 192 : 144,
    density: Math.min(full ? 10 : quality ? 7 : 5, limit / book.length),
  })
  const picture = (map, format) => {
    const t = new T.Data(map.data, map.cols, map.rows, format, BYTE)
    t.magFilter = t.minFilter = LINEAR
    t.wrapT = REPEAT
    t.needsUpdate = true
    return t
  }
  maps.prints = picture(near, RGBA)
  maps.printsFar = picture(far, RG)
  const window = new T.V4(0, near.N, 0, near.rows)
  roadUniforms.prints = { value: maps.prints }
  roadUniforms.printsFar = { value: maps.printsFar }
  roadUniforms.printWindow = { value: window }
  roadUniforms.printSize = {
    value: new T.V4(1 / near.cs, 1 / (near.half * 2), 0, near.cd),
  }
  let clock = -1
  let replayLog = null,
    active = book
  const chosen = [null]
  function read(log) {
    active = log
    near.source(log)
    far.source(log)
  }

  return {
    get log() {
      return active
    },
    near,
    far,
    sent: 0,
    /** Before a frame: show the tracks up to a tick around the rover at s. */
    update(cars, me, tick, review) {
      // Live solo owns a precise tick-indexed book. A public pose-only
      // playback has no such book, and a distant camera on a 201-car field
      // may leave the recorded neighbourhood. Never erase live strokes.
      const independent = review && (own || (cars.length > 31 && me !== 0))
      if (independent) {
        const from = review.samples
        replayLog ??= treadLog(track, { limit: 72000 })
        if (active !== replayLog || from || replayLog.count > 70000) {
          replayLog.snowfall = active.snowfall
          replayLog.clear()
          read(replayLog)
          if (from) for (const row of from) replayLog.sample(row.cars, Math.floor(row.at))
        }
        chosen[0] = cars[me]
        replayLog.sample(chosen, Math.floor(tick))
      } else if (active !== book) {
        read(book)
      }
      if (own && !independent) {
        // Online the clock may step back a little. The log only grows.
        clock = Math.max(clock + 1, Math.round(tick))
        own.sample(cars, clock)
        tick = clock
      }
      const car = cars[me] ?? cars[0]
      if (!car) return
      // Most of the window lies where the camera looks.
      const road = track.sample(car.s)
      const e = camera.matrixWorld.elements
      const along = -(e[8] * Math.sin(road.yaw) - e[10] * Math.cos(road.yaw))
      const size = near.rows * near.cs
      const back = along > -0.25 ? 4.5 : along < -0.45 ? size - 4.5 : size / 2
      near.show(car.s - back, tick)
      near.bands?.update()
      far.show(tick)
      const mod = (v, n) => v - n * Math.floor(v / n)
      window.x = mod(near.start, near.N)
      window.z = mod(near.start, near.rows)
      this.sent = upload(renderer, maps.prints, near, 4) + upload(renderer, maps.printsFar, far, 2)
    },
    reset() {
      own?.clear()
      clock = -1
    },
  }
}
