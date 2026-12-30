// Surfaces, tracks of wheels, spray, confetti.
// Called once, after the hooks in pack.mjs exist. It may add hooks and wrap old ones.
import { MUDS, SOILS, paving } from './paving.mjs'
import { prints } from './prints.mjs'
import { spray } from './spray.mjs'
import { treadLog } from './treads.mjs'

/** Width of the small copy of the clouds. */
const CLOUDS = 256

export function ground(host, pack) {
  const T = { ...host.T, Data: host.Data }
  let book = null // the tracks of the race that is simulated here
  let maps = null
  let me = 0
  let site = null // the stage that is shown

  // ---- tracks ----
  // The race writes its tracks itself, step by step, so they do not depend on
  // the frame rate. The replay reads the same book.
  const wrap = pack.wrap
  pack.wrap = (race, track, plan, alive, ...rest) => {
    const all = wrap(race, track, plan, alive, ...rest)
    if (!alive) return all
    const log = treadLog(track)
    book = { race: all, log }
    const step = all.step
    all.step = inputs => {
      const result = step(inputs)
      if (all.tick % 2 === 0) log.sample(all.cars, all.tick)
      return result
    }
    return all
  }
  /** Load the pictures of the soft ground that a circuit has. */
  function soil(stage) {
    const { track, roadUniforms, maps: all, pending, quality } = stage
    const on = new Set()
    for (const node of track.nodes)
      for (const d of [-0.8, -0.4, 0, 0.4, 0.8])
        on.add(track.sample(node.s, d * node.width).surface)
    const mud = MUDS[track.region] ?? MUDS[0]
    roadUniforms.soilTint = { value: new T.V3(...(SOILS[track.region] ?? SOILS[0])) }
    roadUniforms.mudDry = { value: new T.V3(...mud.slice(0, 3)) }
    roadUniforms.mudWet = { value: new T.V3(...mud.slice(3)) }
    const load = (slot, name) => {
      let texture
      const done = new Promise((resolve, reject) => {
        texture = new host.Loader().load(host.asset(`pack/${name}.webp`), ready, undefined, () =>
          reject(new Error('Cannot load the ground ' + name)),
        )
        function ready() {
          if (!quality) {
            // A weak phone takes a quarter of the picture.
            const small = document.createElement('canvas')
            small.width = small.height = 512
            small.getContext('2d').drawImage(texture.image, 0, 0, 512, 512)
            texture.image = small
          }
          resolve(texture)
        }
      })
      texture.flipY = false
      texture.wrapS = texture.wrapT = 1000
      texture.anisotropy = quality ? 4 : 2
      pending.push(done)
      all[slot] = texture
      roadUniforms[slot] = { value: texture }
    }
    const flat = slot => {
      const texture = new T.Data(new Uint8Array([128, 128, 128, 255]), 1, 1)
      texture.needsUpdate = true
      all[slot] = texture
      roadUniforms[slot] = { value: texture }
    }
    if (on.has(4) || on.has(5)) load('soilA', on.has(5) ? 'snow' : 'mud')
    else flat('soilA')
    if (on.has(3) || on.has(6)) load('soilB', on.has(6) ? 'ice' : 'sand')
    else flat('soilB')
  }
  pack.prints = stage => {
    const race = host.race()
    const log = race && !race.net && race.local?.actual === book?.race ? book.log : null
    const made = prints(T, stage, log)
    maps = made
    site = stage
    soil(stage)
    stage.resetTreads = () => made.reset()
    stage.recordTreads = (cars, time) => {
      const now = host.race()
      // The results show the last moment of the race. The rivals drive on in the book.
      const still = now?.results && host.screen() !== 'replay'
      made.update(cars, me, still ? now.race.tick : time * 120)
    }
  }
  // ---- what the wheels throw up ----
  /** The clouds that the road shader uses too, small, for the puddles. */
  let clouds = null
  function cloudAt(x, z, channel) {
    const image = site?.maps.noise?.image
    if (!clouds || clouds.image !== image) {
      if (!image?.width) return 0.5
      const small = document.createElement('canvas')
      small.width = small.height = CLOUDS
      const pen = small.getContext('2d', { willReadFrequently: true })
      pen.drawImage(image, 0, 0, CLOUDS, CLOUDS)
      clouds = {
        image,
        flip: site.maps.noise.flipY,
        data: pen.getImageData(0, 0, CLOUDS, CLOUDS).data,
      }
    }
    const wrap = v => ((Math.floor(v * CLOUDS) % CLOUDS) + CLOUDS) % CLOUDS
    const row = wrap(z)
    return (
      clouds.data[((clouds.flip ? CLOUDS - 1 - row : row) * CLOUDS + wrap(x)) * 4 + channel] / 255
    )
  }
  /** Depth of the water at a place in the mud, in millimetres. The same sum as in the road shader. */
  function puddle(x, z) {
    const u = x * 0.1667
    const v = z * 0.1667
    const high = (cloudAt(u, v, 0) * 0.62 + cloudAt(u, v, 1) * 0.38 - 0.5) * 74 + 15
    return -high + 10 * (site?.roadUniforms.aspect?.value.x ?? 0)
  }
  pack.spray = (scene, quality, camera) => {
    const { track, maps: all, sun, hemi } = site
    const soft = SOILS[track.region] ?? SOILS[0]
    const mud = MUDS[track.region] ?? MUDS[0]
    const water = [0.3, 0.36, 0.4]
    const half = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k)
    const paints = {
      ground:
        track.region === 3
          ? [0.9, 0.94, 1]
          : track.region === 1
            ? [0.66, 0.48, 0.29]
            : mud.slice(3).map(v => v * 1.5),
      mud: mud.slice(3).map(v => v * 1.4),
      snow: [0.9, 0.94, 1],
      water,
      mist: [0.7, 0.76, 0.8],
      dirty: half(water, mud.slice(3), 0.7),
      dust: half(soft, [1, 1, 1], 0.12),
      smoke: [0.62, 0.62, 0.63],
    }
    const tint = (c, k) => [c.r * k, c.g * k, c.b * k]
    return spray(T, scene, quality, camera, {
      cloud: all.noise,
      sun: site.style.sunDir,
      sky: tint(hemi.color, hemi.intensity * 0.42),
      light: tint(sun.color, sun.intensity * 0.3),
      paints,
      wet: puddle,
    })
  }
  pack.paving = stage => paving(stage.quality)
  const eye = pack.eye
  pack.eye = (camera, cars, index, ...rest) => {
    me = index
    return eye(camera, cars, index, ...rest)
  }

  pack.ground = {
    get maps() {
      return maps
    },
  }
}
