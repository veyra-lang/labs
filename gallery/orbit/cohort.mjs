// The ring belongs to Veyra. The renderer and CSV exporter walk it oldest first,
// then append the current frame if it is newer than the last recorded sample.
export function samples({ exports: e, arrays: a }) {
  const count = e.records.value,
    limit = a['epoch.time'].length
  const indices = Array.from(
    { length: count },
    (_, i) => (e.cursor.value - count + limit + i) % limit,
  )
  if (e.selected.value > 0 && e.time.value > e.latest.value) indices.push(-1)
  return indices
}

const axes = ['x', 'y', 'z']

export function trajectories(vm) {
  const { exports: e, arrays: a } = vm
  const slots = a['epoch.time'].length,
    group = a['twin.id'].length
  const path = axes.map(k => a['path.' + k]),
    alone = axes.map(k => a['path.a' + k])
  const primary = axes.map(k => a['star.' + k]),
    alternate = axes.map(k => a['twin.' + k])
  const ids = a['twin.id']
  function read(out, j, i, frame, both) {
    if (frame < 0) {
      const live = both === !!e.companion.value
      const input = live ? primary : alternate,
        k = live ? ids[i] : i
      for (let d = 0; d < 3; d++) out[j + d] = input[d][k]
    } else {
      const data = both ? path : alone
      for (let d = 0; d < 3; d++) out[j + d] = data[d][frame * group + i]
    }
  }
  function geometry(both, lines, points, frames = samples(vm)) {
    let j = 0
    for (let i = 0; i < e.selected.value; i++) {
      read(points, i * 3, i, -1, both)
      for (let k = 1; k < frames.length; k++) {
        read(lines, j, i, frames[k - 1], both)
        read(lines, j + 3, i, frames[k], both)
        j += 6
      }
    }
    return j / 3
  }
  function csv() {
    const out = [
      'sample,time,star_id,both_x,both_y,both_z,alone_x,alone_y,alone_z,distance,gravity,orbit,active_cores,start_time',
    ]
    const pos = new Float64Array(6)
    for (const [sample, index] of samples(vm).entries()) {
      const time = index < 0 ? e.time.value : a['epoch.time'][index]
      const gravity = index < 0 ? e.gravity.value : a['epoch.gravity'][index]
      for (let j = 0; j < e.selected.value; j++) {
        read(pos, 0, j, index, true)
        read(pos, 3, j, index, false)
        const distance = Math.hypot(pos[0] - pos[3], pos[1] - pos[4], pos[2] - pos[5])
        out.push(
          [
            sample,
            time,
            ids[j],
            ...pos,
            distance,
            gravity,
            e.reach.value,
            1 + e.companion.value,
            e.forkTime.value,
          ].join(','),
        )
      }
    }
    return out.join('\n') + '\n'
  }
  return { slots, group, geometry, csv }
}
