import * as R from '../render/index.mjs'
import { parts } from './parts.mjs'
const tau = Math.PI * 2
const moods = {
  morning: {
    high: 0x228cc2,
    low: 0xffefd6,
    mist: 0xb9dbdc,
    shade: 0xc79387,
    ambient: 0xfffcf8,
    sun: 0xffffce,
    fill: 2.05,
    direct: 2.33,
  },
  dusk: {
    high: 0x86679e,
    low: 0xffb875,
    mist: 0xf3b599,
    shade: 0x9f6b8c,
    ambient: 0xfcdeef,
    sun: 0xffbe7a,
    fill: 1.68,
    direct: 2.42,
  },
  midnight: {
    high: 0x283166,
    low: 0x998ccf,
    mist: 0x8e8ec3,
    shade: 0x9e69a9,
    ambient: 0xb0ccff,
    sun: 0xc2dcff,
    fill: 1.21,
    direct: 1.3,
  },
}
function ridge(rand, layer, colors) {
  const positions = [],
    tint = []
  const n = layer === 0 ? 96 : 138,
    dist = 41 + layer * 30
  const peaks = []
  for (let i = 0; i < n; i++) {
    const a = (tau * i) / n
    const wave =
      0.56 +
      0.121 * Math.sin(a * 7 + layer) +
      0.13 * Math.sin(a * 9 + 1.314) +
      0.071 * Math.sin(a * 20.8)
    const h = dist * (0.012 + 0.155 * wave + 0.086 * (rand() - 0.47)) + (layer - 1) * 3.2 - 2.65
    const r = dist * (0.74 + 0.34 * rand())
    const spot = (f, y, g = 0) => [Math.sin(a + g) * r * f, y, Math.cos(a + g) * r * f]
    peaks.push([
      spot(0.61, -21),
      spot(0.815, h * 0.47, -0.073),
      spot(0.91, h * (0.689 + 0.16 * rand())),
      spot(1, h, 0.021),
    ])
  }
  const palette = colors.map(c => new R.RGB(c))
  const up = new R.Vec3(),
    ac = new R.Vec3()
  const sun = new R.Vec3(-0.72, 0.23, -0.27).normalize()
  function face(a, b, c, kind) {
    up.set(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    ac.set(c[0] - a[0], c[1] - a[1], c[2] - a[2])
    up.cross(ac).normalize()
    const value = 0.69 + 0.56 * Math.max(0, up.dot(sun)) + 0.074 * rand()
    for (const p of [a, b, c]) {
      positions.push(...p)
      const q = palette[kind]
      tint.push(q.r * value, q.g * value, q.b * value)
    }
  }
  for (let i = 0; i < n; i++) {
    const a = peaks[i],
      b = peaks[(i + 1) % n]
    for (let k = 0; k < 3; k++) {
      face(a[k], b[k], b[k + 1], k === 2 && rand() < 0.56 ? 2 : k)
      face(a[k], b[k + 1], a[k + 1], k === 2 && rand() < 0.42 ? 1 : k)
    }
  }
  const geo = new R.Geometry()
  geo.setAttribute('position', new R.FloatAttribute(positions, 3))
  geo.setAttribute('color', new R.FloatAttribute(tint, 3))
  const m = new R.Flat({ side: 'both', vertexColors: true })
  return new R.Mesh(geo, m)
}
export function outdoors(scene, lib, { low = false } = {}) {
  let seed = 9034
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const hemi = new R.Hemisphere(0xfff4dd, 0xffdca8, 1.78)
  const sun = new R.Sun(0xfff4dd, 2.1)
  sun.castShadow = true
  sun.shadow.mapSize.setScalar(low ? 1024 : 2048)
  Object.assign(sun.shadow.camera, {
    left: -14,
    right: 14,
    top: 14,
    bottom: -14,
    near: 0.1,
    far: 65,
  })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.radius = 1.6
  sun.shadow.bias = -0.00015
  sun.shadow.normalBias = 0.018
  const rim = new R.Sun(0x91cef2, 0.65)
  rim.position.set(1, 1, -1.56)
  const fog = new R.Fog(0xc5dddc, 15, 104)
  scene.fog = fog
  const group = new R.Group()
  const uniforms = {
    top: { value: new R.RGB() },
    horizon: { value: new R.RGB() },
    time: { value: 0 },
    night: { value: 0 },
  }
  const sky = new R.Mesh(
    R.sphere(154, 32, 20),
    new R.Program({
      side: 'back',
      depthWrite: false,
      uniforms,
      vertexShader:
        'varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `
    varying vec3 v;
    uniform vec3 top,horizon;
    uniform float time,night;
    float hash(vec2 p){vec3 u=fract(vec3(p.xyx)*.1031);u+=dot(u,u.yzx+33.33);return fract((u.x+u.y)*u.z);}
    float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.)),f.x),f.y);}
    void main(){
       vec3 d=normalize(v);
       float y=max(.001,d.y);
       vec3 c=mix(horizon,top,smoothstep(-.09,.36,y));
       vec2 p=d.xz/max(.015,y)*1.66;
       float w=noise(p+time*.007)*.62+noise(p*2.9+time*.013)*.27+noise(p*5.7)*.11;
       c=mix(c,mix(vec3(1.,.945,.849),horizon,night),smoothstep(.59,.7,w)*.76*smoothstep(.03,.36,y));
       vec3 sun=normalize(vec3(-.49,.176,-1.));
       float h=max(.0,dot(d,sun));
       c+=vec3(.95,.83,.57)*(.43*pow(h,34.)+.81*smoothstep(.9982,.9986,h));
       c+=night*step(.996,hash(floor(p*71.)))*smoothstep(.04,.44,y);
       gl_FragColor=vec4(c,1.);
       #include <colorspace_fragment>
    }`,
    }),
  )
  sky.renderOrder = -10
  sky.frustumCulled = false
  const mountains = [
    ridge(rand, 0, [0x548478, 0x469391, 0x8fb8ab]),
    ridge(rand, 1, [0x52859a, 0x7d98ae, 0xfff7dc]),
    ridge(rand, 2, [0x829eaa, 0x96a6c1, 0xfef1da]),
  ]
  const mist = parts(group, lib, true)
  mist.begin()
  for (let j = 0; j < (low ? 73 : 153); j++) {
    const a = tau * rand(),
      r = 5 + rand() * 43,
      k = 3 + rand() * 7
    mist.add(
      'bud',
      '#fff3dc',
      Math.sin(a) * r,
      -11.75 + rand() * 4.21,
      Math.cos(a) * r,
      k * 1.65,
      k * 0.63,
      k * 1.78,
    )
  }
  for (let j = 0; j < 5; j++) {
    const a = (tau * j) / 5 - 0.238,
      r = 28 + rand() * 14
    mist.push(Math.sin(a) * r, 5 + rand() * 6.6, Math.cos(a) * r, a)
    const color = [0xe3603a, 0x427b99, 0xf8a544, 0x79a27c, 0xcc4934][j]
    mist.add('ball', color, 0, 0, 0, 2.19, 2.43, 2.19)
    for (let i = 0; i < 10; i++) {
      const t = (tau * i) / 10
      mist.add(
        'ball',
        i % 2 ? color : '#fff1d2',
        0.734 * Math.sin(t),
        -0.005,
        0.734 * Math.cos(t),
        0.67,
        2.266,
        0.756,
        t,
      )
    }
    mist.add('taper', color, 0, -1.07, 0, 0.68, 0.612, 0.668, 0, Math.PI)
    mist.add('box', '#9e5e3a', 0, -2.131, 0, 0.644, 0.437, 0.647)
    for (const x of [-1, 1])
      for (const z of [-1, 1])
        mist.line('#6a462f', x * 0.307, -1.92, z * 0.305, x * 0.437, -0.739, z * 0.431, 0.023)
    mist.pop()
  }
  mist.finish()
  for (const m of mist.group.children) {
    m.castShadow = false
    m.receiveShadow = false
  }
  group.add(...mountains)
  scene.add(sky, group, hemi, sun, sun.target, rim)
  let style = 'morning'
  function mood(name) {
    style = Object.hasOwn(moods, name) ? name : 'morning'
    const p = moods[style]
    uniforms.top.value.set(p.high)
    uniforms.horizon.value.set(p.low)
    uniforms.night.value = style === 'midnight' ? 1 : 0
    hemi.color.set(p.ambient)
    hemi.groundColor.set(p.shade)
    hemi.intensity = p.fill
    sun.color.set(p.sun)
    sun.intensity = p.direct
    fog.color.set(p.mist)
  }
  mood('morning')
  function update(camera, focus, t) {
    const distance = camera.position.distanceTo(focus)
    fog.near = distance + 12
    fog.far = distance + 103
    group.position.set(focus.x, focus.y * 0.36, focus.z)
    sky.position.copy(camera.position)
    uniforms.time.value = t
    const light = style === 'dusk' ? 0.48 : 1.16
    sun.position.set(-0.86, light, 0.59).normalize().multiplyScalar(31).add(focus)
    sun.target.position.copy(focus)
  }
  function dispose() {
    mist.dispose()
    for (const m of [...mountains, sky]) {
      m.geometry.dispose()
      m.material.dispose()
    }
    sun.shadow.dispose()
    scene.remove(sky, group, hemi, sun, sun.target, rim)
    if (scene.fog === fog) scene.fog = null
  }
  return {
    mood,
    update,
    dispose,
    shadows: mode => sun.shadow.mapSize.setScalar(mode === 'full' ? 2048 : 1024),
  }
}
