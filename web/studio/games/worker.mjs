import { timingMessage } from '../playtest/worker.mjs'
import { Game, gameSources, readGame } from '@veyra-lang/engine/play'
import { compareRuns } from '@veyra-lang/engine/compare'
import { testRules } from '../rule-worker.mjs'

self.onmessage = ({ data }) => {
  if (timingMessage(data)) return
  try {
    if (data.op === 'review') {
      const checked = testRules(data, gameSources, project => {
        const game = new Game(project)
        try {
          game.frame()
        } finally {
          game.dispose()
        }
      })
      self.postMessage({ checked })
      return
    }
    const before = readGame(data.before),
      after = readGame(data.after)
    if (before.hz !== after.hz) throw Error('Use the same tick rate in both projects.')
    if (before.actions.map(a => a.id).join(' ') !== after.actions.map(a => a.id).join(' '))
      throw Error('The action order changed. Record a new attempt with the same input bindings.')
    const report = compareRuns(
      data.commands,
      () => new Game(before),
      () => new Game(after),
    )
    self.postMessage({ report }, [
      report.changes.buffer,
      ...report.tracks.flatMap(t => [t.before.buffer, t.after.buffer]),
    ])
  } catch (error) {
    self.postMessage({ error: String(error), ru: error?.ru })
  }
}
