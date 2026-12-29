import { icosahedron } from '../../packages/engine/render/index.mjs'
import { sprayPattern, puffCount } from './blast-light.mjs'
import { instantiate } from '../../src/index.mjs'

// A software GL implementation expands every instance to triangles on the
// CPU. Veyra can reject hidden faces and clip whole cubes before expansion.
export function softwareDriver(renderer) {
  const gl = renderer.getContext()
  const ext = gl.getExtension('WEBGL_debug_renderer_info')
  const name = gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)
  return /swiftshader|llvmpipe|softpipe|swrast|software|basic render driver|lavapipe/i.test(name)
}

function rgba(hex) {
  const c = parseInt(hex.slice(1), 16)
  return 0xff000000 | ((c & 255) << 16) | (c & 0xff00) | ((c >>> 16) & 255)
}

export function submitPaths(raster, stream, paths, n, uploaded) {
  const batch = stream.length / 2
  // Most worlds fit one batch. Retain the immutable prefix on that
  // path. For large creations stream every batch into the same depth
  // buffer, including the last partial batch.
  if (n <= batch) {
    if (n > uploaded) stream.set(paths.subarray(uploaded * 2, n * 2), uploaded * 2)
    raster.flying(n)
    return n
  } else {
    for (let base = 0; base < n; base += batch) {
      const end = Math.min(n, base + batch)
      stream.set(paths.subarray(base * 2, end * 2))
      raster.flying(end - base)
    }
    return 0
  }
}

export function rasterScene(app, colors, sky, reduce) {
  const { a, e } = app
  const { arrays: b, exports: raster } = instantiate(
    Uint8Array.from(atob(__BLAST_RASTER__), c => c.charCodeAt(0)),
  )
  b.paint.set(colors.map(rgba))
  const puff = icosahedron(1, 0)
  b.puff.set(puff.attributes.position.array)
  const normals = puff.attributes.normal
  for (let i = 0; i < 20; i++)
    b.tone[i] = 0.94 + 0.14 * normals.getY(3 * i) + 0.1 * normals.getX(3 * i)
  puff.dispose()
  b.spray.set(sprayPattern())
  const canvas = document.createElement('canvas')
  canvas.id = 'blast-picture'
  canvas.setAttribute('aria-hidden', 'true')
  app.c.after(canvas)
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true })
  const backdrop = document.createElement('canvas')
  const background = backdrop.getContext('2d', { alpha: false, willReadFrequently: true })
  let image, skyPixels, skyX, seen, first, uploaded
  function size(w, h, pixels) {
    const ratio = Math.min(
      app.ratio,
      2048 / Math.max(w, h),
      Math.sqrt(Math.min(b.picture.length, pixels) / (w * h)),
    )
    const width = Math.max(1, Math.floor(w * ratio))
    const height = Math.max(1, Math.floor(h * ratio))
    if (image && canvas.width === width && canvas.height === height) return
    canvas.width = backdrop.width = width
    canvas.height = backdrop.height = height
    image = new ImageData(
      new Uint8ClampedArray(b.picture.buffer, b.picture.byteOffset, 4 * width * height),
      width,
      height,
    )
    skyX = NaN
  }
  function backdropForCamera() {
    if (skyX !== sky.offset.x) {
      const { width: w, height: h } = canvas
      const { width: sw, height: sh } = sky.image
      skyX = sky.offset.x
      background.drawImage(
        sky.image,
        skyX * sw,
        (1 - sky.offset.y - sky.repeat.y) * sh,
        sw * sky.repeat.x,
        sh * sky.repeat.y,
        0,
        0,
        w,
        h,
      )
      skyPixels = new Int32Array(background.getImageData(0, 0, w, h).data.buffer)
    }
    b.picture.set(skyPixels)
  }
  function ground() {
    const n = e.crustCount.value
    b.faces.set(a.crust.subarray(0, n))
    b.peaks.set(a.skyline)
    if (!raster.ground(n, e.crustStep.value)) throw Error('Invalid island geometry')
  }
  function reset() {
    canvas.hidden = false
    seen = false
    first = true
    uploaded = 0
    raster.ground(0, 1)
  }
  function lights(age, world) {
    if (world) {
      let offset = 0
      for (let i = 0; i < e.pockets.value; i++) {
        const t = age - a['pocket.trigger'][i] / 96
        if (t < 0 || t > 0.73) continue
        raster.smoke(a['pocket.x'][i], a['pocket.y'][i], a['pocket.z'][i], t, offset)
        offset += puffCount
      }
      if (age < 0) raster.charge(e.blastX.value, e.blastY.value, e.blastZ.value, -age, 0, reduce)
    } else {
      if (e.pulseAge.value < 0.73)
        raster.smoke(e.pulseX.value, e.pulseY.value, e.pulseZ.value, e.pulseAge.value, 0)
      for (let i = 0; i < e.fuses.value; i++)
        raster.charge(
          a['charge.x'][i],
          a['charge.y'][i],
          a['charge.z'][i],
          a['charge.time'][i],
          a['charge.hot'][i],
          reduce,
        )
    }
  }
  function draw(camera, centre, target) {
    camera.updateMatrixWorld()
    b.matrix.set(camera.matrixWorldInverse.elements)
    const { width, height } = canvas
    const focus = height * camera.projectionMatrix.elements[5] * 0.5
    const { x, y, z } = camera.position
    if (!raster.camera(width, height, focus, x, y, z)) throw Error('Invalid island camera')
    const wave = e.blastRadius.value
    const age = e.blastAge.value
    if (e.waveReady.value && !seen) {
      b.ticks.set(a.departure)
      seen = true
    }
    backdropForCamera()
    raster.begin()
    if (wave < 0 || e.blastActive.value) {
      const chosen = target.x < 0 ? -1 : target.x | (target.y << 8) | (target.z << 16)
      const glow = reduce ? 0 : Math.max(0, 1 - e.pulseAge.value * 6.4)
      raster.terrain(seen ? wave : -1, chosen, centre.x, centre.y, centre.z, glow)
    }
    if (e.airborne.value) {
      b.rock.set(a.fragment.subarray(0, e.airborne.value * 8))
      raster.rubble(e.airborne.value)
    }
    if (first || e.moving.value) {
      first = false
      raster.age(age)
      const n = e.moving.value ? e.birthCount.value : 0
      uploaded = submitPaths(raster, b.stream, a._seq_paths_data, n, uploaded)
    }
    lights(age, wave >= 0)
    ctx.putImageData(image, 0, 0)
  }
  return {
    size,
    reset,
    ground,
    draw,
    canvas,
    backend: 'raster',
    get softwareBytes() {
      return raster.memory.buffer.byteLength
    },
    get calls() {
      return 1
    },
    get submitted() {
      return raster.submitted.value
    },
    hide() {
      canvas.hidden = true
    },
    dispose() {
      canvas.remove()
    },
  }
}
