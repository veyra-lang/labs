// Only the selected project's copy enters its page. A rebuilt project has no
// published measurement and must not reuse numbers from the release machine.
import { timeLabel } from './measure.mjs'
import { studies } from './studies.mjs'

// Use an extra digit only when rounding hides the difference the caption
// describes. Leave the published measurements and their decisions intact.
function pair(p) {
  const values = [p.optimized, p.scalar]
  let labels
  for (let digits = 2; digits <= 8; digits++) {
    labels = values.map(us => {
      const ms = us >= 1000,
        ns = us < 1
      const value = ms ? us / 1000 : ns ? us * 1000 : us
      const n = ns ? digits - 1 : digits
      const unit = ms ? ' ms' : ns ? ' ns' : ' µs'
      return value.toFixed(n) + unit
    })
    if (labels[0] !== labels[1] || values[0] === values[1]) break
  }
  return labels
}
export function englishStudy(proof) {
  const panel = proof?.panel
  if (
    !panel?.[3] ||
    !validTrial(proof) ||
    proof.optimized === proof.scalar ||
    timeLabel(proof.optimized) !== timeLabel(proof.scalar)
  )
    return panel
  const label = timeLabel(proof.optimized)
  const [optimized, scalar] = pair(proof)
  const tokens = panel[3][1].split(label)
  if (tokens.length !== 3) return panel
  const result = panel.slice()
  result[3] = [panel[3][0], tokens[0] + optimized + tokens[1] + scalar + tokens[2]]
  return result
}
function validTrial(p) {
  return (
    p &&
    Number.isFinite(p.value) &&
    [p.optimized, p.scalar].every(v => Number.isFinite(v) && v > 0) &&
    Array.isArray(p.samples) &&
    p.samples.length > 0 &&
    p.samples.every(Number.isFinite) &&
    Array.isArray(p.scalarSamples) &&
    p.scalarSamples.length === p.samples.length &&
    p.scalarSamples.every(Number.isFinite)
  )
}

// A local rebuild keeps the design and experiment, without attributing
// a timing to code that may have changed since the measurement.
export function studyPanel(id, proof) {
  const note = studies[id]
  if (!note) return undefined
  const [, design, alternative, experiment, limit] = note
  const panel = [
    ['Why Veyra fits', design],
    ['Try it', experiment],
  ]
  if (validTrial(proof) && proof.panel?.length === 6) {
    const published = englishStudy(proof)
    panel.push(published[2], published[3])
  }
  panel.push(['When to use another approach', alternative], ['Limits', limit])
  return panel
}
