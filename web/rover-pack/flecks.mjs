// Splinters, straw, leaves, crumbs of snow and ice: many small sheets in one
// draw call. The graphics card moves them, here they only get a start, a speed
// and the height of the ground. They stay where they fall until newer ones
// need their place.
const MOST = [360, 900, 1500]

//            length width weight air  colours, spin, light, round
const SORTS = {
  wood: { l: 0.075, w: 0.012, air: 0.9, spin: 16, tones: [0xe9c48c, 0xcfa468, 0xf5dcae, 0xa97b44] },
  plastic: { l: 0.04, w: 0.02, air: 0.8, spin: 18, tones: [0xff6a13, 0xf6f3ea, 0xe2261b] },
  card: { l: 0.05, w: 0.036, air: 2.6, spin: 9, tones: [0xd9b07c, 0xc4955c, 0xf2e6cd] },
  paper: { l: 0.06, w: 0.05, air: 3.6, spin: 7, tones: [0xf5f1e4, 0xffffff, 0xe3ddcb] },
  straw: { l: 0.085, w: 0.006, air: 3.2, spin: 8, tones: [0xf0cc6a, 0xd9a944, 0xffe59a, 0xb98a30] },
  leaf: { l: 0.062, w: 0.04, air: 4.2, spin: 7, tones: [0xe6752a, 0xf2a73a, 0xc24a1f, 0xf6c64a] },
  green: { l: 0.05, w: 0.03, air: 4, spin: 7, tones: [0x4f8a2e, 0x84b548, 0x3f7428, 0x69a13a] },
  petal: { l: 0.034, w: 0.026, air: 4.4, spin: 7, tones: [0xff4f7a, 0xffd23c, 0xffffff] },
  soil: { l: 0.022, w: 0.018, air: 0.5, spin: 9, tones: [0x5a3d25, 0x3a2615, 0x7a5636], round: 1 },
  sand: { l: 0.016, w: 0.014, air: 1.6, spin: 9, tones: [0xdcbf8a, 0xc6a56b, 0xeed9ac], round: 1 },
  snow: { l: 0.046, w: 0.042, air: 1.1, spin: 6, tones: [0xffffff, 0xeaf3ff, 0xd8e8fb], round: 1 },
  ice: { l: 0.045, w: 0.016, air: 0.4, spin: 20, tones: [0xcdeaff, 0xffffff, 0x9fd3f5], shine: 1 },
  fruit: { l: 0.026, w: 0.02, air: 0.7, spin: 12, tones: [0xd8261c, 0xffe2b0, 0xff8b12], round: 1 },
  metal: { l: 0.03, w: 0.012, air: 0.5, spin: 22, tones: [0xc9ced1, 0x8c9397, 0xffffff], shine: 1 },
  glass: { l: 0.03, w: 0.02, air: 0.4, spin: 20, tones: [0xffd9a0, 0xffb14a, 0xffffff], shine: 1 },
  paint: { l: 0.022, w: 0.014, air: 1.4, spin: 18, tones: [0xffffff] },
}

export function flecks(host, scene, quality) {
  const { T, yard3d: kit } = host
  const most = MOST[Math.max(0, Math.min(2, quality))]
  const geometry = new T.Geometry()
  // A long sheet with a fold in the middle.
  geometry.setAttribute(
    'position',
    new T.Attribute(
      new Float32Array([
        -0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0, 0.12, 0.5, 0, 0.12, -0.5, 0.5, 0, 0.5, 0.5, 0,
      ]),
      3,
    ),
  )
  geometry.setAttribute(
    'normal',
    new T.Attribute(
      new Float32Array([0, -0.2, 1, 0, -0.2, 1, 0, 0, 1, 0, 0, 1, 0, 0.2, 1, 0, 0.2, 1]),
      3,
    ),
  )
  geometry.setIndex([0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4])
  const lists = ['from', 'speed', 'shape', 'look'].map(name => {
    const a = new T.InstancedAttribute(new Float32Array(most * 4), 4)
    a.setUsage?.(35048)
    geometry.setAttribute(name, a)
    return a
  })
  const clock = { value: 0 }
  const paint = new kit.Standard({ side: kit.Double, roughness: 0.85, metalness: 0 })
  paint.name = 'Splinters and leaves'
  paint.customProgramCacheKey = () => 'rover-flecks'
  paint.onBeforeCompile = shader => {
    shader.uniforms.clock = clock
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        attribute vec4 from;   // place, time of birth
        attribute vec4 speed;  // speed, air
        attribute vec4 shape;  // length, width, spin, height of the ground
        attribute vec4 look;   // colour as one number, time in the air, round, shine
        uniform float clock;
        varying vec3 vTone;
        varying vec3 vForm;
        vec3 flown;
        mat3 way;
        mat3 about(vec3 a, float r) {
          float s = sin(r), c = cos(r), t = 1.0 - c;
          return mat3(t*a.x*a.x+c, t*a.x*a.y+s*a.z, t*a.x*a.z-s*a.y,
                      t*a.x*a.y-s*a.z, t*a.y*a.y+c, t*a.y*a.z+s*a.x,
                      t*a.x*a.z+s*a.y, t*a.y*a.z-s*a.x, t*a.z*a.z+c);
        }
        void fly() {
          float seed = fract(float(gl_InstanceID) * 0.6180339);
          float age = clock - from.w;
          float t = clamp(age, 0.0, look.y);
          float k = speed.w;
          float e = (1.0 - exp(-k * t)) / k;
          flown = from.xyz + speed.xyz * e;
          flown.y -= 9.81 * (t - e) / k;
          float loose = 1.0 - t / max(0.001, look.y);
          // Light things swing on their way down.
          float sway = min(1.0, k * 0.2) * loose * min(1.0, t * 3.0);
          flown.x += sin(t * 5.0 + seed * 40.0) * 0.09 * sway;
          flown.z += cos(t * 4.3 + seed * 70.0) * 0.09 * sway;
          flown.y = max(flown.y, shape.w + 0.004 + seed * 0.006);
          vec3 axis = normalize(vec3(sin(seed * 91.0), 0.4 * cos(seed * 57.0), cos(seed * 33.0)));
          // On the ground they lie flat.
          float rest = smoothstep(0.75, 1.0, 1.0 - loose);
          way = about(vec3(0.0, 1.0, 0.0), seed * 40.0) * about(vec3(1.0, 0.0, 0.0), -1.5708 + (seed - 0.5) * 0.35 * rest);
          way = way * about(axis, shape.z * t * (1.0 - 0.0 * rest) * (1.0 - rest));
          if (age < 0.0) flown.y = -999.0;
        }`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        'fly();\nvec3 objectNormal = way * normal;\nif (objectNormal.y < 0.0) objectNormal = -objectNormal;\nfloat tone = look.x;\nvTone = vec3(floor(tone / 65536.0), floor(mod(tone, 65536.0) / 256.0), mod(tone, 256.0)) / 255.0;\nvTone *= vTone;\nvForm = vec3(position.xy * 2.0, look.z);',
      )
      .replace(
        '#include <begin_vertex>',
        'vec3 transformed = flown + way * (position * vec3(shape.x, shape.y, shape.y));',
      )
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTone;\nvarying vec3 vForm;')
      .replace(
        '#include <color_fragment>',
        'if (vForm.z > 0.5 && dot(vForm.xy, vForm.xy) > 1.0) discard;\nif (vForm.z < 0.5 && abs(vForm.y) > 1.35 - abs(vForm.x)) discard;\ndiffuseColor.rgb *= vTone;',
      )
      .replace(
        '#include <normal_fragment_begin>',
        'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;\nfloat faceDirection = 1.0;',
      )
  }
  const mesh = new T.Instanced(geometry, paint, most)
  for (let k = 15; k < most * 16; k += 16)
    mesh.instanceMatrix.array.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], k - 15)
  mesh.count = 0
  mesh.name = 'Splinters and leaves'
  mesh.frustumCulled = false
  mesh.userData.loose = true
  mesh.matrixAutoUpdate = false
  mesh.receiveShadow = true
  scene.add(mesh)
  let next = 0
  let from = 0
  let many = 0

  function spit(sort, x, y, z, vx, vy, vz, ground, size = 1, tone) {
    const s = SORTS[sort]
    const i = next
    next = (next + 1) % most
    const [a, b, c, d] = lists
    const k = s.air
    // When does it touch the ground?
    let t = 0
    for (let n = 0; n < 60; n++) {
      t += 0.04
      const e = (1 - Math.exp(-k * t)) / k
      if (y + vy * e - (9.81 * (t - e)) / k <= ground) break
    }
    a.array.set([x, y, z, clock.value], i * 4)
    b.array.set([vx, vy, vz, k], i * 4)
    const f = size * (0.6 + Math.random() * 0.9)
    c.array.set([s.l * f, s.w * f, s.spin * (Math.random() - 0.5) * 2, ground], i * 4)
    // Roots of the linear colour, as one number.
    const hex = tone ?? s.tones[(Math.random() * s.tones.length) | 0]
    const root = v => Math.round(((v & 255) / 255) ** 1.1 * 255)
    const packed = root(hex >> 16) * 65536 + root(hex >> 8) * 256 + root(hex)
    d.array.set([packed, t, s.round ? 1 : 0, s.shine ? 1 : 0], i * 4)
    if (!many) from = i
    many++
  }

  return {
    mesh,
    sorts: SORTS,
    /** A cloud of flecks around a point. `push` is the speed that they get. */
    burst(
      sort,
      count,
      x,
      y,
      z,
      { vx = 0, vy = 0, vz = 0, wild = 1, wide = 0.1, high, ground, size, tone } = {},
    ) {
      count = Math.round(count * (quality < 1 ? 0.45 : quality < 2 ? 0.8 : 1))
      for (let k = 0; k < count; k++) {
        const a = Math.random() * 6.283
        const r = Math.sqrt(Math.random())
        const f = 0.35 + Math.random() * 0.75
        spit(
          sort,
          x + Math.sin(a) * r * wide,
          y + (Math.random() - 0.3) * (high ?? wide),
          z + Math.cos(a) * r * wide,
          vx * f + Math.sin(a) * wild * (0.3 + Math.random()),
          vy + wild * (0.4 + Math.random() * 1.3),
          vz * f + Math.cos(a) * wild * (0.3 + Math.random()),
          ground,
          size,
          tone,
        )
      }
    },
    update(time) {
      clock.value = time
      if (!many) return
      const n = Math.min(many, most)
      for (const a of lists) {
        a.clearUpdateRanges()
        if (from + n <= most) a.addUpdateRange(from * 4, n * 4)
        else {
          a.addUpdateRange(from * 4, (most - from) * 4)
          a.addUpdateRange(0, (from + n - most) * 4)
        }
        a.needsUpdate = true
      }
      mesh.count = Math.max(mesh.count, from + n > most ? most : from + n)
      many = 0
    },
    reset() {
      mesh.count = 0
      next = many = 0
    },
    dispose() {
      scene.remove(mesh)
      mesh.dispose()
      geometry.dispose()
      paint.dispose()
    },
  }
}
