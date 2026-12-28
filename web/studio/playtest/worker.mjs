import { Playtest } from '../../../packages/engine/playtest/index.mjs'

// The comparison worker already contains the Veyra compiler. One instance
// lives for as long as the dialog. The host can terminate it mid-compile.
let study
export function timingMessage(data) {
  if (data?.op !== 'timing') return false
  const { job, request, field, step, change, tick } = data
  const send = message => self.postMessage({ request, ...message })
  const options = { field, step, progress: progress => send({ progress }) }
  try {
    if (job === 'open' || job === 'scan') {
      if (job === 'open') {
        study?.dispose()
        study = new Playtest(data.project, data.commands)
      }
      const scan = study.scan(options)
      send({
        payload: {
          scan,
          actions: study.actions,
          fields: study.fields,
          ticks: study.ticks,
          hz: study.hz,
          original: study.original,
        },
      })
    } else if (job === 'grid') {
      send({ payload: study.grid(change.action, change.index, options) })
    } else if (job === 'compare') {
      const payload = study.compare(change, { fields: data.fields })
      self.postMessage({ request, payload }, [
        payload.changes.buffer,
        ...payload.tracks.flatMap(row => [row.before.buffer, row.after.buffer]),
      ])
    } else if (job === 'views') {
      send({ payload: study.views(change, tick) })
    } else if (job === 'file') {
      const { test, goal, replay } = study.capture(change, options)
      if (!['goal', 'test', 'replay'].includes(data.kind)) throw TypeError('Unknown export.')
      send({
        payload:
          data.kind === 'replay' ? JSON.stringify(replay) : data.kind === 'goal' ? goal : test,
      })
    } else throw TypeError('Unknown input timing request.')
  } catch (error) {
    send({ error: String(error.message).slice(0, 350) })
  }
  return true
}
