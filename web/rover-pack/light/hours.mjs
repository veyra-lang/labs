// The light of a circuit from picture to picture: time of day, weather, lamps.
// It reads the clock of the race and writes the lamps, colours and uniforms that
// the game made once. Nothing is created per frame.
import { AIRS, blank, clear, HOURS, hourOf, sunAt, through, towards, under } from './day.mjs'
import { skyEvent } from '../course/scenery/sky.mjs'
import { DOME } from './dome.mjs'
import { sky } from './sky.mjs'

const rgbOf = (c, k = 1) => [c.r * k, c.g * k, c.b * k]
const mix = (a, b, k) => a + (b - a) * k
const step = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

export function hours(host, pack, n, shared) {
  const { T } = host
  const { style, sun, hemi, scene, renderer } = n
  const id = n.track.id
  const moving = !!HOURS[id] && !n.track.sky
  const dome = n.root.getObjectByName('Ocean sky')
  const sea = n.root.getObjectByName('Open sea')
  const bulbs = n.root.getObjectByName('Lens scatter around bulbs')
  const colour = new T.Color()
  const hex = v => rgbOf(colour.setHex(v))
  shared.ltLampsOn.value = style.late ? 1 : 0
  shared.ltLampsAll.value = moving ? 0 : 1
  const night = { value: new T.V4() }
  const flashAt = { value: new T.V3(0, 0.4, -0.9) }
  const glowAt = { value: new T.V3().copy(style.sunDir) }
  if (dome) {
    Object.assign(dome.material.uniforms, { night, flashAt, glowAt })
    dome.material.fragmentShader = DOME
  }
  if (sea) {
    sea.material.uniforms.beamGlow = shared.beamGlow
    sea.material.fragmentShader = sea.material.fragmentShader
      .replace('void main(){', 'uniform vec3 beamGlow;\n  void main(){')
      .replace('sea+=vec3(1.7,.94,.46)*sun;', 'sea+=beamGlow*2.5*sun;')
      // Foam is as bright as the light of the hour, and shallow water is not all foam.
      .replace(
        'vec3 sea=mix(',
        `float lit=min(1.,.05+1.5*dot(sky,vec3(.3333)));
        foam*=1.-.8*smoothstep(.56,.72,depth);
        vec3 sea=mix(`,
      )
      .replace('vec3(.69,.78,.8),foam', 'vec3(.69,.78,.8)*lit,foam')
      .replace('vec3(.74,.82,.87)*', 'vec3(.74,.82,.87)*lit*')
  }
  if (bulbs) {
    bulbs.material.uniforms.ltLampsOn = shared.ltLampsOn
    bulbs.material.uniforms.ltLampsAll = shared.ltLampsAll
    bulbs.material.vertexShader = bulbs.material.vertexShader
      .replace('uniform float screen;', 'uniform float screen;\n' + SWITCH)
      .replace(
        'vTint=color*smoothstep(.3,5.,extent);',
        'vTint=color*smoothstep(.3,5.,extent)*ltSwitched(position);',
      )
  }
  // The light that the game chose for this circuit, in the same form as a moment of the day.
  const event = moving && dome ? skyEvent(id, n.track.length, dome, DOME) : null
  const late = style.late
  const usual = {
    ...blank(),
    zenith: hex(style.zenith),
    horizon: hex(style.horizon),
    beam: hex(style.sunColor),
    above: rgbOf(hemi.color),
    below: rgbOf(hemi.groundColor),
    sun: sun.intensity,
    sky: hemi.intensity,
    fog: 1,
    bright: late ? 0.72 : 1.04,
    flare: late ? 0.33 : 1,
    lamps:
      { blue: 0.9, dusk: 0.7, night: 1, aurora: 1, storm: 0.9 }[n.track.sky || style.time] ?? 0,
    // The dark skies that one can choose have a dome of their own with stars and moon.
    stars: !n.track.sky && style.time === 'blue' ? 0.35 : 0,
    exposure: 1,
    moon: 0,
    dir: [style.sunDir.x, style.sunDir.y, style.sunDir.z],
    glow: [style.sunDir.x, style.sunDir.y, style.sunDir.z],
    cover: dome?.material.uniforms.cover.value ?? 0,
  }
  if (n.track.sky === 'night' || n.track.sky === 'aurora') usual.flare = 0.05
  const side = Math.atan2(style.sunDir.x, -style.sunDir.z)
  const air = AIRS[style.time] ?? AIRS.clear
  const light = { ...blank(), glow: [0, 1, 0] }
  const street = n.roadUniforms.streetLights.value
  const density = scene.fog.density
  const kept = { exposure: renderer.toneMappingExposure }
  let maker = null
  let shown = -1
  let taken = null
  const soon = {}
  let since = 99

  function copy(from) {
    for (let i = 0; i < TRIPLES.length; i++)
      for (let q = 0; q < 3; q++) light[TRIPLES[i]][q] = from[TRIPLES[i]][q]
    for (let i = 0; i < NUMBERS.length; i++) light[NUMBERS[i]] = from[NUMBERS[i]]
  }
  function moment(seconds) {
    if (moving) {
      const race = host.race()
      const laps = race?.laps ?? n.track.laps ?? 3
      const still = race?.mode === 'trial' || race?.mode === 'test'
      const hour = hourOf(id, seconds, n.track.length, laps, still)
      clear(hour, light)
      towards(hour, side, light.dir)
      sunAt(hour, side, light.glow)
      light.cover = usual.cover
      through(light, air)
      light.sky *= 0.92
    } else copy(usual)
    const now = pack.weather?.now
    light.ceiling = 0
    if (now) under(light, now)
    event?.(seconds, light)
    return now
  }
  const set = (value, c, k = 1) =>
    value.isVector3
      ? value.set(c[0] * k, c[1] * k, c[2] * k)
      : value.setRGB(c[0] * k, c[1] * k, c[2] * k)
  const between = [0, 0, 0]

  const luma = c => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722
  const meanOf = () =>
    (0.73 * luma(light.horizon) + 0.54 * luma(light.zenith)) * light.bright + 0.004
  /**
   * How strongly the picture of the sky lights things. A true night sky is so dark
   * that black tires would vanish, so the mean brightness is held up a little.
   */
  function share() {
    const now = meanOf()
    const want = 0.46 + (style.snow ? 0.22 : 0.38) * step(0.05, 0.6, now)
    // The picture may be a few seconds old. Its light follows the sky of this moment.
    return Math.max(0.3, Math.min(3.4, want / now)) * Math.max(0.5, Math.min(2, now / taken.mean))
  }
  /** Reflections and soft light from the sky as it is now; `slow`: over several frames. */
  function picture(slow = false) {
    if (!dome?.parent || !renderer?.isWebGLRenderer) return
    maker ??= sky(T, host.light3d.Room, renderer)
    const land = colour.setRGB(
      light.below[0] * light.sky * 0.3,
      light.below[1] * light.sky * 0.3,
      light.below[2] * light.sky * 0.3,
    )
    soon.level = level()
    soon.mean = meanOf()
    soon.red = light.horizon[0] / (light.horizon[2] + 0.02)
    if (slow && maker.plan(dome, land)) return
    scene.environment = maker.take(dome, land)
    taken = { ...soon }
  }
  /** The next part of a picture that is being made. */
  function more() {
    const made = maker?.busy ? maker.step() : null
    if (!made) return
    scene.environment = made
    Object.assign(taken, soon)
  }
  function level() {
    const { horizon: h, zenith, bright } = light
    return (h[0] + h[1] + h[2] + zenith[1]) * bright + 0.01
  }
  const deep = moving
    ? hex(style.snow ? 0x2a5778 : 0x146579)
    : sea && rgbOf(sea.material.uniforms.deep.value)
  copy(usual)
  const plain = level()

  return {
    light,
    moving,
    always: false,
    side,
    /** 0..1: headlights are on in the dark, in fog, in storms, in heavy snow and dust. */
    get heads() {
      const now = pack.weather?.now
      let on = (light.lamps - 0.12) * 2.6
      if (now)
        on = Math.max(
          on,
          now.fogbank * 1.6,
          now.dust * 1.3,
          now.snowfall * 0.9,
          (now.cover * now.gloom - 0.3) * 2.4,
        )
      return Math.max(0, Math.min(1, on))
    },
    /** 0..1: 1 is night. By day lamps are seen, but they hardly light anything. */
    get dark() {
      return 1 - step(0.15, 1.3, level())
    },
    /** 0..1: how much floats in the air and shows the beam of a lamp. */
    get mist() {
      const now = pack.weather?.now
      const air = now ? now.fogbank + 0.7 * now.dust + 0.45 * now.snowfall + 0.35 * now.rain : 0
      const calm = n.quality ? 0.09 : 0
      // By day a beam in the fog is only a hint.
      return Math.min(1, air + calm) * (0.2 + 0.8 * this.dark)
    },
    /** Called by the stage before it draws. */
    apply(seconds) {
      const now = moment(seconds)
      if (!moving && !now && shown >= 0) return
      const dt = Math.abs(seconds - shown)
      shown = seconds
      set(style.sunDir, light.dir)
      set(glowAt.value, light.glow)
      const flash = now?.flash ? now.flash * (host.settings().reduced ? 0.35 : 1) : 0
      set(sun.color, light.beam)
      sun.intensity = light.sun
      // During a flash the bolt is the sun of the scene: it throws the shadows.
      if (flash > 0.02 && now.sun < 0.5) {
        set(style.sunDir, now.flashAt)
        set(flashAt.value, now.flashAt)
        sun.color.setRGB(0.66, 0.79, 1)
        sun.intensity = light.sun + flash * 5.5
      }
      set(hemi.color, light.above)
      set(hemi.groundColor, light.below)
      hemi.intensity = light.sky * (1 + flash * 1.5)
      for (let q = 0; q < 3; q++)
        between[q] = mix(light.horizon[q], light.zenith[q], 0.43) * (moving ? light.bright : 1)
      if (now) for (let q = 0; q < 3; q++) now.fog.color[q] = between[q]
      set(scene.fog.color, between)
      set(scene.background, between)
      if (moving) scene.fog.density *= (light.fog * 0.86) / density
      if (now) {
        scene.fog.density += now.fog.density
        scene.fog.floor = now.fog.floor
        scene.fog.bank = now.fog.bank
      }
      if (dome) {
        const u = dome.material.uniforms
        set(u.zenith.value, light.zenith, 1.2)
        set(u.horizon.value, light.horizon, 1.32)
        set(u.flare.value, light.beam, light.flare)
        u.brightness.value = light.bright
        u.cover.value = light.cover
        night.value.set(light.stars, light.moon, light.ceiling, flash)
      }
      const own = moving ? light.bright : 1
      if (sea) {
        const u = sea.material.uniforms
        set(u.sky.value, light.horizon, own)
        const part = moving ? mix(0.05, 1, step(0.1, 2.4, level())) : Math.min(1, level() / plain)
        set(u.deep.value, deep, part)
      }
      set(n.roadUniforms.lightSky.value, light.horizon, own)
      // How strongly the sun or the moon glitters in water.
      const glitter = Math.min(1, light.sun / 3) * 0.72
      set(shared.beamGlow.value, light.beam, glitter)
      set(shared.moonFill.value, MOON, this.dark)
      if (moving || now) {
        shared.ltLampsOn.value = light.lamps
        n.roadUniforms.streetLights.value = street * step(0.1, 0.8, moving ? light.lamps : 1)
      }
      shared.ltLampHigh.value.z = this.always ? 1 : light.lamps
      renderer.toneMappingExposure = kept.exposure * light.exposure
      // The picture for reflections is taken again when the light has changed enough.
      since += dt > 1 ? 99 : dt
      const change = taken
        ? Math.abs(Math.log(level() / taken.level)) +
          0.5 * Math.abs(Math.log(light.horizon[0] / (light.horizon[2] + 0.02) / taken.red))
        : 0
      if (taken && change > (n.quality ? 0.09 : 0.22) && since > (n.quality ? 5 : 12)) {
        since = 0
        // A jump in time, as in a replay, needs the picture at once.
        picture(dt < 1)
      } else more()
      if (taken) scene.environmentIntensity = share()
    },
    picture,
    dispose() {
      maker?.dispose()
      maker = null
      taken = null
      renderer.toneMappingExposure = kept.exposure
    },
  }
}
// Light of a clear night on the road, added to what the sky gives.
const MOON = [0.18, 0.225, 0.34]
const TRIPLES = ['zenith', 'horizon', 'beam', 'above', 'below', 'dir', 'glow']
const NUMBERS = [
  ...['sun', 'sky', 'fog', 'bright', 'flare', 'lamps', 'stars'],
  ...['exposure', 'moon', 'cover', 'ceiling'],
]

/** Lamps go on one after another, each at its own moment of the dusk. */
export const SWITCH = `
uniform float ltLampsOn;
uniform float ltLampsAll;
float ltSwitched(vec3 at){
  vec2 cell=floor(at.xz*.37+.5);
  float own=fract(sin(dot(cell,vec2(12.9898,78.233)))*43758.5453);
  float t=clamp((ltLampsOn*1.12-own)*14.,0.,1.);
  // A tube flickers for a moment before it burns.
  t*=1.-.55*step(.12,t)*step(t,.5)*step(.5,fract(t*23.));
  return max(ltLampsAll,t);
}
`
