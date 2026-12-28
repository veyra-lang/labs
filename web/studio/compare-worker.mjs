import { testRules } from './rule-worker.mjs'
import { sceneSources } from '../../packages/engine/scene.mjs'
import { TileMap } from '../../packages/engine/tiles/index.mjs'
import { timingMessage } from './playtest/worker.mjs'
import { Stage } from '../../packages/engine/runtime.mjs'
import { compareRuns } from '../../packages/engine/compare.mjs'

// A comparison uses fresh instances with their own budgets. The parent
// disposes the worker on close or timeout, including during compilation.
self.onmessage = ({ data }) => {
  if (timingMessage(data)) return
  try {
    if (data.op === 'review') {
      const checked = testRules(data, sceneSources, scene => new Stage(scene).dispose())
      self.postMessage({ checked })
      return
    }
    if (data.tileChart) {
      self.postMessage({ id: data.id, chart: new TileMap(data.tileChart).verify() })
      return
    }
    const report = compareRuns(
      data.commands,
      () => new Stage(data.before),
      () => new Stage(data.after),
    )
    self.postMessage({ report }, [
      report.changes.buffer,
      ...report.tracks.flatMap(t => [t.before.buffer, t.after.buffer]),
    ])
  } catch (error) {
    self.postMessage({ id: data.id, error: String(error), ru: error?.ru })
  }
}
