import { bases, worldVector, envelope } from '../../packages/engine/transforms.mjs'
import { load } from '@veyra-lang/veyra'
import { readTrack, trackSource, trackFrame, stepRate } from '../../packages/engine/motion.mjs'
import {
  readScene,
  sceneMemory,
  sceneSources,
  ordered,
  defaultRules,
} from '../../packages/engine/scene.mjs'

const k = (frame, x = 0, y = 0, z = 0, ease = 'smooth') => ({ frame, x, y, z, ease })
export function preset(name, flat = false) {
  const paths = {
    lift: [k(0), k(36, 0, 0, 0, 'hold'), k(156, 0, 2), k(204, 0, 2, 0, 'hold')],
    ferry: [k(0), k(48, 0, 0, 0, 'hold'), k(276, 4, 0, 0, 'smoother'), k(330, 4, 0, 0, 'hold')],
    arc: [k(0), k(90, 1.65, 2.4, flat ? 0 : 1, 'easeOut'), k(196, 3.8, 0, 0, 'easeIn')],
  }
  return readTrack({ keys: paths[name], mode: 'pingpong' })
}
export function samplePath(input) {
  const track = readTrack(input)
  const source = trackSource(track)
  const vm = source ? load(source, { simd: false }) : null
  const last = track.keys.at(-1)
  const at = (axis, frame) => {
    if (frame === last.frame) return last[axis]
    return vm?.exports['Motion_' + axis + '_at']?.(frame / stepRate) ?? 0
  }
  function position(frame) {
    return { x: at('x', frame), y: at('y', frame), z: at('z', frame) }
  }
  function velocity(axis, frame, reverse = false) {
    const value = vm?.exports['Motion_' + axis + '_velocity']?.(frame / stepRate) ?? 0
    return reverse ? -value : value
  }
  return { track, last, source, at, position, velocity, fold: frame => trackFrame(track, frame) }
}

// The edited path is supplied as a small hypothetical displacement.
// Compute all inherited transforms with the very same Veyra controller.
// No change or preview tick can mutate the open document or its replay.
export function previewScene(input, id) {
  const level = readScene(input)
  const objects = ordered(level),
    index = objects.findIndex(o => o.id === id)
  const target = objects[index]
  if (!target || target.kind === 'player') throw Error('Choose a scenery node to animate.')
  delete target.track
  target.axis = 'none'
  level.script = defaultRules
  level.actions = []
  const vm = load(
    [
      ...sceneSources(level),
      {
        name: 'preview.vey',
        source: `
pub fn preview(frame: int, selected: int, dx: real, dy: real, dz: real) {
    tick = frame
    for i in 0..nodeCount {
        transform(i)
        if i == selected {
            item[i].x += dx
            item[i].y += dy
            item[i].z += dz
        }
    }
}`,
      },
    ],
    { simd: false, fuel: 300000, maxBytes: sceneMemory(level) },
  )
  vm.call('start')
  const frames = bases(objects, level.mode === '2d')
  const vector = point => worldVector(frames.get(target.parent), point)
  const a = vm.arrays
  const center = () => ({ x: a['item.x'][index], y: a['item.y'][index], z: a['item.z'][index] })
  return {
    index,
    objects,
    vm,
    level,
    center,
    origin: center(),
    vector,
    bounds: envelope(target, frames.get(target.id)),
    pose(frame, point) {
      const { x, y, z } = vector(point)
      vm.call('preview', frame, index, x, y, z)
    },
  }
}
