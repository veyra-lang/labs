// Shared by the live solo grid and the server checking its inputs.
import { rivalKinds } from './kinds.mjs'
import { rivals } from './rivals.mjs'
import { nearest } from './shop.mjs'
import { rival as flag } from './flag.mjs'
import { worthOf } from './forecast.mjs'
import { botPlate } from './plates.mjs'

export function soloRivals(n, skill, seed, mine, road, weather) {
  const hold = weather && !weather.idle ? tire => worthOf(weather, tire) : null
  const kits = rivals(n, skill, seed, mine.build, road, hold)
  const bodies = rivalKinds(n, seed, mine)
  return kits.map((build, i) => ({
    ...nearest(build),
    ...bodies[i],
    build,
    flag: flag(i + 1, seed),
    ...(n > 5 ? { plate: botPlate(i, mine.skin) } : {}),
  }))
}
