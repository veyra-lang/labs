import { instantiate } from '@veyra-lang/veyra'
import { loadState, saveState, stateHash, stateParts } from '../app/state.mjs'
import { navKernel } from './source.mjs'
import { bytes } from './bytes.mjs'
import { assemble } from './layout.mjs'
export { navKernel }
export { navLimits } from './layout.mjs'

/** The kernel with your capacities, followed by your own Veyra code. */
export function navSource(logic = '', limits = {}) {
  return assemble(navKernel, logic, limits)
}

const far = 1e6
const diagonals = ['never', 'open', 'one', 'always']
function scalar(value, name, min = -far, max = far) {
  if (!Number.isFinite(value) || value < min || value > max)
    throw RangeError(name + ' must be a number from ' + min + ' through ' + max + '.')
  return value
}
function integer(value, name, min, max) {
  if (!Number.isInteger(value) || value < min || value > max)
    throw RangeError(name + ' must be an integer from ' + min + ' through ' + max + '.')
  return value
}
function point(value, name) {
  if (!value || value.length !== 2) throw TypeError(name + ' must be a point [x, z].')
  return [scalar(value[0], name), scalar(value[1], name)]
}
// A box may turn around Y only. The kernel takes the cosine and the sine.
function heading(rotation, yaw = 0) {
  if (!rotation) return [Math.cos(scalar(yaw, 'yaw')), Math.sin(yaw)]
  const [x, y, z, w] = rotation
  const size = Math.hypot(x, y, z, w)
  if (!(size > 0.001) || Math.hypot(x, z) > size * 0.02)
    throw RangeError('Navigation takes boxes that stand upright.')
  const a = 2 * Math.atan2(y, w)
  return [Math.cos(a), Math.sin(a)]
}

export function bindNav(vm) {
  const e = vm?.exports,
    a = vm?.arrays
  if (typeof e?.nvPath !== 'function' || !a?.nvCost || !a['nvPoint.x'])
    throw TypeError('Expected an instantiated Veyra navigation module with metadata.')
  const parts = stateParts(vm)
  const get = key => e[key].value
  const capacity = Object.freeze({
    cells: a.nvCost.length,
    fields: a.nvFieldAt.length,
    blockers: a['nvBlocker.kind'].length,
    points: a['nvPoint.x'].length,
  })
  const slot = f => integer(f, 'field', 0, capacity.fields - 1)
  function walk(fn, from, to) {
    const n = fn(...point(from, 'from'), ...point(to, 'to'))
    if (!n) return null
    return {
      points: Array.from({ length: n }, (_, i) => [a['nvPoint.x'][i], a['nvPoint.z'][i]]),
      reached: !!get('nvFound'),
      cost: get('nvTotal') / 58,
      length: get('nvLength'),
      visited: get('nvVisited'),
    }
  }
  const nav = {
    vm,
    /** Zero-copy arrays with one entry per cell, row by row along X. */
    cells: Object.freeze({ weight: a.nvCost, busy: a.nvBusy, floor: a.nvFloor }),
    capacity,
    get width() {
      return get('nvWide')
    },
    get depth() {
      return get('nvDeep')
    },
    get version() {
      return get('nvVersion')
    },
    get overflow() {
      return !!get('nvOverflow')
    },
    get hash() {
      return stateHash(vm, parts)
    },
    reset({
      width = 64,
      depth = 64,
      size = 1,
      x = 0,
      z = 0,
      diagonal = 'open',
      smooth = true,
      reach = 4,
    } = {}) {
      if (!diagonals.includes(diagonal))
        throw RangeError('Choose diagonal from ' + diagonals.join(', ') + '.')
      integer(width, 'width', 1, 1024)
      integer(depth, 'depth', 1, 1024)
      if (width * depth > capacity.cells)
        throw RangeError(width + ' × ' + depth + ' exceeds ' + capacity.cells + ' cells.')
      e.nvReset(width, depth, scalar(x, 'x'), scalar(z, 'z'), scalar(size, 'size', 0.001, 1000))
      e.nvRules(diagonals.indexOf(diagonal), smooth ? 1 : 0)
      e.nvReach.value = integer(reach, 'reach', 0, 64)
    },
    cell(x, z) {
      return e.nvCell(...point([x, z], 'point'))
    },
    centre(cell) {
      integer(cell, 'cell', 0, nav.width * nav.depth - 1)
      return [e.nvCellX(cell), e.nvCellZ(cell)]
    },
    open: cell => !!e.nvOpen(cell),
    /** Weight 0 is a wall, 1 plain ground and 64 the slowest way. */
    set(cell, weight) {
      integer(cell, 'cell', 0, nav.width * nav.depth - 1)
      e.nvSet(cell, integer(weight, 'weight', 0, 64))
    },
    weigh({ position, size, weight }) {
      const [x, z] = point(position, 'position'),
        [w, d] = point(size, 'size')
      e.nvWeigh(x, z, w / 2, d / 2, integer(weight, 'weight', 1, 64))
    },
    /** Read rows of text: # is a wall, a digit a weight, anything else plain. */
    draw(rows, options = {}) {
      const width = rows[0]?.length ?? 0
      if (rows.some(row => row.length !== width)) throw RangeError('Use rows of equal length.')
      nav.reset({ ...options, width, depth: rows.length })
      rows.forEach((row, z) =>
        [...row].forEach((c, x) => {
          const weight = c === '#' ? 0 : /[1-9]/.test(c) ? Number(c) : 1
          e.nvSet(z * width + x, weight)
        }),
      )
    },
    build({ boxes = [], heights, climb = 0.5, radius = 0, headroom = 2, keep } = {}) {
      const total = nav.width * nav.depth
      scalar(climb, 'climb', 0)
      scalar(radius, 'radius', 0, get('nvSize') * 32)
      scalar(headroom, 'headroom', 0)
      const solid = boxes.map(({ position, size, rotation, yaw }) => {
        if (position?.length !== 3 || size?.length !== 3)
          throw TypeError('A box needs position and size with three numbers each.')
        return [...position, ...size.map(v => v / 2), ...heading(rotation, yaw), headroom].map(v =>
          scalar(v, 'box'),
        )
      })
      if (heights && heights.length !== total)
        throw RangeError('Expected ' + total + ' heights, one for each cell.')
      e.nvEmpty()
      if (heights)
        for (let i = 0; i < total; i++)
          if (heights[i] !== null && Number.isFinite(heights[i])) a.nvFloor[i] = heights[i]
      // From low to high, so that a bridge finds the ground below it.
      solid.sort((p, q) => p[1] - p[4] - (q[1] - q[4]))
      for (const box of solid) e.nvBox(...box)
      const open = e.nvBuild(climb, radius)
      return keep ? e.nvKeep(...point(keep, 'keep')) : open
    },
    see: (from, to) => !!e.nvSee(...point(from, 'from'), ...point(to, 'to')),
    path: (from, to) => walk(e.nvPath, from, to),
    approach: (from, to) => walk(e.nvApproach, from, to),
    block({ position, size, radius, rotation, yaw }) {
      const [x, z] = point(position, 'position')
      const id =
        radius === undefined
          ? e.nvBlockBox(
              x,
              z,
              ...point(size, 'size').map(v => scalar(v, 'size', 0) / 2),
              ...heading(rotation, yaw),
            )
          : e.nvBlockCircle(x, z, scalar(radius, 'radius', 0))
      if (id < 0) throw RangeError('Obstacle capacity exhausted.')
      return id
    },
    /** Returns true if the obstacle moved far enough to change the grid. */
    move(id, position, { rotation, yaw } = {}) {
      const [x, z] = point(position, 'position')
      if (!a['nvBlocker.kind'][id]) throw RangeError('Obstacle ' + id + ' does not exist.')
      const [cos, sin] =
        rotation || yaw !== undefined
          ? heading(rotation, yaw)
          : [a['nvBlocker.cos'][id], a['nvBlocker.sin'][id]]
      return !!e.nvMove(id, x, z, cos, sin)
    },
    unblock(id) {
      if (!e.nvUnblock(id)) throw RangeError('Obstacle ' + id + ' does not exist.')
    },
    /** Point a field at one or more goals. Returns the number of cells that reach one. */
    flow(field, goals) {
      slot(field)
      e.nvFieldClear(field)
      for (const goal of goals) e.nvFieldGoal(field, ...point(goal, 'goal'))
      return e.nvFieldFlood(field)
    },
    /** Spread the same goals again after the grid changed. */
    refresh(field) {
      if (!e.nvFieldOld(slot(field))) return false
      e.nvFieldFlood(field)
      return true
    },
    steer(field, position) {
      const go = !!e.nvSteer(slot(field), ...point(position, 'position'))
      const left = get('nvLeftCost')
      return {
        direction: go ? [get('nvToX'), get('nvToZ')] : [0, 0],
        left: left < 0 ? Infinity : left / 58,
      }
    },
    snapshot: () => saveState(parts),
    restore: saved => loadState(parts, saved),
  }
  return nav
}

/** Capacities of createNav. Compile navSource for other sizes. */
export const readyNavLimits = Object.freeze({
  cells: 16384,
  fields: 4,
  blockers: 256,
  points: 512,
})
let module
/** A ready grid for JavaScript games. Needs no compiler, also in a browser. */
export function createNav(options) {
  module ??= new WebAssembly.Module(Uint8Array.from(atob(bytes), c => c.charCodeAt(0)))
  const nav = bindNav(instantiate(module))
  nav.reset(options)
  return nav
}
