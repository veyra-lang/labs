// Preparing a prompt and checking a reply are local operations. The user
// chooses the assistant and decides which source text leaves the browser.
export function pair({ worker, editor, replace }) {
  const $ = id => document.getElementById(id)
  const modal = $('assistant'),
    answer = $('proposal'),
    goal = $('goal')
  let accepted, original, latest, timer, active, workerURL
  function stop() {
    if (workerURL) {
      URL.revokeObjectURL(workerURL)
      workerURL = undefined
    }
    if (active) {
      active.terminate()
      active = undefined
    }
    clearTimeout(timer)
    $('prepare').disabled = false
    $('verify').disabled = false
  }
  function status(label, bad = false) {
    $('pair-status').textContent = label
    $('pair-status').classList.toggle('bad', bad)
  }
  function stale() {
    accepted = undefined
    $('repair').hidden = true
    $('use-answer').textContent = 'Use proposal'
    $('use-answer').disabled = true
    $('case-report').replaceChildren()
    $('changes').replaceChildren()
    $('delta').hidden = true
    $('delta').open = false
    $('more-diff').onclick = null
  }
  function parseReply(raw) {
    const wrapper = raw.trim().match(/^```(?:veyra|vey)?\s*\n([\s\S]*?)\n```$/i)
    return wrapper ? wrapper[1] + '\n' : raw
  }
  function run(job, data, done) {
    stop()
    workerURL = URL.createObjectURL(new Blob([worker], { type: 'text/javascript' }))
    try {
      active = new Worker(workerURL)
    } catch (e) {
      stop()
      status(e.message, true)
      return
    }
    const request = active
    $('prepare').disabled = $('verify').disabled = true
    status('Checking locally…')
    active.onmessage = ({ data }) => {
      if (active !== request) return
      stop()
      if (data.error) status(data.error, true)
      else done(data)
    }
    active.onerror = () => {
      stop()
      status('The checker stopped unexpectedly. Your original is unchanged.', true)
    }
    timer = setTimeout(() => {
      stop()
      status('The checker reached the five-second limit.', true)
    }, 5000)
    active.postMessage({ job, source: original, ...data })
  }
  function prepare() {
    if (!goal.value.trim()) return status('Write a short goal for the change.', true)
    run('task', { goal: goal.value }, data => {
      $('task-text').value = data.prompt
      $('copy-prompt').disabled = false
      $('prompt-details').hidden = false
      status(
        data.errorNote
          ? 'The task includes the current problem. Review the text before copying.'
          : 'Task ready. Review the text before copying.',
      )
    })
  }
  function changes(delta) {
    const summary = $('change-count'),
      host = $('changes'),
      more = $('more-diff')
    $('delta').hidden = false
    more.hidden = true
    if (delta.omitted) {
      summary.textContent =
        'Review lines ' +
        delta.first +
        '–' +
        delta.last +
        ' in the proposal. This range is too large for the inline comparison.'
      return
    }
    summary.textContent = delta.rows.length
      ? delta.added + ' added · ' + delta.removed + ' removed · Show changes'
      : 'No line changes'
    if (!delta.rows.length) return
    function fill(all = false) {
      host.replaceChildren()
      const rows = all ? delta.rows : delta.rows.slice(0, 40)
      for (const row of rows) {
        const line = document.createElement('div')
        line.className = row.op
        const mark = document.createElement('b')
        mark.textContent = (row.op === 'insert' ? '+' : '−') + ' ' + row.line
        const source = document.createElement('span')
        source.textContent = row.text || ' '
        line.append(mark, source)
        host.append(line)
      }
      more.hidden = all || delta.rows.length <= 40
    }
    more.onclick = () => fill(true)
    fill()
  }
  function show(report, source) {
    const problem = report.diagnostic ?? report.checks.find(v => !v.ok)?.diagnostic
    const box = $('case-report')
    function row(name, tag = 'p') {
      const el = document.createElement(tag)
      el.textContent = name
      box.append(el)
    }
    if (report.repair) {
      row(report.repair.note)
      row(report.repair.original.message)
      $('use-answer').textContent = 'Use repair'
    }
    if (!report.ok && report.phase === 'original' && report.diagnostic) {
      $('repair').hidden = false
      row(
        'The original does not compile. Check as repair keeps every test we can parse. If parsing fails, only the proposal can be checked.',
      )
    }
    if (!report.ok) status('Stopped during ' + report.phase + '. Original kept.', true)
    else if (report.repair)
      status(
        report.checks.length
          ? 'The repair passed the available tests.'
          : 'The proposal compiles. No tests were available.',
      )
    else
      status(
        report.checks.length
          ? 'The proposal passed the recorded checks.'
          : 'No tests found. Only compilation and the public interface were checked.',
      )
    if (problem)
      row(
        [
          problem.file + ' · ' + problem.line + ' · ' + problem.code,
          problem.message,
          problem.excerpt,
          problem.hint,
        ]
          .filter(Boolean)
          .join('\n'),
        'pre',
      )
    const replay = report.checks.find(v => v.replay)?.replay
    if (replay) {
      row(replay.summary)
      row(replay.source, 'pre')
    }
    for (const c of report.changes.slice(0, 12)) row(c.kind + ' · ' + c.name + ' ' + c.reason)
    for (const which of ['original', 'candidate']) {
      const list = report.checks.filter(row => row.group === which)
      if (list.length)
        row(
          (which === 'original' ? 'Existing' : 'Proposed') +
            ' tests · ' +
            list.filter(v => v.ok).length +
            ' of ' +
            list.length +
            ' passed',
        )
    }
    if (report.storage)
      row(
        'Array data · ' +
          report.storage.original +
          ' B before, ' +
          report.storage.candidate +
          ' B after.',
      )
    if (report.ok && report.candidate) {
      if (report.candidate.length > 65536) {
        row(
          'The combined program is too long for this editor. Use veyra review with -o merged.vey locally.',
        )
        return
      }
      source = report.candidate.replace(/\r\n?/g, '\n')
      answer.value = source
      row(
        'Restored ' +
          report.tests.restored +
          ' original test' +
          (report.tests.restored === 1 ? '' : 's') +
          ' in the checked proposal. Review the complete text above before applying.',
      )
    }
    if (report.ok) {
      accepted = source
      $('use-answer').disabled = false
    }
  }
  function verify(repair = false) {
    const candidate = parseReply(answer.value)
    stale()
    if (!candidate.trim()) return status('Paste a complete Veyra module to check.', true)
    run('review', { candidate, repair }, data => {
      if (parseReply(answer.value) !== candidate) return
      show(data.report, candidate)
      changes(data.change)
    })
  }
  function open() {
    original = editor.value
    stale()
    goal.value =
      'Preserve the public interface. Explain what happens at the first boundary, then add a test for it.'
    answer.value = ''
    $('task-text').value = ''
    $('prompt-details').hidden = true
    $('copy-prompt').disabled = true
    modal.showModal()
    prepare()
  }
  $('pair').onclick = open
  $('exit-pair').onclick = () => modal.close()
  $('prepare').onclick = prepare
  $('verify').onclick = () => verify()
  $('repair').onclick = () => verify(true)
  $('reuse').onclick = () => {
    answer.value = original
    stale()
    answer.focus()
  }
  answer.oninput = () => {
    stop()
    stale()
    status('Proposal edited. Check it before applying.')
  }
  goal.oninput = () => {
    stop()
    stale()
    $('task-text').value = ''
    $('copy-prompt').disabled = true
    $('prompt-details').hidden = true
    status('Prepare a task for the new goal.')
  }
  $('copy-prompt').onclick = async () => {
    try {
      await navigator.clipboard.writeText($('task-text').value)
      status('Copied. Use your preferred assistant, then paste its proposal below.')
    } catch {
      $('prompt-details').open = true
      $('task-text').select()
      status('Selected. Use the copy command on your device.')
    }
  }
  $('use-answer').onclick = () => {
    if (!accepted || accepted !== parseReply(answer.value) || editor.value !== original) return
    latest = original
    modal.close()
    replace(accepted)
    $('undo-proposal').hidden = false
  }
  $('undo-proposal').onclick = () => {
    if (latest == null) return
    replace(latest)
    reset()
  }
  function reset() {
    stop()
    latest = undefined
    if (modal.open) modal.close()
    $('undo-proposal').hidden = true
  }
  modal.onclose = stop
  return { reset }
}
