import { Sheet } from './sheet.mjs'
import { Series } from './series.mjs'
import { DependencyMap } from './graph.mjs'
import { Vectors } from './vectors.mjs'
import { TextSearch } from './text.mjs'
import { JoinAudit } from './join.mjs'
import { LineDiff } from './diff.mjs'
import { Atlas } from './atlas.mjs'
import { Rig } from './rig.mjs'
import { Profile } from './profile.mjs'
import { Renderer } from './renderer.mjs'

export const views = {
  sheet: Sheet,
  series: Series,
  graph: DependencyMap,
  vectors: Vectors,
  text: TextSearch,
  join: JoinAudit,
  diff: LineDiff,
  atlas: Atlas,
  rig: Rig,
  profile: Profile,
  renderer: Renderer,
}
