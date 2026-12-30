// The dark place under a thing that stands or lies on the road. Real shadows
// reach only a few metres around the rover, so far things would seem to float.
import { ASLEEP, STANDING } from './yard.mjs'

const FRAGMENT = `
varying vec2 spot;
varying float near;
void main(){
  float r = length(spot);
  float a = smoothstep(1.0, 0.25, r);
  gl_FragColor = vec4(0.02, 0.018, 0.02, a * a * 0.56 * near);
}`
const VERTEX = `
varying vec2 spot;
varying float near;
void main(){
  spot = position.xz * 2.0;
  vec4 eye = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  near = smoothstep(60.0, 25.0, length(eye.xyz));
  gl_Position = projectionMatrix * eye;
}`

const BODIES = 300

export function blots(host, scene, yard) {
  const { T } = host
  const { props } = yard
  const most = props.length + BODIES
  const geometry = new T.Geometry()
  const at = new Float32Array([-0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5])
  geometry.setAttribute('position', new T.Attribute(at, 3))
  geometry.setIndex([0, 2, 1, 0, 3, 2])
  const material = new T.Shader({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
  const mesh = new T.Instanced(geometry, material, Math.max(1, most))
  mesh.name = 'Dark under things'
  mesh.frustumCulled = false
  mesh.userData.loose = true // hidden with the things beside the results
  mesh.renderOrder = 1
  scene.add(mesh)
  const numbers = mesh.instanceMatrix
  const shown = new Int8Array(most).fill(-1)
  const m = new T.Matrix()
  const q = new T.Quat()
  const p = new T.V3()
  const size = new T.V3()
  let from = 1e9
  let to = -1
  function put(i, on) {
    shown[i] = on
    if (!on) m.makeScale(0, 0, 0)
    else m.compose(p, q, size)
    m.toArray(numbers.array, i * 16)
    from = Math.min(from, i)
    to = Math.max(to, i)
  }
  return {
    mesh,
    /** Only what fell or came to rest since the last frame is written. */
    update(field, fresh) {
      if (fresh) shown.fill(-1)
      const { things, bodies, PSIZE, SIZE } = field
      for (let k = 0; k < props.length; k++) {
        const on = things[k * PSIZE] === STANDING ? 1 : 0
        if (shown[k] === on) continue
        const it = props[k]
        const [w, l] = it.kind.foot
        p.set(it.x, it.y + 0.006, it.z)
        q.set(it.q[0], it.q[1], it.q[2], it.q[3])
        size.set((w * 2 + 0.16) * 1.22 * it.scale, 1, (l * 2 + 0.16) * 1.22 * it.scale)
        put(k, on)
      }
      for (let b = 0; b < BODIES; b++) {
        const i = props.length + b
        const o = b * SIZE
        const on = b < field.count && bodies[o + 17] === ASLEEP ? 1 : 0
        if (shown[i] === on) continue
        if (on) {
          const r = field.forms[bodies[o + 15]].reach * bodies[o + 18] * 1.9
          const g = field.find(bodies[o + 13], bodies[o], bodies[o + 2])
          // Flat on the slope, no turn: small things need no more.
          p.set(bodies[o], g.y + 0.006, bodies[o + 2])
          q.set(-g.gz / 2, 0, g.gx / 2, 1).normalize()
          size.set(r, 1, r)
          // What hangs over the edge or lies on another thing has none.
          if (bodies[o + 1] - g.y > r) size.set(0, 0, 0)
        }
        put(i, on)
      }
      if (to < 0) return
      numbers.clearUpdateRanges()
      numbers.addUpdateRange(from * 16, (to - from + 1) * 16)
      numbers.needsUpdate = true
      from = 1e9
      to = -1
    },
    dispose() {
      scene.remove(mesh)
      mesh.dispose()
      geometry.dispose()
      material.dispose()
    },
  }
}
