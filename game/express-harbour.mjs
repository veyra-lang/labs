// District silhouettes belong to the flight charts. One batch per shape.
// Their roots move with the gate depth, including a gold-route distance cut.
import * as R from '../packages/engine/render/index.mjs'

const scale = new R.Vec3(),
  pos = new R.Vec3(),
  rot = new R.Euler(),
  q = new R.Quat()
const { cos, sin, PI } = Math
const TAU = 2 * PI
const iron = 0x203354,
  white = 0xf8eede,
  red = 0xe34b26,
  blue = 0x239db7,
  gold = 0xffbe35
const palette = [0xff672e, 0xffcb37, 0x68f7ef, 0xfd6681, 0xb98dff]
export function expressHarbour(scene, arrays) {
  const models = {
    box: R.box(),
    column: R.cylinder(0.34, 0.5, 1, 7),
    crown: R.cylinder(0.5, 0.46, 1, 12),
    sun: R.torus(0.472, 0.028, 5, 24),
    glass: R.octahedron(0.5),
    lamp: R.sphere(0.5, 8, 6),
  }
  const paint = new R.Diffuse({ side: 'both' })
  paint.patch = shader => {
    shader.fragment = shader.fragment.replace(
      '// lighting',
      `
      float light=.48+.71*max(0.,dot(normalView,normalize(vec3(-.69,.55,.311))));
      float glow=smoothstep(.72,.93,max(albedo.r,max(albedo.g,albedo.b)));
      float rim=pow(clamp(1.-abs(dot(eyeDirection,normalView)),0.,1.),2.);
      vec3 hue=albedo*(light+glow*.498)+vec3(.024,.031,.13)*rim;
      float skyMist=smoothstep(70.,1050.,length(worldPoint-cameraPosition));
      radiance=mix(hue,vec3(.412,.436,.69),skyMist*.777);
    `,
    )
    return shader
  }
  const entries = new Map()
  function part(form, colour, x, y, z, w, h = w, d = w, rx = 0, ry = 0, rz = 0) {
    let bucket = entries.get(form)
    if (!bucket) {
      bucket = { rows: [], count: 0, cap: 0 }
      entries.set(form, bucket)
    }
    const i = bucket.count++
    if (i === bucket.rows.length) bucket.rows.push({ matrix: new R.Mat4(), colour: new R.RGB() })
    const row = bucket.rows[i]
    row.matrix.compose(
      pos.set(x, y, z),
      q.setFromEuler(rot.set(rx, ry, rz, 'YXZ')),
      scale.set(w, h, d),
    )
    row.colour.set(colour)
  }
  function flush() {
    for (const [key, bucket] of entries) {
      if (bucket.count > bucket.cap) {
        bucket.mesh?.removeFromParent()
        bucket.mesh?.dispose()
        bucket.cap = Math.ceil(bucket.count * 1.35)
        const m = (bucket.mesh = new R.Instances(models[key], paint, bucket.cap))
        m.name = 'Sky Express · ' + key
        m.frustumCulled = false
        m.instanceMatrix.setUsage(R.StreamDrawUsage)
        scene.add(m)
      }
      const m = bucket.mesh
      m.visible = bucket.count > 0
      m.count = bucket.count
      for (let j = 0; j < bucket.count; j++) {
        m.setMatrixAt(j, bucket.rows[j].matrix)
        m.setColorAt(j, bucket.rows[j].colour)
      }
      m.instanceMatrix.needsUpdate = true
      m.instanceColor.needsUpdate = true
    }
  }
  function tower(side, z, i, c, port, t) {
    const x = side * (130 + (i % 3) * 17)
    const h = 65 + (i % 4) * 19,
      dx = (i % 2 ? 0.084 : -0.052) * side
    part('column', iron, x, h * 0.45, z, 22, h, 21, 0, 0.37, dx)
    part('crown', c, x, h * 0.867, z, 25, 4, 24)
    if (port === 0) {
      part('column', white, x, h - 5, z, 15, 28, 16)
      part('crown', red, x, h + 5, z, 17, 5, 16)
      part('lamp', white, x, h + 13, z, 12)
      for (let k = 0; k < 3; k++) {
        const a = t * 0.389 + (TAU * k) / 3 + i
        part('box', white, x + cos(a) * 18, h + 13 + sin(a) * 18, z + 5, 35, 3.8, 2, 0, 0, a)
        part('box', red, x + cos(a) * 34, h + 13 + sin(a) * 34, z + 5, 5, 4, 2.4, 0, 0, a)
      }
    } else if (port === 1) {
      part('box', c, x - side * 18, h, z, 82, 6, 9, 0, 0, 0.063 * side)
      part('box', iron, x + side * 13, h + 4, z, 31, 9, 14)
      const hook = h - 23 + 4 * sin(t * 1.2 + i)
      for (const s of [-1, 1])
        part('box', white, x - side * 49 + s * 9, (hook + h) / 2, z, 0.86, h - hook, 0.78)
      part('box', i % 2 ? blue : red, x - side * 49, hook, z, 28, 13, 16)
      for (let k = -2; k <= 2; k++)
        part('box', gold, x - side * 49 + k * 5, hook, z + 8.1, 1.08, 13.21, 1)
    } else if (port === 2) {
      for (let k = -2; k <= 2; k++) {
        const dh = 43 + 16 * cos(i * 3.1 + k * 0.59)
        part(
          'glass',
          k % 2 ? blue : white,
          x + side * (k * 13 - 6),
          h + 9 + 4 * sin(i + t),
          z + k * 2,
          22,
          dh * 1.293,
          21,
          0.14,
          0.4 * k + t * 0.155,
          0.43 * side,
        )
      }
      part('sun', c, x, h + 14, z, 83, 71, 91, -0.584, 0.13 * side, t * 0.183)
    } else if (port === 3) {
      for (let k = 0; k < 4; k++) {
        const a = 0.43 * k + 0.314 * sin(t * 0.718 + i)
        part('sun', k % 2 ? c : white, x, h * 0.832 + 14 * k, z, 42, 42, 42, 1.57 + a * 0.2, 0, 0.5)
      }
      part('column', iron, x, h + 11, z, 10, 57, 9)
      part('lamp', c, x, h + 38, z, 18 + 3 * sin(t + i))
    } else {
      part('glass', c, x, h + 12, z, 19, 37, 19, 0, t, 0.051 * side)
      for (let k = 0; k < 3; k++) {
        const a = k * 1.044 + t * 0.382
        part('sun', k === 1 ? white : c, x, h + 12, z, 48 + k * 7, 62 + k * 3, 45, a, 0.57, a)
        part('lamp', gold, x + 29 * cos(a), h + 12 + 29 * sin(a), z, 6)
      }
    }
  }
  function draw(s) {
    for (const slot of entries.values()) slot.count = 0
    const job = s.post
    if (job) {
      for (let i = Math.max(0, s.gate - 1); i < Math.min(s.gate + 4, job.stops.length); i++) {
        const { col, kind, dock } = job.stops[i]
        const z = s.distance - arrays['ring.depth'][i]
        const c = palette[job.port]
        const side = col < 0 ? -1 : col > 0 ? 1 : i % 2 ? 1 : -1
        tower(side, z, i, c, job.port, s.time)
        if (dock || i + 1 === job.stops.length) {
          tower(-side, z, i, c, job.port, s.time)
          part('box', iron, 0, 107, z, 307, 5, 6)
          for (let k = -4; k <= 4; k++) part('box', c, k * 26, 106, z + 3.4, 20, 2, 1.48)
        }
        const x = arrays['ring.x'][i],
          y = arrays['ring.y'][i]
        if (kind === 5 || kind === 6) {
          const drift = kind === 5 ? 1 : -1
          for (let j = 0; j < 5; j++) {
            const offset = (((s.time * 18 + j * 10) % 50) - 25) * drift
            for (const sign of [-1, 1])
              part(
                'box',
                white,
                x + offset,
                y + 23 + sign * 1.246,
                z,
                4.6,
                0.839,
                1,
                0,
                0,
                -0.642 * sign * drift,
              )
          }
        }
        if (kind >= 7 && kind <= 12) {
          const x0 = kind === 11 ? x : x + 21
          part('box', iron, x0, y + 26, z, 16, 11, 5)
          part(
            'glass',
            kind === 11 ? 0xde63f1 : s.goal === 2 ? gold : 0x50ffff,
            x0,
            y + 26,
            z + 3,
            8.52,
            8.725,
            6,
            0,
            s.time,
          )
        }
      }
    }
    flush()
  }
  function dispose() {
    for (const slot of entries.values()) {
      slot.mesh?.removeFromParent()
      slot.mesh?.dispose()
    }
    entries.clear()
    Object.values(models).forEach(m => m.dispose())
    paint.dispose()
  }
  return { draw, dispose }
}
