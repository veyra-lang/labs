const $ = id => document.getElementById(id)
const labels = {
  veyra: 'Veyra Build',
  vite: 'Vite',
  webpack: 'webpack',
  rspack: 'Rspack',
  rolldown: 'Rolldown',
  esbuild: 'esbuild',
}
function median(values) {
  const sorted = values.slice().sort((a, b) => a - b)
  return (sorted[Math.floor((values.length - 1) / 2)] + sorted[Math.floor(values.length / 2)]) / 2
}
const duration = ms => ms.toFixed(2) + ' ms'
function node(tag, text, cls) {
  const item = document.createElement(tag)
  if (text !== undefined) item.textContent = text
  if (cls) item.className = cls
  return item
}
function table(container, caption, columns, rows) {
  container.replaceChildren(node('caption', caption))
  const header = container.createTHead().insertRow()
  for (const label of columns) {
    const th = node('th', label)
    th.scope = 'col'
    header.append(th)
  }
  const body = container.createTBody()
  for (const values of rows) {
    const tr = body.insertRow()
    const title = node('th', values[0])
    title.scope = 'row'
    tr.append(title)
    for (const text of values.slice(1)) tr.insertCell().textContent = text
  }
}
export function renderTimings(data) {
  function show() {
    const id = $('project').value
    const project = data.projects.find(item => item.id === id)
    const phase = $('phase').value
    const context = phase === 'context'
    const selected = data.builds.filter(
      row =>
        row.id === id &&
        row.mode === (context ? 'context' : 'production') &&
        row.phase === (context ? 'edit' : phase),
    )
    const series = [...new Set(selected.map(r => r.tool))]
      .map(tool => {
        const values = selected.filter(r => r.tool === tool).sort((a, b) => a.round - b.round)
        const mid = median(values.map(v => v.ms))
        const size = median(values.map(v => v.bytes))
        return {
          tool,
          mid,
          size,
          values,
          label: labels[tool] + ' ' + data.tools[tool === 'rspack' ? '@rspack/core' : tool],
        }
      })
      .sort((a, b) => a.mid - b.mid)
    const max = Math.max(...series.map(s => s.mid))
    $('bars').replaceChildren()
    for (const { tool, label, mid } of series) {
      const row = node('div', undefined, 'bd-bar' + (tool === 'veyra' ? ' bd-main' : ''))
      const track = node('div')
      track.setAttribute('aria-hidden', 'true')
      const mark = node('i')
      mark.style.width = ((mid / max) * 100).toFixed(2) + '%'
      track.append(mark)
      row.append(node('span', label), track, node('strong', duration(mid)))
      $('bars').append(row)
    }
    $('case').textContent = project.detail
    const method = {
      cold: 'Each build starts a new Node.js process and stops after the files are written and the process exits.',
      warm: 'The process stays open. Each tool starts a new one-shot build with unchanged inputs.',
      edit:
        'We change ' + project.changed + ' and run a fresh production build in the same process.',
      context:
        'We change ' +
        project.changed +
        ' and rebuild with a retained context. This separate comparison covers Veyra Build and direct esbuild.',
    }
    $('scope').textContent =
      method[phase] +
      ' The output directory starts empty. ' +
      series[0].values.length +
      ' rounds per tool.'
    const columns = series[0].values.map((_, i) => String(i + 1))
    table(
      $('samples'),
      'Milliseconds per build and median HTML plus JavaScript size',
      ['Tool', ...columns, 'Median', 'Bytes'],
      series.map(s => [
        s.label,
        ...s.values.map(v => v.ms.toFixed(3)),
        s.mid.toFixed(3),
        s.size.toLocaleString('en-US'),
      ]),
    )
  }
  $('project').onchange = show
  $('phase').onchange = show
  show()
  const edits = []
  for (const cadence of ['rapid', 'paced'])
    for (const tool of ['veyra', 'vite']) {
      const values = data.live
        .filter(r => r.tool === tool && r.cadence === cadence)
        .map(r => r.ms)
        .sort((a, b) => a - b)
      edits.push([
        labels[tool],
        cadence === 'rapid' ? 'Rapid' : 'Paced',
        duration(median(values)),
        duration(values[Math.ceil(values.length * 0.9) - 1]),
      ])
    }
  table(
    $('edits'),
    'Live update times in Chromium',
    ['Tool', 'Saves', 'Median', '90th percentile'],
    edits,
  )
}
