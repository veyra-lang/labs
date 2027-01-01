// A frame used to enumerate hundreds of accessors per car twice, once
// before interpolation and once for the view. Read the underlying columns
// directly when the source is a live simulation, including in an online race.
function copier(columns) {
  const keys = Object.keys(columns)
  const values = Object.values(columns)
  return (to, i) => {
    for (let k = 0; k < keys.length; k++) to[keys[k]] = values[k][i]
  }
}

const lerp = (a, b, t) => a + (b - a) * t

// Wheels dominate frame copies on a full grid. Keep their hot fields
// explicit so the JS engine can load each typed array directly.
function writeWheel(to, w, i, from, t, angle) {
  to.travel = from ? lerp(from.travel, w.travel[i], t) : w.travel[i]
  to.omega = from ? lerp(from.omega, w.omega[i], t) : w.omega[i]
  to.load = from ? lerp(from.load, w.load[i], t) : w.load[i]
  to.slip = from ? lerp(from.slip, w.slip[i], t) : w.slip[i]
  to.mud = from ? lerp(from.mud, w.mud[i], t) : w.mud[i]
  to.snow = from ? lerp(from.snow, w.snow[i], t) : w.snow[i]
  to.archMud = from ? lerp(from.archMud, w.archMud[i], t) : w.archMud[i]
  to.archSnow = from ? lerp(from.archSnow, w.archSnow[i], t) : w.archSnow[i]
  to.wet = from ? lerp(from.wet, w.wet[i], t) : w.wet[i]
  to.shed = from ? lerp(from.shed, w.shed[i], t) : w.shed[i]
  to.contactY = from ? lerp(from.contactY, w.contactY[i], t) : w.contactY[i]
  to.bank = from ? lerp(from.bank, w.bank[i], t) : w.bank[i]
  to.grade = from ? lerp(from.grade, w.grade[i], t) : w.grade[i]
  to.turn = from ? lerp(from.turn, w.turn[i], t) : w.turn[i]
  to.spin = from ? angle(from.spin, w.spin[i], t) : w.spin[i]
  to.surface = from ? from.surface : w.surface[i]
  to.rate = from ? from.rate : w.rate[i]
  to.along = from ? from.along : w.along[i]
  to.across = from ? from.across : w.across[i]
  to.toe = from ? from.toe : w.toe[i]
  to.give = from ? from.give : w.give[i]
  to.worn = from ? from.worn : w.worn[i]
  to.nx = from ? from.nx : w.nx[i]
  to.ny = from ? from.ny : w.ny[i]
  to.nz = from ? from.nz : w.nz[i]
}

function frameReader(data, patch, per) {
  const body = copier(data.body)
  return (car, i, to) => {
    body(to, i)
    to.tires = car.tires
    for (let k = 0; k < car.wheels.length; k++) {
      const target = (to.wheels[k] ??= {})
      writeWheel(target, patch, i * per + k)
      target.radius = car.wheels[k].radius
      target.hub = car.wheels[k].hub
    }
    for (let k = 0; k < 5; k++) {
      const joint = car.mast[k]
      const copy = to.mast[k]
      copy.x = joint.x
      copy.y = joint.y
      copy.z = joint.z
    }
    to.mastX = car.mastX
    to.mastZ = car.mastZ
    to.cargo = car.cargo ? Object.assign(to.cargo ?? {}, car.cargo) : null
  }
}

// In between simulation ticks D3/Fs would first copy the whole previous
// pose, then Xf would overwrite each animated field again through a getter.
// Read the live columns for the moving fields, copy the rest just once.
function interpolate(columns, fields, skip) {
  const moving = fields.filter(key => columns[key] && !skip.includes(key))
  const vals = moving.map(key => columns[key])
  const fixed = Object.keys(columns).filter(key => !fields.includes(key) && !skip.includes(key))
  return (to, from, i, k) => {
    for (let m = 0; m < fixed.length; m++) {
      const key = fixed[m]
      to[key] = from[key]
    }
    for (let m = 0; m < moving.length; m++) {
      const key = moving[m],
        left = from[key]
      to[key] = left + (vals[m][i] - left) * k
    }
  }
}
function betweenFrames(data, patch, per) {
  let body
  return function (car, i, to, from, k, length, between, pose, angle) {
    body ??= interpolate(data.body, pose, ['s', 'yaw', 'pitch', 'roll', 'heading'])
    body(to, from, i, k)
    const ds = data.body.s[i] - from.s
    to.s = (length + from.s + (ds - Math.round(ds / length) * length) * k) % length
    to.tires = from.tires
    between(to, from, car, k)
    for (let w = 0; w < from.wheels.length; w++) {
      const old = from.wheels[w]
      const current = (to.wheels[w] ??= {})
      const at = i * per + w
      writeWheel(current, patch, at, old, k, angle)
      current.hub = old.hub
      current.radius = old.radius
    }
    for (let j = 0; j < 5; j++) {
      const l = from.mast[j],
        r = car.mast[j],
        m = to.mast[j]
      m.x = l.x + (r.x - l.x) * k
      m.y = l.y + (r.y - l.y) * k
      m.z = l.z + (r.z - l.z) * k
    }
    to.mastX = from.mastX + (car.mastX - from.mastX) * k
    to.mastZ = from.mastZ + (car.mastZ - from.mastZ) * k
    to.cargo = from.cargo ? Object.assign(to.cargo ?? {}, from.cargo) : null
    if (to.cargo && car.cargo) {
      const a = from.cargo,
        b = car.cargo
      for (const key of ['x', 'y', 'z']) to.cargo[key] = a[key] + (b[key] - a[key]) * k
      for (const key of ['yaw', 'pitch', 'roll']) to.cargo[key] = angle(a[key], b[key], k)
    }
  }
}

/** The methods stay out of snapshots and out of object spreads. */
export function frames(data, patch, cars, per) {
  const copy = frameReader(data, patch, per)
  const mix = betweenFrames(data, patch, per)
  for (const [i, car] of cars.entries())
    Object.defineProperties(car, {
      readFrame: { value: to => copy(car, i, to) },
      mixFrame: {
        value: (to, from, k, length, between, pose, angle) =>
          mix(car, i, to, from, k, length, between, pose, angle),
      },
    })
}
