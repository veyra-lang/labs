// Cameras the pack adds: the opening flight, trackside television and photos.
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const smooth = t => ((t = clamp(t)), t * t * (3 - 2 * t))
const mix = (a, b, t) => a + (b - a) * t
export const INTRO = 4.4
const SHOTS = ['post', 'ahead', 'post', 'high', 'post', 'behind']
const RIDES = {
  ahead: { ahead: 2.9, up: 0.72, side: 1, fov: 44 },
  high: { ahead: -3.6, up: 3.1, side: -1, fov: 46 },
  behind: { ahead: -2.3, up: 0.55, side: -1, fov: 50 },
}

export function director(T, track) {
  const from = new T.V3()
  const look = new T.V3()
  const home = new T.V3()
  const turn = new T.Quat()
  let post = null
  const posts = []
  const every = Math.max(9, track.length / Math.round(track.length / 17))
  for (let s = every / 2; s < track.length; s += every) {
    const at = track.sample(s)
    // Stand on the outside of the bend.
    const next = track.sample(s + 6)
    const bend = Math.sin(next.yaw - at.yaw)
    const side = bend > 0.02 ? -1 : bend < -0.02 ? 1 : posts.length % 2 ? 1 : -1
    const p = track.sample(s, side * (at.width - 0.2))
    posts.push({
      s,
      x: p.x,
      y: p.y + (posts.length % 3 === 1 ? 2.4 : 0.55 + (posts.length % 2) * 0.5),
      z: p.z,
    })
  }
  const place = (camera, x, y, z, a, b, c, fov) => {
    camera.position.set(x, y, z)
    camera.up.set(0, 1, 0)
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }
    camera.lookAt(look.set(a, b, c))
    camera.updateMatrixWorld()
  }
  const past = car => {
    const d = post.s - car.s
    return d - Math.round(d / track.length) * track.length
  }
  let shot = null
  let ride = null
  const wide = camera => (camera.aspect < 0.87 ? 1.32 : 1)

  return {
    /** t runs from 0 to 1 while the grid waits. */
    intro(camera, cars, me, t) {
      home.copy(camera.position)
      turn.copy(camera.quaternion)
      const fov = camera.fov
      const car = cars[me]
      if (t < 0.5) {
        const k = smooth(t / 0.5) * 0.9 + (t / 0.5) * 0.1
        const s = mix(30, 9, k)
        const at = track.sample(s, mix(-0.6, 0.5, k) * track.sample(s).width * 0.5)
        const to = track.sample(Math.max(0, s - 9))
        place(
          camera,
          at.x,
          at.y + mix(3.1, 1.15, k),
          at.z,
          to.x,
          to.y + 0.35,
          to.z,
          52 * wide(camera),
        )
      } else if (t < 0.86) {
        const k = smooth((t - 0.5) / 0.36)
        const a = car.yaw + mix(2.5, 3.9, k)
        const r = mix(1.75, 1.3, k) * (camera.aspect < 0.87 ? 1.35 : 1)
        place(
          camera,
          car.x - Math.sin(a) * r,
          car.y + mix(0.32, 0.62, k),
          car.z + Math.cos(a) * r,
          car.x,
          car.y + 0.36,
          car.z,
          44 * wide(camera),
        )
      } else {
        const k = smooth((t - 0.86) / 0.14)
        const a = car.yaw + mix(3.9, Math.PI * 2, k)
        from.set(car.x - Math.sin(a) * 1.9, car.y + 0.9, car.z + Math.cos(a) * 1.9)
        camera.position.lerpVectors(from, home, k)
        camera.lookAt(look.set(car.x, car.y + 0.4, car.z))
        camera.quaternion.slerp(turn, k)
        camera.updateMatrixWorld()
      }
      void fov
    },
    /** Television: the nearest post ahead keeps the shot until it is passed. */
    tv(camera, cars, me, time, reset) {
      const car = cars[me]
      const gap = p => {
        const d = p.s - car.s
        return d - Math.round(d / track.length) * track.length
      }
      if (reset || !post || gap(post) < -7 || gap(post) > 16) {
        post = posts.reduce((a, b) => (Math.abs(gap(b) - 6) < Math.abs(gap(a) - 6) ? b : a))
      }
      const d = Math.hypot(car.x - post.x, car.z - post.z, car.y - post.y)
      const fov = clamp((Math.atan(1.15 / Math.max(0.6, d)) * 360) / Math.PI, 13, 66) * wide(camera)
      place(
        camera,
        post.x,
        post.y + Math.sin(time * 1.3) * 0.01,
        post.z,
        car.x,
        car.y + 0.32,
        car.z,
        fov,
      )
    },
    /** After the finish: posts beside the road, and between them a camera that rides along. */
    show(camera, cars, me, time, dt, reset, calm) {
      const car = cars[me]
      if (reset || !shot) shot = { k: 0, until: time + 4.5 }
      const kind = calm ? 'post' : SHOTS[shot.k % SHOTS.length]
      const lost = kind === 'post' && post && past(car) < -5
      if (time > shot.until || lost) {
        shot = { k: shot.k + 1, until: time + 5.5 }
        ride = null
        reset = true
      }
      const now = calm ? 'post' : SHOTS[shot.k % SHOTS.length]
      if (now === 'post') return this.tv(camera, cars, me, time, reset)
      // It rides on a cable along the road, so bumps and slides do not shake it.
      const { ahead, up, fov, side } = RIDES[now]
      const at = track.sample(car.s + ahead)
      const room = Math.max(0, at.width - 0.45)
      const d = clamp((car.d ?? 0) * 0.5 + side * room * 0.55, -room, room)
      const p = track.sample(car.s + ahead, d)
      const to = { x: p.x, y: p.y + up, z: p.z, a: car.x, b: car.y + 0.34, c: car.z }
      const soft = reset || !ride ? 1 : 1 - Math.exp(-dt * 7)
      ride ??= { ...to }
      for (const n in to) ride[n] += (to[n] - ride[n]) * (n < 'd' ? Math.min(1, soft * 2) : soft)
      ride.y = Math.max(ride.y, p.y + 0.3)
      place(camera, ride.x, ride.y, ride.z, ride.a, ride.b, ride.c, fov * wide(camera))
    },
    /** The last metres: low beside the road behind the line, on the rover and its rival. */
    line(camera, cars, me, rival, t) {
      const a = cars[me]
      const b = cars[rival] ?? a
      const here = track.sample(0)
      const side = Math.sign((a.d ?? 0) + (b.d ?? 0)) || 1
      const p = track.sample(mix(5.2, 3.4, smooth(t)), -side * (here.width - 0.35))
      // Look between the two; when the rival is far away, more at the rover.
      const apart = Math.hypot(a.x - b.x, a.z - b.z)
      const share = 0.5 * clamp(1.4 - apart / 5)
      const x = mix(a.x, b.x, share)
      const y = mix(a.y, b.y, share)
      const z = mix(a.z, b.z, share)
      const d = Math.max(1.2, Math.hypot(x - p.x, z - p.z))
      const wanted = 0.6 + Math.min(apart, 2.6) * 0.46
      const fov = clamp((Math.atan(wanted / d) * 360) / Math.PI, 9, 58) * wide(camera)
      place(camera, p.x, p.y + 0.42, p.z, x, y + 0.3, z, fov)
    },
    /** Photo: an orbit the player turns by hand. */
    photo(camera, cars, me, p) {
      const car = cars[me]
      const a = car.yaw + p.yaw
      const r = p.distance * wide(camera)
      const y = Math.max(0.12, Math.sin(p.pitch) * r)
      const f = Math.cos(p.pitch) * r
      place(
        camera,
        car.x - Math.sin(a) * f,
        car.y + 0.28 + y,
        car.z + Math.cos(a) * f,
        car.x,
        car.y + 0.34 + p.lift,
        car.z,
        p.fov,
      )
      if (p.tilt) camera.rotateZ(p.tilt)
      camera.updateMatrixWorld()
    },
  }
}
