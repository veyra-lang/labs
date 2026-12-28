import { assetLimits as limits, fail } from './bounds.mjs'

const modes = new Set(['loop', 'once', 'pingpong', 'pose'])
const keys = new Set(['index', 'mode', 'speed', 'offset', 'moving', 'airborne', 'face'])
function invalidClip() {
  fail(
    'Choose an animation in this GLB. Use a speed from 0.1 to 4 and a non-negative offset in seconds.',
    'Выбери анимацию из этого GLB, скорость от 0,1 до 4 и неотрицательное начальное время в секундах.',
  )
}
function indexOf(value, info) {
  if (!Number.isInteger(value) || value < 0 || value >= limits.clips) invalidClip()
  if (info && !info.clips?.[value])
    fail(
      'The attached file does not have this clip. Switch the clip off before replacing the artwork.',
      'В прикреплённом файле нет такой анимации. Сначала отключи её или выбери другой файл.',
    )
  return value
}
export function readClip(raw, kind, info) {
  if (
    !raw ||
    typeof raw !== 'object' ||
    Array.isArray(raw) ||
    Object.keys(raw).some(k => !keys.has(k))
  )
    invalidClip()
  const { index, mode = 'loop', speed = 1, offset = 0 } = raw
  if (
    !modes.has(mode) ||
    !Number.isFinite(speed) ||
    speed < 0.1 ||
    speed > 4 ||
    !Number.isFinite(offset) ||
    offset < 0 ||
    offset > limits.clipSeconds
  )
    invalidClip()
  const clip = { index: indexOf(index, info) }
  if (mode !== 'loop') clip.mode = mode
  if (speed !== 1) clip.speed = speed
  if (offset !== 0) clip.offset = offset
  if (
    mode === 'pose' &&
    (speed !== 1 || (info && Math.fround(offset) > info.clips[index].duration))
  )
    invalidClip()
  for (const key of ['moving', 'airborne', 'face']) {
    if (raw[key] === undefined) continue
    if (kind !== 'player' || mode === 'pose') invalidClip()
    if (key !== 'face') clip[key] = indexOf(raw[key], info)
    else if (typeof raw.face !== 'boolean') invalidClip()
    else if (raw.face) clip.face = true
  }
  return clip
}
// A re-exporter may change clip order. Prefer a unique, stable name.
// Anonymous or duplicate names keep their exact slot only. Never guess a
// new binding when the action has disappeared.
export function remapClip(settings, before, after) {
  const clip = readClip(settings, 'player', before)
  for (const key of ['index', 'moving', 'airborne']) {
    if (clip[key] === undefined) continue
    const id = clip[key]
    const { name } = before.clips[id]
    const matches = after.clips.filter(c => c.name === name)
    if (name && matches.length === 1 && before.clips.filter(c => c.name === name).length === 1)
      clip[key] = matches[0].index
    else if (after.clips[id]?.name !== name)
      fail(
        'A selected animation is missing from this replacement. Keep its clip names or disable animation on the affected objects and components first.',
        'В новом файле нет выбранной анимации. Сохрани имена клипов или сначала отключи анимацию у связанных объектов и компонентов.',
      )
  }
  return readClip(clip, 'player', after)
}

export function poseBudget() {
  return {
    instances: limits.scenePoses,
    vertices: limits.poseVertices,
    triangles: limits.poseTriangles,
    nodes: limits.poseNodes,
    tracks: limits.poseTracks,
    bytes: 12 * 1024 * 1024,
  }
}
export function accountPose(left, info) {
  left.instances--
  left.vertices -= info.vertices
  left.triangles -= info.triangles
  left.nodes -= info.poseNodes
  left.bytes -= info.poseBytes
  left.tracks -= Math.max(...info.clips.map(c => c.channels))
  if (Object.values(left).some(v => v < 0))
    fail(
      'Reduce animated copies. The scene supports 64 poses, 160,000 posed vertices, 100,000 triangles, 4,096 animated nodes and 4,096 active tracks within 12 MiB.',
      'Уменьши число моделей с анимацией. Лимиты сцены — 64 позы, 160 000 вершин, 100 000 треугольников, 4096 узлов, 4096 дорожек и 12 МиБ для поз.',
    )
}

// Use the simulation tick as the only clock. Switching an actor between
// states samples the same absolute phase as a direct seek into that state.
export function clipFrame(clips, clip, tick, state = {}) {
  if (!Number.isSafeInteger(tick) || tick < 0 || tick > 2147483647)
    fail('Use a non-negative simulation tick.', 'Нужен целый неотрицательный номер шага.')
  const vx = state.vx ?? 0,
    vz = state.vz ?? 0
  if (!Number.isFinite(vx) || !Number.isFinite(vz)) invalidClip()
  const moving = vx * vx + vz * vz > 0.0144
  // Before the first simulation step contact flags have not been sampled.
  // Show the chosen resting clip in the editor and at the start of replay.
  const flight = tick > 0 && (state.grounded === false || state.grounded === 0)
  const index = (flight ? clip.airborne : moving ? clip.moving : undefined) ?? clip.index
  const source = clips[index]
  if (!source) invalidClip()
  const { duration } = source
  const mode = clip.mode ?? 'loop'
  const time = (clip.offset ?? 0) + (mode === 'pose' ? 0 : (tick / 120) * (clip.speed ?? 1))
  let seconds = 0
  if (duration > 0) {
    if (mode === 'loop' || mode === 'pingpong') {
      // An exported 0.6 s clip has a float32 duration of 0.60000002384.
      // If the nearest whole tick describes that same float, use the
      // exact tick period, even after millions of cycles. Other clips
      // keep the duration authored in the file.
      const nearest = Math.round(duration * 120)
      const span = Math.fround(nearest / 120) === duration ? nearest : duration * 120
      const cycle = mode === 'pingpong' ? 2 * span : span
      const start = (clip.offset ?? 0) * 120
      const phase = (start + tick * (clip.speed ?? 1)) % cycle
      seconds = Math.min(phase, mode === 'pingpong' ? cycle - phase : span) / 120
    } else seconds = Math.min(duration, time)
  }
  return { index, seconds: Math.fround(seconds), yaw: clip.face && moving ? Math.atan2(vx, vz) : 0 }
}
export function actorState(vm) {
  const e = vm.exports
  return { grounded: !!e.grounded.value, vx: e.vx.value, vz: e.vz.value }
}
export function modelFrame(info, settings, tick, state = {}) {
  return clipFrame(info.clips, readClip(settings, 'player', info), tick, state)
}
export function frozenClip(info, settings, tick, state = {}) {
  const { index, seconds } = modelFrame(info, settings, tick, state)
  return readClip({ index, mode: 'pose', offset: seconds }, 'decor', info)
}
