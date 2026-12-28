const get = id => document.getElementById(id)
const data = __RECORDED__
const input = get('input')
const fmt = n => n.toLocaleString('en-US', { maximumFractionDigits: 1 })
let worker, url, timeout, current
function paint(result, origin) {
  const host = get('times')
  host.replaceChildren()
  current = { ...result, origin }
  const top = Math.max(...result.rows.map(r => r.median))
  for (const [i, row] of result.rows.entries()) {
    const item = document.createElement('li')
    const name = document.createElement('span')
    const number = document.createElement('strong')
    const bar = document.createElement('div')
    const fill = document.createElement('i')
    name.textContent = row.name
    number.textContent = fmt(row.median) + ' ns'
    fill.style.width = (100 * row.median) / top + '%'
    fill.style.background = i === 0 ? '#d34419' : '#457667'
    bar.append(fill)
    item.append(name, number, bar)
    host.append(item)
  }
  get('caption').textContent = origin
  get('check').textContent =
    'Every implementation returned ' +
    fmt(result.expected) +
    ' set bits. Each bar is the median of ' +
    result.rounds +
    ' rounds.'
  const base = result.rows[0],
    best = result.rows.slice(1).sort((a, b) => a.median - b.median)[0]
  const gap = (base.median / best.median - 1) * 100
  get('verdict').textContent =
    Math.abs(gap) < 5
      ? 'The Veyra and fastest Rust medians differ by less than 5%.'
      : 'Compared with the fastest Rust implementation here, Veyra took ' +
        fmt(Math.abs(gap)) +
        '% ' +
        (gap > 0 ? 'more' : 'less') +
        ' time.'
}
function stop() {
  worker?.terminate()
  worker = null
  if (url) URL.revokeObjectURL(url)
  url = null
  clearTimeout(timeout)
  get('run').disabled = false
  get('cancel').hidden = true
  input.disabled = false
}
function recorded() {
  stop()
  input.selectedIndex = 0
  get('feedback').textContent = ''
  paint(data.report, data.caption)
}
get('run').onclick = () => {
  stop()
  try {
    const index = input.selectedIndex,
      label = input.options[index].text
    get('feedback').textContent = 'Checking every implementation and warming up the browser…'
    get('run').disabled = true
    input.disabled = true
    get('cancel').hidden = false
    url = URL.createObjectURL(new Blob([__DRIVER__], { type: 'text/javascript' }))
    worker = new Worker(url)
    worker.onmessage = ({ data }) => {
      stop()
      if (data.error) {
        get('feedback').textContent = data.error
        return
      }
      paint(data.result, 'This browser · ' + label)
      get('feedback').textContent = 'Completed locally. Results are not uploaded.'
    }
    worker.onerror = () => {
      stop()
      get('feedback').textContent = 'The browser could not run this SIMD test.'
    }
    worker.postMessage({ input: index, inputs: data.inputs, veyra: data.veyra, rust: data.rust })
    timeout = setTimeout(() => {
      stop()
      get('feedback').textContent =
        'Stopped after 30 seconds. Try again with the tab in the foreground.'
    }, 30000)
  } catch (err) {
    stop()
    get('feedback').textContent = err.message
  }
}
get('cancel').onclick = () => {
  stop()
  get('feedback').textContent = 'Cancelled. The previous results remain visible.'
}
get('baseline').onclick = recorded
get('save').onclick = () => {
  const link = document.createElement('a')
  link.download = 'bit-counts.json'
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(current, null, 2)], { type: 'application/json' }),
  )
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
window.addEventListener('pagehide', stop)
recorded()
