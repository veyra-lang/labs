// Install only the measured totals and trial metadata, never candidate code.
export function showExam(projects, paired, save) {
  const byId = id => document.getElementById(id)
  const select = byId('exam-track')
  const names = new Map([
    ['mlx-community/Qwen2.5-Coder-1.5B-Instruct-4bit', 'Qwen2.5 Coder 1.5B'],
    ['mlx-community/Qwen3-4B-Instruct-2507-4bit', 'Qwen3 4B'],
    ['mlx-community/SmolLM3-3B-4bit', 'SmolLM3 3B'],
  ])
  const best = Math.max(...projects.models.map(m => m.scores.veyra.feedback.solved))
  byId('exam-link').textContent = 'Local model results · best with feedback ' + best + '/30'
  if (paired)
    for (const [value, name] of [
      ['veyra', 'Veyra'],
      ['moonbit', 'MoonBit'],
      ['zig', 'Zig'],
    ]) {
      select.add(new Option(name + ' · 30 expressions', value))
    }
  select.parentElement.hidden = !paired
  const table = byId('exam-scores')
  function show() {
    const edit = select.value === 'projects'
    const data = edit ? projects : paired
    const lang = edit ? 'veyra' : select.value
    byId('exam-title').textContent = edit
      ? 'How often did the edit pass?'
      : 'How often did the expression pass?'
    const body = document.createElement('tbody')
    const order = data.models.toSorted(
      (a, b) => b.scores[lang].feedback.solved - a.scores[lang].feedback.solved,
    )
    for (const { model, scores } of order) {
      const row = document.createElement('tr')
      const title = document.createElement('th')
      title.scope = 'row'
      title.textContent = names.get(model) ?? model
      row.append(title)
      for (const condition of data.conditions) {
        const { solved, total, percent, meanRounds } = scores[lang][condition]
        const cell = document.createElement('td')
        const rate = document.createElement('span')
        rate.textContent = solved + '/' + total
        cell.append(rate)
        const label = document.createElement('small')
        label.textContent = percent + '%'
        cell.append(label)
        if (condition === 'feedback') {
          const detail = document.createElement('small')
          detail.textContent = meanRounds.toFixed(2) + ' tries'
          cell.append(detail)
        }
        row.append(cell)
      }
      body.append(row)
    }
    table.tBodies[0].replaceWith(body)
    byId('exam-note').textContent = edit
      ? 'Each task asks for one edit to a Veyra function. The answer must preserve its signature, pass the original tests and pass new checks that expose the old behavior.'
      : 'Each language gets the same 30 rules. Each answer must be a short integer expression that compiles to WebAssembly and passes 2,116 input pairs. The expression tasks are separate from the project edits.'
    byId('exam-download').onclick = () =>
      save(
        'veyra-' + select.value + '-results.json',
        JSON.stringify(data, null, 2) + '\n',
        'application/json',
      )
  }
  select.addEventListener('change', show)
  show()
}
