// Surfaces, tracks of wheels, spray, confetti.
// Called once, after the hooks in pack.mjs exist. It may add hooks and wrap old ones.
import { earth, paving } from './paving.mjs'
import { confetti } from './paper.mjs'
import { pipe } from './pipe.mjs'
import { fitStrip, prints } from './prints.mjs'
import { RAISE, bank, winter } from './snow.mjs'
import { bedOf, snowField, snowy, thawOf } from './snowfield.mjs'
import { spray } from './spray.mjs'
import { hubAhead, hubRight, treadLog } from './treads.mjs'
import { float, levelAt } from './water.mjs'

/** Width of the small copy of the clouds. */
const CLOUDS = 256

export function ground(host, pack) {
  const T = { ...host.T, Data: host.Data }
  pipe(host, pack)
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
    const step = all.step
    if (!alive) {
      // The replay goes on behind the results: there it writes the book further.
      const mine = book
      all.step = inputs => {
        const result = step(inputs)
        const now = host.race()
        if (mine && now?.results && now.local?.actual === mine.race && all.tick % 2 === 0)
          if (all.tick > (mine.end ??= mine.race.tick))
            mine.log.sample(all.cars, (mine.end = all.tick))
        return result
      }
      return all
    }
    const log = treadLog(track)
    book = { race: all, log }
    all.step = inputs => {
      const result = step(inputs)
      if (all.tick % 2 === 0) log.sample(all.cars, all.tick)
      return result
    }
    return all
  }
  // ---- snow ----
  const fields = new WeakMap()
  /** How deep the snow lies on a circuit, or null. */
  function snowOf(track) {
    if (!fields.has(track)) fields.set(track, snowy(track) ? snowField(track) : null)
    return fields.get(track)
  }
  function snowUniforms(stage) {
    const { track, roadUniforms, maps: all } = stage
    const field = snowOf(track)
    if (!field) return
    const picture = new T.Data(field.data, field.cols, field.rows, 1023, 1009)
    picture.magFilter = picture.minFilter = 1006
    picture.wrapT = 1000
    picture.needsUpdate = true
    fitStrip(picture, stage.renderer.capabilities?.maxTextureSize ?? 8192)
    all.snowDepth = picture
    roadUniforms.snowDepth = { value: picture }
    roadUniforms.snowLength = { value: track.length }
    roadUniforms.snowBed = { value: bedOf(track) }
    roadUniforms.snowThaw = { value: field.thaw }
    roadUniforms.snowTown = { value: field.town }
    roadUniforms.snowFresh = { value: 0 }
    roadUniforms.packedSnow = { value: field.groomed }
    roadUniforms.snowSheet = roadUniforms.soilA
  }
  /** The game has drawn furrows in the height of snow and mud. Only rovers make ruts here. */
  const furrow = (track, s, d) =>
    0.016 * Math.cos((d + 0.141 * Math.sin(0.52 * s + track.id)) * 13.37)
  const furrows = new WeakMap()
  function furrowed(track) {
    if (!furrows.has(track)) {
      let yes = 0
      let no = 0
      for (let k = 0; k < track.nodes.length; k += 7) {
        const { s } = track.nodes[k]
        const mid = -0.141 * Math.sin(0.52 * s + track.id)
        const y = [-0.235, 0, 0.235].map(d => track.sample(s, mid + d))
        if (!y.every(p => p.surface === 4 || p.surface === 5)) continue
        if ((y[0].y + y[2].y) / 2 - y[1].y > 0.018) yes++
        else no++
      }
      furrows.set(track, yes > no)
    }
    return furrows.get(track)
  }
  /** A point of the road as it is drawn. */
  pack.lay = (track, s, d) => {
    const at = track.sample(s, d)
    if ((at.surface === 4 || at.surface === 5) && furrowed(track)) at.y += furrow(track, s, d)
    return at
  }
  pack.bank = (stage, grid, side, land, colour) =>
    bank(T, stage, grid, side, land, colour, snowOf(stage.track))
  /** The parts of the two big shaders: the road, and everything that is built. */
  pack.shader = (stage, shader, road) => {
    if (road) {
      if (snowOf(stage.track)) {
        shader.vertexShader =
          RAISE.pars +
          shader.vertexShader.replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>' + RAISE.body,
          )
      }
      return { more: '', ...pack.paving(stage) }
    }
    if (!stage.style.snow) return { pars: '', more: '', light: '' }
    shader.uniforms.snowSheet = stage.roadUniforms.soilA
    shader.uniforms.solar = stage.roadUniforms.solar
    shader.uniforms.streetLights = stage.roadUniforms.streetLights
    shader.uniforms.snowThaw = { value: thawOf(stage.track) }
    return winter(stage.quality)
  }
  pack.shaderKind = (stage, road) =>
    `${road && pack.perf?.ultra ? 3 : stage.quality}${(road ? snowOf(stage.track) : stage.style.snow) ? '-snow' : ''}${road ? '-' + pack.pipeKind(stage.track) : ''}`
  /** Load the pictures of the soft ground that a circuit has. */
  function soil(stage) {
    const { track, roadUniforms, maps: all, pending, quality } = stage
    const on = new Set()
    for (const node of track.nodes)
      for (const d of [-0.8, -0.4, 0, 0.4, 0.8])
        on.add(track.sample(node.s, d * node.width).surface)
    const { soil: soft, mud } = earth(track)
    roadUniforms.soilTint = { value: new T.V3(...soft) }
    roadUniforms.mudDry = { value: new T.V3(...mud.slice(0, 3)) }
    roadUniforms.mudWet = { value: new T.V3(...mud.slice(3)) }
    const load = (slot, name) => {
      let texture
      const done = new Promise((resolve, reject) => {
        texture = new host.Loader().load(host.asset(`pack/${name}.webp`), ready, undefined, () =>
          reject(new Error('Cannot load the ground ' + name)),
        )
        function ready() {
          if (!quality && texture.image.width > 512) {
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
      texture.anisotropy = quality ? (pack.perf?.budget?.filter ?? 4) : 2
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
    const cold = on.has(5) || stage.style?.snow
    if (on.has(4) || cold) load('soilA', cold ? 'snow' : 'mud')
    else flat('soilA')
    if (on.has(3) || on.has(6)) load('soilB', on.has(6) ? 'ice' : 'sand')
    else flat('soilB')
  }
  pack.prints = stage => {
    const race = host.race()
    const log =
      race && !race.net && !race.record && race.local?.actual === book?.race ? book.log : null
    const made = prints(T, stage, log, pack.perf?.full, !!snowOf(stage.track))
    maps = made
    site = stage
    soil(stage)
    snowUniforms(stage)
    stage.resetTreads = () => made.reset()
    stage.recordTreads = (cars, time) => {
      const now = host.race()
      // The results show the last moment of the race. The rivals drive on in the book.
      weather(made.log, stage)
      const still = now?.results && now.net && host.screen() !== 'replay'
      made.update(cars, me, still ? now.race.tick : time * 120, pack.ground.review)
    }
  }
  // ---- snow that falls during the race ----
  let known = null
  /** Fresh snow lies on the road and fills the tracks. The weather tells how much fell. */
  function weather(log, stage) {
    const sky = pack.weather?.race ?? null
    if (sky !== known || (sky && !log.snowfall)) {
      known = sky
      const list = [] // metres at every second
      log.snowfall = sky?.levels
        ? tick => {
            const s = Math.max(0, tick / 120)
            const k = Math.floor(s)
            while (list.length < k + 2) list.push(sky.levels(list.length)[5] * 0.0275)
            return list[k] + (list[k + 1] - list[k]) * (s - k)
          }
        : null
    }
    const { snowFresh } = stage.roadUniforms
    if (snowFresh) snowFresh.value = 0.025 * (pack.weather?.now?.snow ?? 0)
  }

  // ---- what the wheels throw up ----
  const tint = (c, k) => [c.r * k, c.g * k, c.b * k]
  let glow = null // sky and sun of the stage
  let dust = null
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
    const { sunDir } = site.style
    const { soil: soft, mud } = earth(track)
    const water = [0.3, 0.36, 0.4]
    const half = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k)
    const paints = {
      sand: [0.66, 0.48, 0.29],
      mud: mud.slice(3).map(v => v * 1.4),
      snow: [0.9, 0.94, 1],
      water,
      mist: [0.7, 0.76, 0.8],
      dirty: half(water, mud.slice(3), 0.93),
      dust: half(soft, [1, 1, 1], 0.12),
      smoke: [0.62, 0.62, 0.63],
    }
    glow = {
      sky: tint(hemi.color, hemi.intensity * 0.42),
      light: tint(sun.color, sun.intensity * 0.3),
    }
    const field = snowOf(track)
    let road = null
    let seen = null
    const spot = { s: 0, d: 0 }
    /** The place of a wheel on the road. */
    const put = (car, w) => {
      if (car !== seen || w === 0) road = track.sample(car.s)
      seen = car
      const turn = car.yaw - road.yaw
      const x = hubRight(car.wheels[w], w)
      const z = hubAhead(car.wheels[w], w)
      spot.s = car.s + z * Math.cos(turn) - x * Math.sin(turn)
      spot.d = car.d + x * Math.cos(turn) + z * Math.sin(turn)
    }
    dust = spray(T, scene, quality, camera, {
      cloud: all.noise,
      sun: sunDir,
      ...glow,
      paints,
      seconds: () => pack.perf?.crowd?.time,
      wet: puddle,
      deep: field && ((car, w) => (put(car, w), field.at(spot.s, spot.d))),
      // How far a wheel is in the snow bank beside the road, 0 to 1.
      bank:
        site.style.snow &&
        ((car, w) => {
          put(car, w)
          const inside = (Math.abs(spot.d) - road.width + 0.17) / 0.17
          if (inside <= 0 || site.verge(spot.s, Math.sign(spot.d)) !== 'snow') return 0
          return Math.min(1, inside)
        }),
    })
    return dust
  }

  // A paused seek has dt=0, but it still has real wheel contacts leading
  // into that pose. The ordinary weather pass handles live simulation only.
  pack.reviewSpray = spray => {
    const shot = pack.ground.review
    if (!shot) return false
    spray.review(shot)
    return true
  }

  // ---- paper at the finish ----
  /** How high the ground beside the road lies above its edge. */
  const VERGE = { snow: 0.2, planter: 0.25, glass: 0.25, wall: 0.4, dock: 0.34, quay: -1, rail: -1 }
  let paper = null
  const { mount, unmount, resetStage, effects } = pack
  pack.mount = stage => {
    mount(stage)
    paper?.dispose()
    // The first line of a circuit is the last one of a race.
    paper = confetti(T, site, {
      ...glow,
      rgb: text => {
        const c = new T.Color(text)
        return [c.r, c.g, c.b]
      },
      puff: (from, aim) => dust?.gas(from, aim),
      height: (x, z, s, d, at) => at.y + (VERGE[site.verge(s, Math.sign(d))] ?? 0),
    })
    if (stage.fx) stage.fx.confetti = () => {}
  }
  pack.unmount = () => {
    paper?.dispose()
    paper = null
    unmount()
  }
  pack.resetStage = () => {
    paper?.reset()
    resetStage()
  }
  pack.effects = (cars, index, time, dt) => {
    effects(cars, index, time, dt)
    paper?.update(cars, index, time, dt)
    if (site?.water) float(site, cars)
  }
  pack.paving = stage =>
    paving(pack.perf?.ultra ? 3 : stage.quality, !!snowOf(stage.track), pack.pipeKind(stage.track))
  const eye = pack.eye
  pack.eye = (camera, cars, index, ...rest) => {
    me = index
    return eye(camera, cars, index, ...rest)
  }

  /** Height of still water at a place along the road, for the mirror. */
  pack.stillWater = s => levelAt(site?.track ?? {}, s, site?.water?.uniforms.rise.value)
  pack.ground = {
    review: null,
    get spray() {
      return dust
    },
    /** Metres of snow on the road at a place of the shown circuit. */
    snow: (s, d) => (site && snowOf(site.track)?.at(s, d)) || 0,
    get maps() {
      return maps
    },
  }
}
