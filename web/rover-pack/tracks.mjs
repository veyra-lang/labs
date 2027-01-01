// The circuits: their shape, their ideas, what moves on them.
// Called once, after the hooks in pack.mjs exist. It may add hooks and wrap old ones.
import { MELT, MELT_SAVE, circuit, entry, known, version } from './course/index.mjs'
import { COURSE_COUNT } from './course/catalog.mjs'
import { live } from './course/live.mjs'
import { around } from './course/math.mjs'
import { guide } from './course/pilot.mjs'
import { crossings, works } from './works.mjs'

export { circuit, entry, known }

/**
 * A best time belongs to one version of a road. When a road has changed, the times on the
 * old one leave the lists and stay in `book.past`. Medals, stars and credits stay.
 * `book` is the profile of the pack, `save` the one of the game. Returns what it moved.
 */
export function renew(book, save, version, count = COURSE_COUNT) {
  const moved = []
  for (let id = 0; id < count; id++) {
    const now = version(id)
    const was = book.roads[id] || 0
    if (!now || was === now) continue
    // Some imported saves predate the version map but still have the
    // original Grey Melt lap and ghost. The start and distance are unchanged.
    if (id === MELT && !was && now === MELT_SAVE) {
      book.roads[id] = now
      continue
    }
    const laps = [book.laps[id], save.pace?.[id]].filter(t => t > 0)
    const race = save.records?.[id]
    if (laps.length) book.past[id + '@' + was] = Math.min(...laps)
    if (race) book.past['r' + id + '@' + was] = race
    if (laps.length || race) moved.push({ id, was, now })
    for (const list of [book.laps, book.times, book.by, save.pace, save.records]) delete list?.[id]
    book.roads[id] = now
  }
  return moved
}

export function tracks(host, pack) {
  let road = null // the elements of the circuit whose scenery stands
  let drawn = null
  // Cached simulation maps must not keep the renderer or terrain meshes
  // alive after their stage has been disposed.
  const unmount = pack.unmount
  pack.unmount = () => {
    unmount?.()
    if (drawn && road) {
      if (drawn.land === road.land) delete drawn.land
      if (drawn.verge === road.verge) delete drawn.verge
    }
    drawn = road = null
  }
  pack.tracks = {
    version,
    /** Before the scenery is laid out: where the road is a bridge. */
    begin(scene) {
      road = null
      if (scene.track.shapes) crossings(scene.track)
    },
    /** The layout stands: the land and the edges of the road follow the elements. */
    laid(scene) {
      const { track } = scene
      if (!track.shapes) return
      road = works(host.T, host.W, scene)
      drawn = track
      track.land = road.land
      track.verge = road.verge
      let low = Infinity
      for (const a of track.nodes) low = Math.min(low, a.floor)
      scene.seaLevel = Math.min(low - 0.9, -0.79)
      // Nothing stands on a bridge, under it or in a cut beside the road.
      const { clear } = scene
      scene.clear = (p, room) => {
        if (!clear(p, room)) return false
        for (const c of road.cuts) {
          const a = track.sample((c.s + c.e) / 2)
          const reach = (c.e - c.s) / 2 + 1 + (room ?? 0)
          const along = (p.x - a.x) * Math.sin(a.yaw) - (p.z - a.z) * Math.cos(a.yaw)
          const side = (p.x - a.x) * Math.cos(a.yaw) + (p.z - a.z) * Math.sin(a.yaw)
          if (Math.abs(along) < reach && Math.abs(side) < a.width + 9) return false
        }
        if (track.decked)
          for (let k = 0; k < track.nodes.length; k += 4) {
            const a = track.nodes[k]
            if (a.deck && (a.x - p.x) ** 2 + (a.z - p.z) ** 2 < (a.width + 1 + (room ?? 0)) ** 2)
              return false
          }
        return true
      }
    },
    build: () => road?.still(),
    /** Rows of the road that something else draws, because they move, lie under water. */
    sunk: (track, s) =>
      track.shapes?.some(l => l.moving && around(s - l.s, track.length) < l.length) ? 1.4 : 0,
  }
  const { effects } = pack
  pack.effects = (cars, me, time, dt) => {
    effects(cars, me, time, dt)
    road?.update(time)
  }
  const own = host.profile?.()
  if (own) {
    const moved = renew(pack.profile, own, version)
    if (moved.length) {
      // The ghost of an old road would drive through walls: it moves to the history too.
      for (const { id, was } of moved)
        host.store('ghost-' + id).then(line => {
          if (!line) return
          host.store(`ghost-${id}@${was}`, line)
          host.store('ghost-' + id, null)
        })
    }
    pack.save()
    host.credit(0) // writes the save of the game
  }

  /** Water, walls and moving things of a circuit act on a race; its bots know the way. */
  pack.road = (race, track, options) =>
    track.shapes && !race.fallen ? live(race, track, options) : race
  const wrap = pack.wrap
  pack.wrap = (race, track, plan, alive, skill, players, seed, laps) =>
    wrap(
      plan ? pack.road(race, track, { skill, seed, from: plan.from }) : race,
      track,
      plan,
      alive,
      skill,
      players,
      seed,
      laps,
    )

  /** Where the help with steering aims, in metres from the middle of the road. */
  pack.lead = (track, s, d) => {
    if (!track.shapes) return 0
    const w = Math.max(0.3, track.sample(s).width - 0.9)
    return guide(track, s, Math.max(-w, Math.min(w, d)))
  }
}
