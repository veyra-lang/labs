// One result belongs to one draft and the project it was checked against.
// Ordinary edits stay immediate. Once a check fails only an explicit
// decision on that same draft may apply it. A shortcut cannot skip this.
const $ = id => document.getElementById(id)
function report(result, tr) {
  if (result.timeout)
    return tr(
      'The check took too long. Try a smaller test.|Проверка заняла слишком много времени. Сократи тест.',
    )
  if (result.error) {
    const reason = document.documentElement.lang === 'ru' && result.ru ? result.ru : result.error
    return tr('Could not check the draft. |Не удалось проверить черновик. ') + reason
  }
  if (result.ok)
    return result.checks
      ? tr('Passed checks · |Пройдено проверок · ') +
          result.checks +
          tr('. The project starts.|. Проект запускается.')
      : tr(
          'The project starts. No source tests were supplied.|Проект запускается. В исходниках нет тестов.',
        )
  if (result.phase === 'complete' && result.missing)
    return (
      tr('Original tests missing from this draft · |В черновике не сохранены исходные тесты · ') +
      result.missing +
      '\n' +
      result.firstMissing
    )
  const labels = {
    'original tests': 'Failed original tests|Исходные тесты не пройдены',
    'candidate tests': 'Failed draft tests|Тесты черновика не пройдены',
    'public interface': 'Public interface changed|Изменился открытый интерфейс',
    original: 'Could not compile the original|Исходный код не компилируется',
    candidate: 'Could not compile the draft|Черновик не компилируется',
  }
  let problem = result.problem
  const assertion = result.assertion
  if (assertion) {
    const { actual, expected, op } = assertion
    if (op === '==')
      problem = tr('Expected |Ожидалось ') + expected + tr(', got |, получено ') + actual + '.'
    else if (op)
      problem =
        tr('Condition is false · |Условие не выполнено · ') + actual + ' ' + op + ' ' + expected
    else problem = tr('Assertion failed.|Условие теста не выполнено.')
  }
  return [
    tr(labels[result.phase] ?? 'Check failed|Проверка не пройдена'),
    result.title,
    problem,
    ...result.changes,
  ]
    .filter(Boolean)
    .join('\n')
}

export function ruleCheck({ tr, read, workerSource, pause, commit, notify }) {
  const editor = $('editor'),
    validate = $('validate'),
    apply = $('apply'),
    diagnostic = $('diagnostic')
  const guard = document.createElement('dialog')
  guard.id = 'ruleGuard'
  guard.setAttribute('aria-labelledby', 'ruleGuardTitle')
  guard.setAttribute('aria-describedby', 'ruleGuardBody ruleGuardReason')
  guard.innerHTML =
    '<h2 id="ruleGuardTitle"></h2><p id="ruleGuardBody"></p><pre id="ruleGuardReason"></pre><div><button id="keepDraft" autofocus></button><button id="forceApply"></button></div>'
  document.body.append(guard)
  let pending = null,
    checked = null
  function same(a, b) {
    return !!a && a.project === b.project && a.draft === b.draft
  }
  function display(text, ok = false) {
    diagnostic.textContent = text
    diagnostic.classList.toggle('good', ok)
    diagnostic.scrollTop = 0
    if (text) diagnostic.scrollIntoView({ block: 'nearest' })
  }
  function stop() {
    if (!pending) return
    clearTimeout(pending.timer)
    pending.worker?.terminate()
    if (pending.url) URL.revokeObjectURL(pending.url)
    pending = null
  }
  function reset() {
    stop()
    checked = null
    if (guard.open) guard.close()
    display('')
    sync()
  }
  function sync() {
    const current = read()
    if ((pending && !same(pending, current)) || (checked && !same(checked, current))) {
      reset()
      return
    }
    const blocked = !!pending || editor.readOnly
    validate.disabled = blocked
    apply.disabled = blocked || current.draft === current.project[current.key]
    if (checked) diagnostic.textContent = report(checked.result, tr)
  }
  function check() {
    if (pending || editor.readOnly) return
    pause()
    reset()
    $('message').hidden = true
    const job = read()
    pending = job
    sync()
    display(tr('Checking the project and its tests…|Проверяю проект и его тесты…'))
    function finish(result) {
      if (pending !== job) return
      stop()
      if (same(job, read())) {
        checked = { project: job.project, draft: job.draft, result }
        display(report(result, tr), result.ok)
      }
      sync()
    }
    try {
      job.url = URL.createObjectURL(new Blob([workerSource()], { type: 'text/javascript' }))
      const worker = (job.worker = new Worker(job.url))
      worker.onmessage = ({ data }) => finish(data.checked ?? { error: data.error, ru: data.ru })
      worker.onerror = e =>
        finish({ error: e.message || tr('Worker unavailable.|Не удалось запустить проверку.') })
      job.timer = setTimeout(() => finish({ timeout: true }), 10000)
      worker.postMessage({
        op: 'review',
        before: job.project,
        after: { ...job.project, [job.key]: job.draft },
      })
    } catch (error) {
      finish({ error: String(error) })
    }
  }
  function request() {
    sync()
    if (apply.disabled || guard.open) return
    if (!checked || checked.result.ok) {
      commit()
      return
    }
    pause()
    $('ruleGuardTitle').textContent = tr(
      'Apply despite this warning?|Применить код с предупреждением?',
    )
    $('ruleGuardBody').textContent = tr(
      'The current game still uses the previous rules. Applying replaces them with this draft.|В игре действуют прежние правила. При применении черновик заменит их.',
    )
    $('ruleGuardReason').textContent = report(checked.result, tr)
    $('keepDraft').textContent = tr('Keep editing|Вернуться к правке')
    $('forceApply').textContent = tr('Apply anyway|Всё равно применить')
    guard.showModal()
    $('keepDraft').focus()
  }
  guard.onkeydown = ev => {
    if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey || ev.repeat)) ev.preventDefault()
    ev.stopPropagation()
  }
  $('keepDraft').onclick = () => {
    guard.close()
    editor.focus({ preventScroll: true })
  }
  $('forceApply').onclick = () => {
    if (!guard.open) return
    guard.close()
    if (!pending && checked && !checked.result.ok && same(checked, read()) && commit())
      notify(
        tr(
          'Applied without a passing check. Undo to restore the previous rules.|Код применён без успешной проверки. Отмена вернёт прежние правила.',
        ),
        true,
      )
  }
  validate.onclick = check
  apply.onclick = request
  return { sync, reset }
}
