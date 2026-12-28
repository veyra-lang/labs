export function liveNotice(loop, tr) {
  const update =
    loop.undoInfo?.state === 'before-edit'
      ? tr('Buffer grew. A failed step will restore tick |Буфер вырос. При ошибке вернёмся на шаг ')
      : tr('Rules applied at tick |Правила применены на шаге ')
  return update + loop.tick + '.'
}
export function liveFault(error, loop, tr, draft) {
  const cause = error.cause ?? error
  const reason =
    cause instanceof WebAssembly.RuntimeError && /unreachable/i.test(cause.message)
      ? tr(
          'Check assertions, array bounds and the step budget.|Проверь условия, индексы и лимит работы за шаг.',
        )
      : (cause.message ?? String(cause))
  if (!error.reverted) return reason
  const status = error.progressReverted
    ? tr(
        'Restored the old rules and returned to tick |Игра и прежние правила восстановлены на шаге ',
      )
    : tr(
        'Restored the old rules. Kept progress through tick |Возвращены прежние правила. Сохранён прогресс до шага ',
      )
  const source = draft ? ' ' + tr('Your draft is in Code.|Черновик на вкладке «Код».') : ''
  return status + loop.tick + '.' + source + ' ' + reason
}
