import { volumeMembers, volumeMethods } from '../../src/volume.mjs'
export { volumeMembers, volumeMethods }
import { worldLayout } from './world-layout.mjs'
import template from './gen/volume.mjs'

export const volumeReserved = new Set([
  ...volumeMethods,
  ...volumeMembers,
  'stride',
  'plane',
  'slots',
  'cache',
  'shift',
  'colors',
  'write',
  'vertex',
  'face',
  'touch',
  'brush',
])

export function volumeSource(spec) {
  return worldLayout(spec, template)
}
