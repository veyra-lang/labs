import { saveFile } from './lab.mjs'
import { readWing, sampleWing, saveWing, wingLimit } from './relay.mjs'

const $ = id => document.getElementById(id)

// Keep at most one checked flight. An old file picker must never overwrite
// a more recent selection or change a race already in progress.
export function wingRoom(sim, change, begin) {
  let wing = null,
    ownFile = null,
    revision = 0
  const picker = $('wingFile'),
    note = $('wingFeedback')
  const idle = note.textContent
  const course = () => Number($('wingCourse').value)
  const stock = () => sim.profile === sim.sources.profile
  const status = (message, warn = false) => {
    note.textContent = message
    note.classList.toggle('warn', warn)
  }
  function preview(value, name) {
    wing = value
    const route = document.createDocumentFragment(),
      misses = []
    // Plot the original pilot's lateral line at each gate. A dropped point
    // remains visible even when the second pilot completes a faster leg.
    const make = (tag, attrs) => {
      const el = document.createElementNS('http://www.w3.org/2000/svg', tag)
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v))
      return el
    }
    const line = make('svg', {
      viewBox: '0 0 288 33',
      preserveAspectRatio: 'none',
      'aria-hidden': true,
    })
    const tracePath = []
    for (const [i, mark] of value.gates.entries()) {
      const x = 6 + 12 * i
      const y = Math.max(4, Math.min(29, 16.5 - (value.at(i + 1, i).x - 24) * 0.22))
      tracePath.push(x + ',' + y)
      const pip = make(
        mark < 0 ? 'path' : 'circle',
        mark < 0
          ? {
              d: 'M -3 -3 L 3 3 M 3 -3 L -3 3',
              stroke: '#ffb17a',
              'stroke-width': 2,
              transform: 'translate(' + x + ' ' + y + ')',
            }
          : { cx: x, cy: y, r: mark === 2 ? 2.45 : 2, fill: mark === 2 ? '#ffe5f5' : '#ff8adb' },
      )
      if (mark < 0) misses.push(i + 1)
      route.appendChild(pip)
    }
    line.append(make('path', { d: 'M96 0V33 M192 0V33', stroke: '#8fd6f340' }))
    line.append(
      make('polyline', {
        points: tracePath.join(' '),
        fill: 'none',
        stroke: '#fc78cd',
        'stroke-width': 1.3,
      }),
      route,
    )
    const label = name + ' · ' + value.hits + ' / 24'
    const trace = $('wingTrace')
    trace.replaceChildren(line)
    trace.setAttribute('role', 'img')
    trace.setAttribute(
      'aria-label',
      misses.length ? 'Missed gates ' + misses.join(', ') : 'Every gate cleared',
    )
    trace.hidden = false
    $('wingName').textContent = label
    const courseName =
      [...$('wingCourse').options].find(o => Number(o.value) === value.course)?.textContent ??
      'Course ' + value.course
    const duration = Math.floor(value.seconds * 100) / 100
    $('wingHint').textContent =
      courseName +
      ' · ' +
      duration.toFixed(2) +
      ' s. Fly turquoise. Two joint hits in three open gold.'
    $('joinWing').hidden = false
    status('The pink ship follows your pace. Its gate results stay fixed.')
  }
  function open() {
    revision++
    change('relay')
    const edited = !stock()
    for (const id of ['recordWing', 'joinWing', 'openWing', 'tryWing', 'wingCourse'])
      $(id).disabled = edited
    status(
      edited ? 'Reset and apply Current model in the flight lab to use the relay.' : idle,
      edited,
    )
    $('wingRoom').scrollTop = 0
    $('closeWing').focus({ preventScroll: true })
  }
  function close() {
    revision++
    change('menu')
    $('relay').focus({ preventScroll: true })
  }
  function run(verified) {
    revision++
    if (stock()) begin(verified.course, verified)
  }
  function finish() {
    const encoded = saveWing(sim),
      checked = readWing(sim.sources, encoded)
    preview(checked, 'Your wing')
    ownFile = encoded
  }
  $('saveWing').onclick = () => {
    if (ownFile) saveFile(ownFile, 'Skyline-' + wing.course + '.wing.json', 'application/json')
  }
  $('passWing').onclick = $('joinWing').onclick = () => run(wing)
  $('relay').onclick = open
  $('closeWing').onclick = close
  $('recordWing').onclick = () => {
    revision++
    if (stock()) begin(course(), 'send')
  }
  $('tryWing').onclick = () => {
    revision++
    preview(sampleWing(sim.sources, course()), 'Practice wing')
    $('joinWing').focus()
  }
  $('openWing').onclick = () => {
    picker.value = ''
    picker.click()
  }
  picker.onchange = async () => {
    const file = picker.files?.[0]
    if (!file) return
    const token = ++revision
    if (file.size > wingLimit) return status('Choose a wing file under 96 KiB.', true)
    try {
      const text = await file.text()
      if (token !== revision) return
      preview(readWing(sim.sources, text), 'Imported wing')
      $('joinWing').focus()
    } catch {
      if (token === revision)
        status('This flight did not replay to its finish. Choose a complete .wing.json file.', true)
    }
  }
  return { open, close, finish }
}
