export function liveNotice(loop, tr) {
  const update =
    loop.undoInfo?.state === 'before-edit'
      ? 'Buffer grew. A failed step will restore tick '
      : 'Rules applied at tick '
  return update + loop.tick + '.'
}
export function liveFault(error, loop, tr, draft) {
  const cause = error.cause ?? error
  const reason =
    cause instanceof WebAssembly.RuntimeError && /unreachable/i.test(cause.message)
      ? 'Check assertions, array bounds and the step budget.'
      : (cause.message ?? String(cause))
  if (!error.reverted) return reason
  const status = error.progressReverted
    ? 'Restored the old rules and returned to tick '
    : 'Restored the old rules. Kept progress through tick '
  const source = draft ? ' ' + 'Your draft is in Code.' : ''
  return status + loop.tick + '.' + source + ' ' + reason
}
