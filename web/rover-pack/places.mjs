// Every place in the published game that the pack changes. Each area has its own file.
import * as core from './places/core.mjs'
import * as accounts from './places/accounts.mjs'
import * as garage from './places/garage.mjs'
import * as ground from './places/ground.mjs'
import * as world from './places/world.mjs'
import * as online from './places/online.mjs'
import * as menus from './places/menus.mjs'
import * as paint from './places/paint.mjs'
import * as parts from './places/parts.mjs'
import * as smash from './places/smash.mjs'
import * as tracks from './places/tracks.mjs'
import * as physics from './places/physics.mjs'
import * as light from './places/light.mjs'
import * as perf from './places/perf.mjs'
import * as sound from './places/sound.mjs'
import * as weather from './places/weather.mjs'
import * as editor from './places/editor.mjs'
import * as music from './places/music.mjs'
import * as drama from './places/drama.mjs'
import * as types from './places/types.mjs'
import * as survival from './places/survival.mjs'
import * as flag from './places/flag.mjs'
import * as touch from './places/touch.mjs'
import * as graphics from './places/graphics.mjs'
import * as replay from './places/replay.mjs'
import * as language from './places/language.mjs'

const areas = [
  core,
  accounts,
  garage,
  ground,
  world,
  online,
  menus,
  paint,
  parts,
  smash,
  tracks,
  physics,
  light,
  perf,
  sound,
  weather,
  editor,
  music,
  drama,
  types,
  survival,
  flag,
  touch,
  graphics,
  replay,
  language,
]
export const places = areas.flatMap(a => a.places)
export const skies = core.skies
export const extras = areas.map(a => a.host ?? '').join('')
