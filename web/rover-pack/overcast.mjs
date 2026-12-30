// The light of the weather: clouds over the sky, a weaker sun, fog, lightning.
// It changes what the game made for the circuit and gives it back at the end.
// If the area light does this itself it sets pack.light.weather = true.
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const mix = (a, b, k) => a + (b - a) * k

// Colours in linear light: [zenith, horizon, light from the sky, light from the ground].
const CEILING = {
  rain: [
    [0.13, 0.165, 0.205],
    [0.4, 0.45, 0.49],
    [0.6, 0.68, 0.76],
    [0.24, 0.24, 0.22],
  ],
  storm: [
    [0.028, 0.038, 0.055],
    [0.125, 0.155, 0.18],
    [0.36, 0.45, 0.56],
    [0.12, 0.125, 0.12],
  ],
  snow: [
    [0.34, 0.4, 0.48],
    [0.68, 0.74, 0.8],
    [0.8, 0.88, 0.98],
    [0.52, 0.56, 0.6],
  ],
  fog: [
    [0.42, 0.47, 0.52],
    [0.62, 0.66, 0.69],
    [0.78, 0.84, 0.9],
    [0.36, 0.36, 0.34],
  ],
  dust: [
    [0.29, 0.155, 0.055],
    [0.51, 0.29, 0.105],
    [0.86, 0.56, 0.28],
    [0.4, 0.24, 0.11],
  ],
}

const NAMES = ['storm', 'rain', 'snow', 'fog', 'dust']
const LAYERS = ['zenith', 'horizon', 'above', 'below']
const shares = new Float64Array(5)
/** The mean colour of a moment. `now` is pack.weather.now. */
export function ceilingOf(now, out = {}) {
  shares[0] = now.rain * now.gloom * 1.4
  shares[1] = now.rain * (1.1 - now.gloom) + now.cover * 0.12 + 0.001
  shares[2] = now.snowfall * 1.4
  shares[3] = now.fogbank * 0.9
  shares[4] = now.dust * 3
  let sum = 0
  for (let p = 0; p < 5; p++) sum += shares[p]
  for (let k = 0; k < 4; k++) {
    const c = (out[LAYERS[k]] ??= [0, 0, 0])
    for (let q = 0; q < 3; q++) {
      c[q] = 0
      for (let p = 0; p < 5; p++) c[q] += (CEILING[NAMES[p]][k][q] * shares[p]) / sum
    }
  }
  return out
}

const light = c => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722

export function overcast(T, { scene, site, sun, hemi }) {
  const dome = site.root.getObjectByName('Ocean sky')
  const sea = site.root.getObjectByName('Open sea')
  const sky = dome.material.uniforms
  const water = sea?.material.uniforms
  const late = site.style.late
  // Night stays night under clouds.
  const read = v => (v.isVector3 ? [v.x, v.y, v.z] : [v.r, v.g, v.b])
  const was = {
    zenith: read(sky.zenith.value),
    horizon: read(sky.horizon.value),
    flare: read(sky.flare.value),
    cover: sky.cover.value,
    fog: read(scene.fog.color),
    back: read(scene.background),
    env: scene.environmentIntensity,
    sun: sun.intensity,
    sunColor: read(sun.color),
    sunDir: site.style.sunDir.clone(),
    hemi: hemi.intensity,
    above: read(hemi.color),
    below: read(hemi.groundColor),
    pool: read(site.roadUniforms.lightSky.value),
    sea: water && read(water.sky.value),
    deep: water && read(water.deep.value),
  }
  const night = late ? clamp(light(was.horizon) / 0.42, 0.16, 1) : 1
  // The clouds of the game drift by a hair. A storm needs more.
  const drift = { value: 0 }
  sky.seconds = drift
  const dark = { value: 0 }
  const flash = { value: 0 }
  const flashAt = { value: new T.V3(0, 0.4, -0.9) }
  Object.assign(sky, { skyGloom: dark, skyFlash: flash, skyFlashAt: flashAt })
  const swap = (a, b) => {
    const f = dome.material.fragmentShader
    if (f.includes(a)) dome.material.fragmentShader = f.replace(a, () => b)
  }
  swap(
    'void main(){',
    'uniform float skyGloom; uniform float skyFlash; uniform vec3 skyFlashAt;\n  void main(){',
  )
  // Under a closed ceiling one sees the bellies of the clouds, dark and torn.
  swap(
    'sky=mix(sky,vapor,amount*.79);',
    `float belly=smoothstep(.22,.74,base*.62+a.g*.46);
    vapor=mix(vapor,horizon*mix(.42,1.12,belly),min(1.,skyGloom*1.6));
    vapor=mix(vapor,zenith*1.15,smoothstep(.1,.9,h)*skyGloom*.55);
    sky=mix(sky,vapor,amount*mix(.79,1.,skyGloom));
    if(skyFlash>.002){
      float near=max(0.,dot(ray,skyFlashAt));
      sky+=skyFlash*vec3(.62,.74,1.)*(.10+1.7*pow(near,10.)*(.35+billow))*smoothstep(-.02,.2,ray.y);
    }`,
  )
  const set = (value, c, k = 1) =>
    value.isVector3
      ? value.set(c[0] * k, c[1] * k, c[2] * k)
      : value.setRGB(c[0] * k, c[1] * k, c[2] * k)
  const tone = {}
  const out = [0, 0, 0]
  const blend = (value, a, b, k, power = 1) => {
    for (let q = 0; q < 3; q++) out[q] = mix(a[q], b[q] * power, k)
    set(value, out)
  }

  return {
    was,
    /** Call after the stage set its own fog and before it draws. */
    apply(now, dt, calm) {
      drift.value += dt * (1 + 34 * (now.gale + 0.25 * now.cover))
      const k = Math.max(now.cover, now.dust, now.fogbank * 0.8)
      ceilingOf(now, tone)
      dark.value = clamp(now.cover * (0.35 + 0.65 * now.gloom))
      sky.cover.value = mix(was.cover, 0.46, k)
      blend(sky.zenith.value, was.zenith, tone.zenith, k, night)
      blend(sky.horizon.value, was.horizon, tone.horizon, k * 0.94, night)
      set(sky.flare.value, was.flare, now.sun ** 2)
      // Fog takes the colour of the sky at the horizon.
      const fog = now.fog.color
      for (let q = 0; q < 3; q++) fog[q] = mix(was.fog[q], tone.horizon[q] * 0.8 * night, k)
      set(scene.fog.color, fog)
      set(scene.background, fog)
      scene.fog.density += now.fog.density
      scene.fog.floor = now.fog.floor
      scene.fog.bank = now.fog.bank
      const f = now.flash * (calm ? 0.35 : 1)
      flash.value = f
      set(flashAt.value, now.flashAt)
      // During a flash the bolt is the sun of the scene: it throws the shadows.
      if (f > 0.02 && now.sun < 0.5) {
        set(site.style.sunDir, now.flashAt)
        sun.color.setRGB(0.66, 0.79, 1)
        sun.intensity = was.sun * now.sun + f * 5.5
      } else {
        site.style.sunDir.copy(was.sunDir)
        set(sun.color, was.sunColor)
        sun.intensity = was.sun * now.sun
      }
      const h = was.hemi * mix(1, late ? 0.92 : 1.16 - 0.5 * now.gloom, k)
      hemi.intensity = h * (1 + f * 1.5)
      blend(hemi.color, was.above, tone.above, k * 0.85, late ? Math.sqrt(night) : 1)
      blend(hemi.groundColor, was.below, tone.below, k * 0.6, late ? Math.sqrt(night) : 1)
      scene.environmentIntensity = was.env * mix(1, 1.05 - 0.4 * now.gloom, k)
      blend(site.roadUniforms.lightSky.value, was.pool, tone.horizon, k, night)
      if (water) {
        blend(water.sky.value, was.sea, tone.horizon, k, night)
        blend(water.deep.value, was.deep, tone.zenith, k * 0.6, night * 0.45)
      }
    },
    /** Light and colours that the game does not restore itself. */
    restore() {
      site.style.sunDir.copy(was.sunDir)
      hemi.intensity = was.hemi
    },
  }
}
