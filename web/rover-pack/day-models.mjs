// Lightweight, non-contact rovers for the daily event. Use the real mount
// dimensions for each chassis. Lights, wheels, body and flag share one buffer.
// There are no separate materials per player, physics bodies, shadow or mirror
// passes. At a distance all classes share the same small silhouette.
import { KINDS, MOUNTS } from './kinds.mjs'
import { DAILY_RIVALS } from './calendar.mjs'

const VERTEX = `
attribute float part;
attribute vec4 driver;
varying vec4 tone;
varying vec3 view;
varying vec3 facing;
void main(){
  vec4 eye=modelViewMatrix*instanceMatrix*vec4(position,1.);
  view=-eye.xyz;
  facing=normalMatrix*mat3(instanceMatrix)*normal;
  vec3 paint=mix(driver.rgb, vec3(.05,.88,1.),.36);
  vec3 color=part<.5?vec3(.009,.021,.032):
    part<1.5?paint:
    part<2.5?vec3(.7,.91,1.):
    part<3.5?vec3(.06,.16,.21):
    part<4.5?vec3(.65,1.5,1.65):vec3(1.5,.06,.032);
  tone=vec4(color,driver.a);
  gl_Position=projectionMatrix*eye;
}`
const FRAGMENT = `
varying vec4 tone;
varying vec3 view;
varying vec3 facing;
void main() {
  vec3 n=normalize(facing);
  float rim=1.-abs(dot(n, normalize(view)));
  float light=.8+.32*n.y+.09*n.x;
  float scan=mod(gl_FragCoord.y,4.)<1.?.04:0.;
  gl_FragColor=vec4(tone.rgb*light+rim*rim*vec3(.06,.54,.67),
      tone.a*(.66+.27*rim+scan));
  #include <colorspace_fragment>
}`

/** Flat shading keeps a small bevel visible against dark skies. */
export function dayShape(id = 'courier', far = false) {
  const m = MOUNTS[id]
  const { hull, wheel } = m
  const pos = [],
    parts = []
  function tri(a, b, c, color) {
    pos.push(...a, ...b, ...c)
    parts.push(color, color, color)
  }
  function strip(low, high, color) {
    for (let k = 0; k < low.length; k++) {
      const n = (k + 1) % low.length
      tri(low[k], high[k], high[n], color)
      tri(low[k], high[n], low[n], color)
    }
  }
  function caps(bottom, top, color) {
    for (let k = 2; k < bottom.length; k++) {
      tri(top[0], top[k], top[k - 1], color)
      tri(bottom[0], bottom[k - 1], bottom[k], color)
    }
  }
  function box(x, y, z, w, h, l, color, corner = 0) {
    const ax = x - w / 2,
      bx = x + w / 2,
      az = z - l / 2,
      bz = z + l / 2
    const ring = at =>
      corner
        ? [
            [ax + corner, at, az],
            [bx - corner, at, az],
            [bx, at, az + corner],
            [bx, at, bz - corner],
            [bx - corner, at, bz],
            [ax + corner, at, bz],
            [ax, at, bz - corner],
            [ax, at, az + corner],
          ]
        : [
            [ax, at, az],
            [bx, at, az],
            [bx, at, bz],
            [ax, at, bz],
          ]
    const low = ring(y - h / 2),
      high = ring(y + h / 2)
    strip(low, high, color)
    caps(low, high, color)
  }
  const mid = (hull.z0 + hull.z1) / 2
  const size = hull.z1 - hull.z0
  const height = m.lid.y - hull.y0
  const radius = far ? 0 : Math.min(0.07, height * 0.17)
  box(0, hull.y0 + height * 0.5, mid, hull.w * 2, height, size, 1, radius)
  box(0, hull.y0 * 0.58, mid, hull.w * 1.9, hull.y0 * 0.9, size * 0.94, 0)
  box(0, m.lid.y + 0.017, mid, hull.w * 1.9, 0.034, size * 0.94, 2, radius)
  box(0, hull.y0 + height * 0.52, hull.z0, hull.w * 1.64, height * 0.82, 0.032, 0)
  box(0, m.brake.y0 + 0.02, hull.z1 + 0.01, m.brake.w * 1.85, 0.042, 0.026, 5)
  if (!far) {
    for (const sign of [-1, 1]) {
      box(
        m.lamps[0] * sign,
        m.lamps[1],
        hull.z0 - 0.024,
        0.036,
        id === 'courier' ? 0.17 : 0.074,
        0.018,
        4,
      )
      box((hull.w + 0.004) * sign, hull.y0 + height * 0.73, mid, 0.013, 0.052, size * 0.69, 2)
      if (m.track) {
        box(sign * wheel.x, wheel.y, 0, wheel.w * 2, 0.18, size * 0.94, 0, 0.018)
      }
      for (const z of m.axles) {
        const ring = (x, r) =>
          Array.from({ length: 10 }, (_, k) => {
            const a = (Math.PI * k) / 5
            return [x, wheel.y + r * Math.cos(a), z - r * Math.sin(a)]
          })
        const low = ring(wheel.x * sign - wheel.w, wheel.r)
        const high = ring(wheel.x * sign + wheel.w, wheel.r)
        strip(low, high, 0)
        caps(low, high, 0)
        const hub = ring((wheel.x + wheel.w + 0.002) * sign, wheel.r * 0.57)
        for (let k = 2; k < hub.length; k++)
          tri(hub[0], hub[sign > 0 ? k : k - 1], hub[sign > 0 ? k - 1 : k], 3)
      }
    }
    if (m.mast.r)
      box(0, m.mast.y + 0.04, m.mast.z, m.mast.r * 1.65, 0.102, m.mast.r * 1.65, 0, m.mast.r * 0.43)
    const [x, y, z] = m.pennant
    box(x, y + 0.21, z, 0.016, 0.42, 0.016, 0)
    box(x, y + 0.41, z + 0.047, 0.03, 0.112, 0.13, 4)
  }
  return { positions: new Float32Array(pos), parts: new Float32Array(parts) }
}

export function dayModels(host) {
  const { T } = host
  const scene = new T.Scene()
  const colors = host.paint.map(hex => new T.Color(hex))
  const shape = new Map()
  const temp = new T.Group()
  const passes = { vertexShader: VERTEX, fragmentShader: FRAGMENT }
  // As with the time trial ghost, first find the nearest surface. A crowd
  // passing through one gate must never add up to an opaque wall.
  const depth = new T.Shader({ ...passes, colorWrite: false, depthWrite: true })
  const overlay = new T.Shader({ ...passes, depthWrite: false, depthFunc: 4, transparent: true })
  function group(kind) {
    if (shape.has(kind)) return shape.get(kind)
    const far = kind === -1
    const body = dayShape(far ? 'courier' : KINDS[kind].id, far)
    const geometry = new T.Geometry()
    geometry.setAttribute('position', new T.Attribute(body.positions, 3))
    geometry.setAttribute('part', new T.Attribute(body.parts, 1))
    geometry.computeVertexNormals()
    const color = new T.InstancedAttribute(new Float32Array(DAILY_RIVALS * 4), 4)
    color.setUsage(35048)
    geometry.setAttribute('driver', color)
    const mesh = new T.Instanced(geometry, overlay, DAILY_RIVALS)
    mesh.instanceMatrix.setUsage(35048)
    mesh.name = 'Daily · ' + (far ? 'Distance' : KINDS[kind].name)
    mesh.frustumCulled = false
    mesh.count = 0
    scene.add(mesh)
    const info = { mesh, color }
    shape.set(kind, info)
    return info
  }
  function begin() {
    for (const { mesh } of shape.values()) mesh.count = 0
  }
  function add(peer, far, opacity) {
    const { mesh, color } = group(far ? -1 : peer.kind)
    const i = mesh.count++
    const c = colors[peer.skin] ?? colors[0]
    color.setXYZW(i, c.r, c.g, c.b, opacity)
    const p = peer.pose
    temp.position.set(p[0], p[1], p[2])
    temp.rotation.set(p[4], -p[3], p[5], 'YXZ')
    temp.updateMatrix()
    mesh.setMatrixAt(i, temp.matrix)
  }
  function draw(renderer, camera) {
    let count = 0
    for (const { mesh, color } of shape.values()) {
      mesh.visible = mesh.count > 0
      if (!mesh.visible) continue
      count += mesh.count
      for (const attr of [mesh.instanceMatrix, color]) {
        attr.clearUpdateRanges()
        attr.addUpdateRange(0, mesh.count * attr.itemSize)
        attr.needsUpdate = true
      }
    }
    if (!count) return 0
    const auto = renderer.autoClear
    try {
      renderer.autoClear = false
      scene.overrideMaterial = depth
      renderer.render(scene, camera)
      scene.overrideMaterial = null
      renderer.render(scene, camera)
    } finally {
      scene.overrideMaterial = null
      renderer.autoClear = auto
    }
    return count
  }
  function dispose() {
    for (const { mesh } of shape.values()) {
      scene.remove(mesh)
      mesh.dispose()
      mesh.geometry.dispose()
    }
    shape.clear()
    depth.dispose()
    overlay.dispose()
  }
  return { begin, add, draw, dispose }
}
