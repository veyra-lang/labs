// No second inference or invented tokens. Values arrive from the
// worker that interpreted the current question and the live query.
export function walkthrough(listing, fields, labels, rerun) {
  const $ = id => document.getElementById(id)
  const { spans, sources, shapes } = listing
  const steps = [
    [
      'decode',
      'Decode',
      'Read the question once. Choose a measure first. If it is supported, feed each choice back in to choose the next field.',
    ],
    [
      'advance',
      'Tokens',
      'Each token ID selects a row of signed eight-bit weights. The scale converts it back to a vector. Position changes how much earlier words influence the next choice.',
    ],
    [
      'attend',
      'Attention',
      'Each head compares the current token with earlier keys, turns scores into weights and mixes their values. The chart shows one head at one step. It does not explain the entire prediction.',
    ],
    [
      'block',
      'Layers',
      'Each layer mixes information across tokens and then transforms each feature. The value below measures the size of the hidden vector at each layer for the final model step.',
    ],
    [
      'decide',
      'Choices',
      'Compare the allowed options for this field. Keep the highest score and the runner-up. The percentage is relative to the available options.',
    ],
    [
      'query',
      'Calculation',
      'A second module checks the filters, selects rows and calculates the answer. Editing an order runs this step again. The model never reads the table.',
    ],
  ]
  let selected = 0,
    live = null
  const item = (tag, text, kind) => {
    const node = document.createElement(tag)
    node.textContent = text
    if (kind) node.className = kind
    return node
  }
  const buttons = steps.map(([id, label], i) => {
    const b = item('button', label)
    b.type = 'button'
    b.dataset.step = id
    b.onclick = () => {
      selected = i
      render(true)
    }
    $('trace-steps').append(b)
    return b
  })
  const code = $('trace-code')
  const percent = n => (100 * n).toFixed(1) + '%'
  function writeCode(text) {
    code.replaceChildren()
    const lex =
      /\/\/[^\n]*|\b(?:fn|pub|for|in|return|var|if|else|let|assert|guard|true|false|int|real|double|bool|[0-9]+(?:\.[0-9]+)?)\b|\b[A-Za-z_][\w]*(?=\()/g
    let pos = 0
    for (const t of text.matchAll(lex)) {
      const value = t[0]
      const c = value.startsWith('//')
        ? 'comment'
        : /^\d/.test(value)
          ? 'digit'
          : text[t.index + value.length] === '('
            ? 'call'
            : 'control'
      code.append(text.slice(pos, t.index), item('span', value, c))
      pos = t.index + value.length
    }
    code.append(text.slice(pos))
    code.parentElement.scrollTop = 0
  }
  function render(show) {
    const [id, , help] = steps[selected]
    const { name, body, number } = spans[id]
    if (show) {
      for (const [i, b] of buttons.entries()) b.setAttribute('aria-pressed', String(i === selected))
      $('trace-help').textContent = help
      $('source-name').textContent = name + ' · ' + id + '()'
      $('source-name').href =
        'https://github.com/veyra-lang/labs/blob/main/examples/ledger/' +
        name +
        '#L' +
        number +
        '-L' +
        (number + body.split('\n').length - 1)
      $('copy-code').textContent = 'Copy'
      writeCode(body)
    }
    if (!live) return
    const { model, reply, rows, results, question } = live
    const out = $('trace-live')
    const decoded = reply.plan[0] ? 6 : 1
    out.replaceChildren()
    if (show) out.scrollTop = 0
    const note = text => out.append(item('p', text))
    const row = (name, value) => {
      const box = item('div', '', 'live-row')
      box.append(item('span', name), item('b', value))
      out.append(box)
    }
    $('trace-question').textContent = question
    if (id === 'decode') {
      row('Model', model === 'large' ? 'Qwen3 · 441M' : 'Ledger · 7.2M')
      row('Input tokens', reply.used)
      row('Transformer layers', reply.activations.length)
      row('Decisions', decoded)
      row('Inference', reply.ms.toFixed(2) + ' ms')
    } else if (id === 'advance') {
      note('Token IDs in order, including the final boundary')
      out.append(item('div', reply.tokenIds.join('  '), 'token-strip'))
      let index = 0
      for (const [word, n] of reply.words) {
        row(word, reply.tokenIds.slice(index, index + n).join(' · '))
        index += n
      }
      row('Boundary', reply.tokenIds.at(-1))
      if (reply.unknown.length) note('Unknown words · ' + reply.unknown.join(', '))
    } else if (id === 'attend') {
      note('Last layer · first head · last decoder step')
      const peak = Math.max(1e-10, ...reply.attention)
      const bars = item('div', '', 'trace-bars')
      reply.attention.forEach((v, i) => {
        const b = item('i', '')
        b.style.height = Math.max(2, (100 * v) / peak) + '%'
        b.title = 'Position ' + (i + 1) + ' · ' + percent(v)
        bars.append(b)
      })
      out.append(bars)
      const i = reply.attention.indexOf(peak)
      row('Highest weight', 'Position ' + (i + 1) + ' · ' + percent(peak))
      note(
        reply.used +
          ' question tokens and ' +
          (reply.attention.length - reply.used) +
          ' prior choices',
      )
    } else if (id === 'block') {
      reply.activations.forEach((v, i) => row('Layer ' + (i + 1), v.toFixed(4)))
    } else if (id === 'decide') {
      for (let i = 0; i < decoded; i++) {
        row(labels[i], fields[i][reply.plan[i]] + ' · ' + percent(reply.likelihood[i]))
        out.append(item('small', 'Next highest · ' + fields[i][reply.runnerUp[i]]))
      }
    } else {
      row('Rows in table', rows)
      if (!results.length) note('No answer to display. Check the selected measure and the filters.')
      else
        for (const entry of results)
          row(
            entry.name || 'Result',
            entry.value === null
              ? 'No value'
              : entry.value.toLocaleString('en-US', { maximumFractionDigits: 2 }),
          )
    }
  }
  $('save-code').onclick = () => {
    const file = spans[steps[selected][0]].name
    const text =
      file === 'query.vey' ? sources[file] : shapes[live?.model ?? 'small'] + '\n' + sources[file]
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = file
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  }
  $('copy-code').onclick = async () => {
    try {
      await navigator.clipboard.writeText(code.textContent)
      $('copy-code').textContent = 'Copied'
    } catch {
      const range = document.createRange()
      range.selectNodeContents(code)
      const sel = getSelection()
      sel.removeAllRanges()
      sel.addRange(range)
      $('copy-code').textContent = 'Selected'
    }
  }
  $('rerun').onclick = rerun
  render(true)
  return (reply, model, question, rows, results) => {
    live = reply ? { reply, model, question, rows, results } : null
    render(false)
  }
}
