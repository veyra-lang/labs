// Called only by the two isolated editor workers. The diagnostic summary
// crosses the worker boundary. Debug histories and source stay in the worker.
import { review } from '../../src/review.mjs'

export function testRules({ before, after }, sources, start) {
  const combined = project =>
    sources(project)
      .map(m => m.source)
      .join('\n')
  const result = review(combined(before), combined(after), {
    maxBytes: 4 * 1048576,
    budget: 10000000,
  })
  if (result.ok) start(after)
  const failed = result.checks.find(test => !test.ok)
  const issue = result.diagnostic ?? failed?.diagnostic
  const missing = result.tests?.missing ?? []
  return {
    ok: result.ok && !missing.length,
    phase: result.phase,
    checks: result.checks.length,
    title: failed?.title,
    problem: issue?.message,
    assertion:
      issue?.code === 'V3003'
        ? { op: issue.operator, actual: issue.actual, expected: issue.expected }
        : null,
    missing: missing.length,
    firstMissing: missing[0],
    changes: result.changes.slice(0, 5).map(change => change.name + ' ' + change.reason),
  }
}
