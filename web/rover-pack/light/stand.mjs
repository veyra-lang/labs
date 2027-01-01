// How rovers stand on the ground: where a tire touches the road that is drawn,
// how deep it sinks, and what the shader of the road must know to darken the
// ground under every rover.
import { WIDE, LONG, LIFTS, REACH, COURIER, bake, baker } from './bake.mjs'

// A constant shader cost even on a grid of 30. Keep the camera target and
// the closest drivers in the light pass, regardless of starting order.
export const MOST = 6
export function lightSlots(cars, me, eye, slots) {
  if (cars.length <= MOST) return null
  const d = i => (cars[i].x - eye.x) ** 2 + (cars[i].z - eye.z) ** 2
  slots.length = 1
  slots[0] = me
  for (let i = 0; i < cars.length; i++) {
    if (i === me) continue
    const distance = d(i)
    if (slots.length === MOST && distance >= d(slots[MOST - 1])) continue
    let k = Math.min(slots.length, MOST - 1)
    while (k > 1 && distance < d(slots[k - 1])) {
      slots[k] = slots[k - 1]
      k--
    }
    slots[k] = i
  }
  return slots
}
// How deep a loaded tire goes into a surface, in metres. A tire on hard ground
// does not go in: it gets flat below, which looks the same from outside.
//             brick  .   stone sand  mud   snow   ice   wet
const DEPTH = [0.004, 0.004, 0.004, 0.012, 0.014, 0.015, 0.0025, 0.004]
const SOFT = s => s >= 3 && s <= 5
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

/** Height of the road as it is drawn: the triangles of its mesh, not the exact curve. */
export function surface(track, mesh) {
  const at = mesh.geometry.attributes.position.array
  const index = mesh.geometry.index.array
  const rows = track.nodes.length
  const across = Math.round(at.length / 3 / (rows + 1)) - 1
  const known = rows > 0 && across > 0 && (rows + 1) * (across + 1) * 3 === at.length
  const step = track.length / rows
  /** Height at a point of the world near (s, d) of the road. NaN beside it. */
  return (x, z, s, d) => {
    if (!known) return NaN
    const row = Math.floor((((s % track.length) + track.length) % track.length) / step)
    const node = track.nodes[row % rows]
    const col = Math.floor(clamp((d / node.width) * 0.5 + 0.5, 0, 0.99999) * across)
    // The road bends, so the place may lie one cell further.
    for (const r of [0, 1, -1])
      for (const c of [0, 1, -1]) {
        if (col + c < 0 || col + c >= across) continue
        const cell = (((row + r + rows) % rows) * across + col + c) * 6
        for (let t = cell; t < cell + 6; t += 3) {
          const a = index[t] * 3
          const b = index[t + 1] * 3
          const e = index[t + 2] * 3
          const area =
            (at[b + 2] - at[e + 2]) * (at[a] - at[e]) + (at[e] - at[b]) * (at[a + 2] - at[e + 2])
          if (!area) continue
          const u =
            ((at[b + 2] - at[e + 2]) * (x - at[e]) + (at[e] - at[b]) * (z - at[e + 2])) / area
          const v =
            ((at[e + 2] - at[a + 2]) * (x - at[e]) + (at[a] - at[e]) * (z - at[e + 2])) / area
          if (u < -0.001 || v < -0.001 || u + v > 1.001) continue
          return u * at[a + 1] + v * at[b + 1] + (1 - u - v) * at[e + 1]
        }
      }
    return NaN
  }
}

export function stand(T, Data) {
  const uniforms = {
    standAt: {
      value: Array.from({ length: MOST }, () => new T.V4(0, -99, 0, 0)),
    },
    standTurn: {
      value: Array.from({ length: MOST }, () => new T.V4(1, 0, 0, 0)),
    },
    standMap: { value: null },
  }
  const done = new Map()
  let early = baker()
  const known = shape => {
    if (shape === COURIER && early) {
      while (!early.step());
      done.set(shape, early.out)
      early = null
    }
    if (!done.has(shape)) done.set(shape, bake(shape))
    return done.get(shape)
  }
  // The picture of the usual rover is made while the menu waits.
  const idle = () => {
    if (!early) return
    const until = performance.now() + 5
    while (performance.now() < until) if (early.step()) return void known(COURIER)
    setTimeout(idle, 60)
  }
  setTimeout(idle, 400)

  let shapes = []
  let map = null
  /** One picture per kind of rover, one above the other. */
  function shapesOf(list) {
    const kinds = [...new Set(list)]
    const data = new Uint8Array(WIDE * LONG * 4 * kinds.length)
    kinds.forEach((shape, k) => data.set(known(shape), k * WIDE * LONG * 4))
    map?.dispose()
    map = new Data(data, WIDE, LONG * kinds.length)
    map.minFilter = map.magFilter = 1006
    map.needsUpdate = true
    uniforms.standMap.value = map
    shapes = list.map(shape => ({
      row: kinds.indexOf(shape),
      rows: kinds.length,
      shape,
    }))
  }

  /**
   * Before the rovers are placed: `rest` for each wheel is how far the drawn tire
   * moves from the point where the simulation keeps it, `flat` its flat part.
   */
  function place(cars, only, track, height, slots) {
    for (let slot = 0; slot < MOST; slot++) {
      const i = slots?.[slot] ?? slot
      const at = uniforms.standAt.value[slot]
      const turn = uniforms.standTurn.value[slot]
      const car = cars[i]
      if (!car || (only >= 0 && only !== i) || !car.wheels) {
        at.y = -99
        turn.w = 0
        continue
      }
      const shape = shapes[i]?.shape ?? COURIER
      const cy = Math.cos(car.yaw || 0)
      const sy = Math.sin(car.yaw || 0)
      const cp = Math.cos(car.pitch || 0)
      const sp = Math.sin(car.pitch || 0)
      const cr = Math.cos(car.roll || 0)
      const sr = Math.sin(car.roll || 0)
      const upright = cp * cr
      let low = 0
      let gap = 0
      let count = 0
      const turned = track ? (car.yaw || 0) - track.sample(car.s).yaw : 0
      const ct = Math.cos(turned)
      const st = Math.sin(turned)
      for (let w = 0; w < car.wheels.length; w++) {
        const wheel = car.wheels[w]
        const hub = shape.wheels[Math.min(shape.wheels.length - 1, w >> 1)]
        const load = wheel.load ?? 1
        const surface = wheel.surface ?? car.surface ?? 0
        wheel.rest = 0
        wheel.flat = undefined
        if (!Number.isFinite(wheel.contactY) || upright < 0.5) continue
        // Lowest point of the tire in the frame of the rover, then in the world.
        const x = (w % 2 ? 1 : -1) * hub.x
        const y = wheel.travel || 0
        const z = hub.z
        const x1 = x * cr - y * sr
        const y1 = x * sr + y * cr
        const y2 = y1 * cp - z * sp
        const z2 = y1 * sp + z * cp
        let ground = height
          ? height(
              car.x + x1 * cy - z2 * sy,
              car.z + x1 * sy + z2 * cy,
              car.s - z2 * ct - x1 * st,
              car.d + x1 * ct - z2 * st,
            )
          : NaN
        // Bridges and jumps: take the drawn road only where it is the same road.
        if (!(Math.abs(ground - wheel.contactY) < 0.06)) ground = wheel.contactY
        const hold = clamp(load * 6, 0, 1)
        const depth = (DEPTH[surface] ?? 0.004) * clamp(0.5 + load * 0.5, 0, 1.4) * hold
        wheel.rest = ((ground - wheel.contactY) * hold - depth) / upright
        wheel.flat = SOFT(surface) ? 0 : (depth / 0.0015) * 0.9
        low += ground
        gap += Math.max(0, car.y + y2 - ground)
        count++
      }
      if (!count) low = car.y
      else {
        low /= count
        gap /= count
      }
      at.set(car.x, low, car.z, upright < 0.5 ? 9 : gap)
      turn.set(cy, sy, shapes[i]?.row ?? 0, 1 / (shapes[i]?.rows ?? 1))
    }
  }
  return { uniforms, place, shapesOf, dispose: () => map?.dispose() }
}

/** `standing(at)`: x = sky that is left, y = share of it that a tire hides. */
export const STANDING = `
  uniform vec4 standAt[${MOST}];
  uniform vec4 standTurn[${MOST}];
  uniform sampler2D standMap;
  vec2 standing(vec3 at){
    float open=1.,tire=0.;
    for(int i=0;i<${MOST};i++){
      vec3 d=at-standAt[i].xyz;
      if(abs(d.y)<.4&&dot(d.xz,d.xz)<1.5){
        vec4 t=standTurn[i];
        vec2 q=vec2(abs(d.x*t.x+d.z*t.y)/${REACH[0].toFixed(2)},(d.z*t.x-d.x*t.y)/${(REACH[1] * 2).toFixed(2)}+.5);
        if(q.x<1.&&q.y>.0&&q.y<1.){
          q=vec2((q.x*${(WIDE - 1).toFixed(1)}+.5)/${WIDE.toFixed(1)},clamp(q.y,.007,.993));
          vec4 m=textureLod(standMap,vec2(q.x,(q.y+t.z)*t.w),0.);
          float lift=standAt[i].w;
          float hidden=lift<${LIFTS[1].toFixed(2)}
            ?mix(m.r,m.g,lift/${LIFTS[1].toFixed(2)})
            :mix(m.g,m.b,min(1.,(lift-${LIFTS[1].toFixed(2)})/${(LIFTS[2] - LIFTS[1]).toFixed(2)}))/(1.+3.*max(0.,lift-${LIFTS[2].toFixed(2)}));
          float same=1.-smoothstep(.2,.4,abs(d.y));
          open*=1.-hidden*same;
          tire=max(tire,m.a*same*exp(-lift*38.));
        }
      }
    }
    return vec2(open,tire);
  }
`
