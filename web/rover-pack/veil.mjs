// Nothing stands between the chase camera and your rover. The part of a rival
// that would hide it, or that comes too near to the camera, dissolves into
// points: no sorting, the depth buffer stays right, and so does the shadow.
// Only in the chase camera of a race, never in replays, television or photos.

/** GLSL. How much of a place one may see, 0..1. All places in the world. */
const SEEN = `
uniform vec4 veil;
float veiled(vec3 place) {
  vec3 a = place-cameraPosition, b = veil.xyz-cameraPosition;
  // How far along the line of sight, 1 at your rover, and how far beside it.
  float t = dot(a,b)/dot(b,b);
  vec3 off = (a-b*t)/max(t,0.06);
  // Above your rover the road ahead is on the picture: masts must not stand there.
  if(off.y>0.0) off.y *= 0.5;
  float beside = max(smoothstep(0.4,0.75,length(off)),smoothstep(0.82,0.97,t));
  return min(beside,smoothstep(1.3,1.8,length(a)));
}
`
/** Leave out points in a fixed order of 4 x 4, first of all, before any light is counted. */
const CUT = `void main() {
  {
    vec2 q = floor(mod(gl_FragCoord.xy,4.0)), h = floor(q*0.5);
    float order = fract(h.x*0.5+h.y*h.y*0.75)*0.25+fract(q.x*0.5+q.y*q.y*0.75);
    if(veiled((-vViewPosition-viewMatrix[3].xyz)*mat3(viewMatrix))<=order+0.03125) discard;
  }
`
/** The shader of a rover with holes. */
export const holes = fragment => SEEN + fragment.replace('void main() {', CUT)

const step = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
/** The same as in the shader, for what is no part of the body: signs, fire, light. */
export function seen(x, y, z, eye, who) {
  const ax = x - eye.x
  const ay = y - eye.y
  const az = z - eye.z
  const bx = who.x - eye.x
  const by = who.y - eye.y
  const bz = who.z - eye.z
  const t = (ax * bx + ay * by + az * bz) / (bx * bx + by * by + bz * bz || 1)
  const far = Math.max(t, 0.06)
  const up = (ay - by * t) / far
  const off = Math.hypot((ax - bx * t) / far, up > 0 ? up * 0.5 : up, (az - bz * t) / far)
  const beside = Math.max(step(0.4, 0.75, off), step(0.82, 0.97, t))
  return Math.min(beside, step(1.3, 1.8, Math.hypot(ax, ay, az)))
}
/** Can any part of a rover at this place be hidden? Its parts are less than 1.3 m from there. */
export function close(x, y, z, eye, who) {
  const ax = x - eye.x
  const ay = y - eye.y
  const az = z - eye.z
  const far = Math.hypot(ax, ay, az)
  if (far < 3.1) return true
  const bx = who.x - eye.x
  const by = who.y - eye.y
  const bz = who.z - eye.z
  const long = Math.hypot(bx, by, bz) || 1
  if (far > long + 1.3) return false
  const t = (ax * bx + ay * by + az * bz) / long
  return t > 0 && Math.sqrt(Math.max(0, far * far - t * t)) < 2.8
}

export function veil(host, pack) {
  const { T } = host
  const who = new T.V3()
  const left = []
  let eye = null
  let mine = -1
  const old = pack.eye
  pack.eye = (camera, cars, me, cam, ...rest) => {
    const out = old?.(camera, cars, me, cam, ...rest)
    const race = host.race()
    const car = cars[me]
    const on = cam === 0 && car && race && !race.results && !race.watch && !(race.countdown > 3.02)
    eye = on ? camera.position : null
    mine = me
    if (on) who.set(car.x, car.y + 0.36, car.z)
    return out
  }

  pack.veil = {
    /** How much is left of rover i, 0..1: its name, its fire and its lamps go with it. */
    left: i => left[i] ?? 1,
    /**
     * A second material for the rover at `root`, the same but with holes. It is
     * used only while the rover is in the way, so that the usual one stays free
     * of `discard`: that would cost time on phones, all the time.
     */
    over(root, material) {
      const kept = material.userData
      material.userData = {}
      const made = material.clone()
      material.userData = kept
      const value = new T.V4(0, 0, 0, 1)
      made.customProgramCacheKey = () => material.customProgramCacheKey() + '-veil'
      made.onBeforeCompile = (shader, renderer) => {
        material.onBeforeCompile(shader, renderer)
        shader.uniforms.veil = { value }
        shader.fragmentShader = holes(shader.fragmentShader)
      }
      // One small mesh of each sort, for the first picture behind the loading
      // screen: it builds the shaders. They are gone before the race begins.
      const first = new T.Group()
      first.visible = false
      const sorts = new Set()
      root.traverse(o => {
        if (o.material !== material) return
        const sort = (o.isInstancedMesh ? 1 : 0) + (o.instanceColor ? 2 : 0)
        if (sorts.has(sort)) return
        sorts.add(sort)
        const m = sort ? new T.Instanced(o.geometry, made, 1) : new T.Mesh(o.geometry, made)
        if (sort > 1) m.instanceColor = o.instanceColor
        first.add(m)
      })
      root.add(first)
      let on = false
      const open = o => {
        if (o.material === material) o.material = made
      }
      const shut = o => {
        if (o.material === made) o.material = material
      }
      return {
        /** Before each picture; i: the number of the rover in the race. Returns what is left of it. */
        step(i) {
          if (first.parent) {
            for (const m of first.children) if (m.isInstancedMesh) m.dispose()
            root.remove(first)
          }
          const p = root.position
          const near = !!eye && i !== mine && close(p.x, p.y + 0.4, p.z, eye, who)
          if (near) value.set(who.x, who.y, who.z, 1)
          // New parts may have come since the last picture, so look at all of them.
          if (near) root.traverse(open)
          else if (on) root.traverse(shut)
          on = near
          if (!near) return (left[i] = 1)
          // The tail counts too: there are the fire and the lamps.
          const x = Math.sin(root.rotation.y) * 0.4
          const z = Math.cos(root.rotation.y) * 0.4
          return (left[i] = Math.min(
            seen(p.x, p.y + 0.4, p.z, eye, who),
            seen(p.x + x, p.y + 0.4, p.z + z, eye, who),
          ))
        },
        dispose() {
          root.traverse(shut)
          made.dispose()
        },
      }
    },
  }
}
