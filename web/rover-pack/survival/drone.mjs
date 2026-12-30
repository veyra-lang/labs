// A rover that is out is carried off: a delivery drone comes down, takes it by
// the lid and flies away with it. Everything follows from the tick when the
// rover was out, so a replay shows the same.
const DOWN = 0.95 // seconds until the drone is there
const HOLD = 1.15 // seconds until it lifts
export const GONE = 3.6 // seconds until both are out of sight

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const smooth = v => ((v = clamp(v)), v * v * (3 - 2 * v))

/** What happens to a rover `t` seconds after it was out: how high, how far aside, how it swings. */
export function carried(t, out) {
  const up = Math.max(0, t - HOLD)
  out.lift = 0.5 * 3.1 * up * up
  out.aside = 0.55 * up * up * up
  out.swing = up ? 0.2 * Math.exp(-up * 0.9) * Math.sin(up * 5.2) : 0
  out.gone = t >= GONE
  return out
}

function geometry(T) {
  const position = []
  const normal = []
  const color = []
  const hub = []
  const paint = new T.Color()
  function tri(points, n, hex, at) {
    paint.set(hex)
    for (const p of points) {
      position.push(...p)
      normal.push(...n)
      color.push(paint.r, paint.g, paint.b)
      hub.push(...at)
    }
  }
  const quad = ([a, b, c, d], n, hex, at) => {
    tri([a, b, c], n, hex, at)
    tri([a, c, d], n, hex, at)
  }
  const still = [0, 0, 0]
  /** A bar from a to b, `w` wide and `h` high, level or not. */
  function bar(a, b, w, h, hex, at = still, taper = 1) {
    const x = b.map((v, i) => v - a[i])
    const l = Math.hypot(...x)
    const d = x.map(v => v / l)
    let side = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [d[2], 0, -d[0]]
    const sl = Math.hypot(...side)
    side = side.map(v => v / sl)
    const up = [
      d[1] * side[2] - d[2] * side[1],
      d[2] * side[0] - d[0] * side[2],
      d[0] * side[1] - d[1] * side[0],
    ]
    const put = (p, k, s, u) => p.map((v, i) => v + side[i] * w * s * k + up[i] * h * u * k)
    const corner = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]
    const A = corner.map(([s, u]) => put(a, 0.5, s, u))
    const B = corner.map(([s, u]) => put(b, 0.5 * taper, s, u))
    const facing = [up.map(v => -v), side, up, side.map(v => -v)]
    for (let k = 0; k < 4; k++) {
      const m = (k + 1) % 4
      const face = [A[k], A[m], B[m], B[k]]
      quad(facingOf(face, facing[k]) ? face : face.reverse(), facing[k], hex, at)
    }
    const back = d.map(v => -v)
    quad(facingOf(A, back) ? A : A.slice().reverse(), back, hex, at)
    quad(facingOf(B, d) ? B : B.slice().reverse(), d, hex, at)
  }
  function facingOf([a, b, c], n) {
    const u = b.map((v, i) => v - a[i])
    const v = c.map((q, i) => q - a[i])
    const x = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    return x[0] * n[0] + x[1] * n[1] + x[2] * n[2] > 0
  }
  // The body, a battery, a stripe, four arms, legs with hooks that hold the lid.
  bar([0, 0.2, -0.17], [0, 0.2, 0.17], 0.2, 0.075, 0x24282b)
  bar([0, 0.25, -0.11], [0, 0.25, 0.12], 0.13, 0.05, 0xe9ebe6)
  bar([0, 0.276, -0.09], [0, 0.276, -0.04], 0.132, 0.008, 0xffa012)
  for (const x of [-1, 1])
    for (const z of [-1, 1]) {
      const end = [x * 0.36, 0.235, z * 0.32]
      bar([x * 0.08, 0.205, z * 0.1], end, 0.034, 0.028, 0x1b1e20)
      bar([end[0], 0.2, end[2]], [end[0], 0.275, end[2]], 0.05, 0.05, 0x3a3f42)
      bar([x * 0.09, 0.17, z * 0.11], [x * 0.2, 0.0, z * 0.2], 0.018, 0.018, 0xffa012)
      bar([x * 0.2, 0.004, z * 0.2], [x * 0.15, -0.004, z * 0.2], 0.03, 0.014, 0x15181a)
      // Two blades on each arm. They turn in the shader.
      const at = [end[0], end[2], x * z]
      for (const s of [-1, 1])
        bar(
          [end[0], 0.283, end[2]],
          [end[0] + s * 0.19, 0.283 + 0.008, end[2]],
          0.03,
          0.006,
          0x101213,
          at,
          0.6,
        )
    }
  const g = new T.Geometry()
  g.setAttribute('position', new T.Attribute(new Float32Array(position), 3))
  g.setAttribute('normal', new T.Attribute(new Float32Array(normal), 3))
  g.setAttribute('color', new T.Attribute(new Float32Array(color), 3))
  g.setAttribute('hub', new T.Attribute(new Float32Array(hub), 3))
  return g
}

export function drones(host, { scene, quality }, most = 3) {
  const { T, W } = host
  const g = geometry(T)
  const spin = { value: 0 }
  const material = new W.Standard({ vertexColors: true, roughness: 0.45, metalness: 0.1 })
  material.onBeforeCompile = shader => {
    shader.uniforms.spin = spin
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\n  attribute vec3 hub;\n  uniform float spin;',
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
  if(hub.z!=0.0) { float a=spin*hub.z+hub.x*7.0,s=sin(a),c=cos(a); vec2 q=transformed.xz-hub.xy;
    transformed.xz=hub.xy+vec2(c*q.x-s*q.y,s*q.x+c*q.y); }`,
      )
  }
  material.customProgramCacheKey = () => 'closing-drone'
  const list = Array.from({ length: most }, () => {
    const mesh = new T.Mesh(g, material)
    mesh.name = 'Drone'
    mesh.visible = false
    mesh.castShadow = quality > 0
    scene.add(mesh)
    return mesh
  })
  const pose = { lift: 0, aside: 0, swing: 0, gone: false }
  return {
    list,
    /** Called with every picture. `at` lists { t, x, y, z, yaw, side: [x, z] } of rovers that are out. */
    update(at, time) {
      spin.value = (time * 61) % (Math.PI * 2)
      let k = 0
      for (const o of at) {
        if (k >= list.length || !(o.t >= 0 && o.t < GONE)) continue
        const mesh = list[k++]
        carried(o.t, pose)
        const come = 1 - smooth(o.t / DOWN)
        const [sx, sz] = o.side
        mesh.visible = true
        mesh.position.set(
          o.x + sx * (pose.aside + come * 2.6),
          o.y + 0.612 + pose.lift + come * come * 7 + come * 0.4,
          o.z + sz * (pose.aside + come * 2.6),
        )
        const up = Math.max(0, o.t - HOLD)
        mesh.rotation.set(
          0.05 * Math.sin(time * 9 + k) * come,
          -o.yaw,
          -0.22 * come + clamp(up * 0.12, 0, 0.2),
        )
      }
      for (; k < list.length; k++) list[k].visible = false
    },
    dispose() {
      for (const mesh of list) scene.remove(mesh)
      g.dispose()
      material.dispose()
    },
  }
}
