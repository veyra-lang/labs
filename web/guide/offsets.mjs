import { instantiate } from '../../src/index.mjs'

const $ = name => document.getElementById('lag-' + name)
const panel = document.getElementById('detector')
const svgNS = 'http://www.w3.org/2000/svg'
function item(tag, attr) {
  const el = document.createElementNS(svgNS, tag)
  for (const [key, value] of Object.entries(attr)) el.setAttribute(key, value)
  return el
}
const ticks = n => n + (n === 1 ? ' tick' : ' ticks')
const bytes = async href => {
  const response = await fetch(href, { credentials: 'omit', redirect: 'error' })
  if (!response.ok) throw Error('HTTP ' + response.status)
  return response.arrayBuffer()
}
function mount(binary, scalar) {
  const packed = WebAssembly.validate(binary)
  const vm = instantiate(packed ? binary : scalar)
  const { axle, cabin, scores } = vm.arrays
  const legend = [
    ['axle', axle, '#ffb657', 'none'],
    ['cabin', cabin, '#72f3ce', '5 3'],
  ]
  let seed = 41,
    delay,
    strength,
    peak,
    runner,
    sample,
    timeout
  function redraw() {
    const at = +$('probe').value
    $('tick').textContent = ticks(at)
    $('best').disabled = at === peak
    $('probe').setAttribute('aria-valuetext', ticks(at) + ' with score ' + scores[at].toFixed(2))
    const graph = $('graph'),
      traces = $('traces')
    const width = Math.max(150, graph.clientWidth)
    graph.setAttribute('viewBox', `0 0 ${width} 84`)
    graph.setAttribute('preserveAspectRatio', 'none')
    const bars = document.createDocumentFragment()
    const min = Math.min(0, ...scores),
      max = Math.max(0, ...scores)
    const range = max - min || 1
    const y = value => 6 + (72 * (max - value)) / range
    const unit = width / scores.length
    const line = (y, stroke) => item('line', { x1: 0, x2: width, y1: y, y2: y, stroke })
    const band = (k, fill) => item('rect', { x: k * unit, y: 0, width: unit, height: 84, fill })
    bars.append(band(at, '#45615a'), line(y(0), '#92aeaa'))
    scores.forEach((value, i) => {
      const rect = item('rect', {
        x: i * unit + 0.5,
        y: Math.min(y(value), y(0)),
        width: Math.max(1, unit - 1),
        height: Math.max(1, Math.abs(y(value) - y(0))),
        fill: i === peak ? '#ffb657' : i === at ? '#fcffeb' : '#72daba',
      })
      const title = item('title', {})
      title.textContent = ticks(i) + ' · ' + value.toFixed(2)
      rect.append(title)
      bars.append(rect)
    })
    bars.append(
      item('path', {
        d: `M${(at + 0.5) * unit} 0v84`,
        stroke: at === peak ? '#ffb657' : '#fcffeb',
        'stroke-dasharray': '2 4',
      }),
    )
    graph.replaceChildren(bars)
    graph.setAttribute(
      'aria-label',
      `${scores.length} delays. Highest score at ${ticks(peak)}. Use Compare at to inspect each score.`,
    )
    const waves = document.createDocumentFragment()
    const height = traces.clientHeight || 100
    const first = 80,
      last = first + 47
    traces.setAttribute('viewBox', `0 0 ${width} ${height}`)
    for (let j = 0; j <= 4; j++)
      waves.append(line((j * height) / 4, j === 2 ? '#507069' : '#2e423e'))
    for (let j = 0; j < 12; j++)
      waves.append(
        item('line', {
          x1: (j * width) / 12,
          x2: (j * width) / 12,
          y1: 0,
          y2: height,
          stroke: '#2d453e',
        }),
      )
    for (const [key, arr, stroke, dash] of legend) {
      const points = []
      for (let j = 0; j <= last - first; j++) {
        const value = arr[first + j + (key === 'cabin' ? at : 0)]
        points.push([(j * width) / (last - first), height * (0.5 - 0.455 * value)].join(','))
      }
      waves.append(
        item('polyline', {
          points: points.join(' '),
          fill: 'none',
          stroke,
          'stroke-width': 1.9,
          'stroke-dasharray': dash,
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        }),
      )
    }
    traces.replaceChildren(waves)
    traces.setAttribute(
      'aria-label',
      `Axle samples ${first} to ${last} with cabin samples ${first + at} to ${last + at}.`,
    )
    $('window').textContent = `Axle ${first}–${last} · cabin ${first + at}–${last + at}`
    $('caption').textContent =
      `Score ${scores[at].toFixed(2)} · ${axle.length - at} overlapping readings`
  }
  function stop() {
    clearTimeout(timeout)
    runner?.terminate()
    runner = null
    $('measure').textContent = 'Compare builds'
  }
  const args = () => [delay, strength, seed]
  function update() {
    stop()
    sample = null
    $('comparison').hidden = true
    $('message').textContent = packed ? '' : 'SIMD unavailable. Showing scalar results only.'
    delay = +$('gap').value
    strength = +$('weight').value
    peak = vm.call('main', ...args())
    $('probe').value = peak
    $('injected').textContent = ticks(delay)
    $('share').textContent = strength + '%'
    $('gap').setAttribute('aria-valuetext', ticks(delay))
    $('weight').setAttribute('aria-valuetext', strength + ' percent')
    $('result').textContent = `${ticks(peak)} · ${10 * peak} ms`
    const difference = peak - delay
    const outcome =
      strength === 0
        ? 'Only noise reaches the cabin. Even a peak at the true delay would be a coincidence.'
        : difference
          ? `The detector is ${difference < 0 ? 'early' : 'late'} by ${Math.abs(difference) * 10} ms. Select the bar at ${delay} to see the true alignment.`
          : `The highest score matches the true delay. Select another bar to see how the traces separate.`
    $('readout').textContent = outcome + ' Terrain ' + seed + '.'
    $('measure').disabled = !packed
    $('sample').disabled = $('save').disabled = false
    redraw()
  }
  const preset = value => {
    seed = 41
    $('gap').value = 17
    $('weight').value = value
    update()
  }
  $('gap').oninput = $('weight').oninput = update
  $('weak').onclick = () => preset(5)
  $('reset').onclick = () => preset(70)
  $('sample').onclick = () => {
    seed = (seed % 99991) + 1
    update()
  }
  $('probe').oninput = redraw
  $('best').onclick = () => {
    $('probe').value = peak
    redraw()
    $('probe').focus({ preventScroll: true })
  }
  $('graph').onclick = e => {
    const rect = $('graph').getBoundingClientRect()
    $('probe').value = Math.floor(((e.clientX - rect.left) / rect.width) * scores.length)
    redraw()
  }
  $('save').onclick = () => {
    const result = {
      version: 1,
      input: { delay, signalPercent: strength, seed, tickMs: 10 },
      estimatedTicks: peak,
      probeTicks: +$('probe').value,
      axle: Array.from(axle),
      cabin: Array.from(cabin),
      scores: Array.from(scores),
      simdAvailable: packed,
      moduleBytes: { grouped: binary.byteLength, scalar: scalar.byteLength },
      timing: sample,
    }
    const href = URL.createObjectURL(
      new Blob([JSON.stringify(result, null, 2) + '\n'], { type: 'application/json' }),
    )
    const a = Object.assign(document.createElement('a'), {
      href,
      download: 'rover-' + seed + '.json',
    })
    a.click()
    setTimeout(() => URL.revokeObjectURL(href), 10000)
  }
  $('measure').onclick = () => {
    if (runner) {
      stop()
      $('message').textContent = 'Measurement cancelled.'
      return
    }
    const fail = text => {
      stop()
      $('message').textContent = text
    }
    $('comparison').hidden = true
    sample = null
    $('message').textContent = 'Timing the same 64 delays in a worker…'
    $('measure').textContent = 'Stop measuring'
    try {
      const current = (runner = new Worker('measure-offsets.js'))
      current.onerror = () => {
        if (current === runner) fail('The measurement worker could not start.')
      }
      timeout = setTimeout(() => fail('Timed out. Try again with the page in front.'), 20000)
      current.onmessage = ({ data }) => {
        if (current !== runner) return
        if (data.error || data.expected !== peak)
          return fail(data.error || 'Results changed. Please try again.')
        stop()
        sample = data
        const { fastUs, plainUs, count } = data
        const slow = Math.max(fastUs, plainUs)
        for (const [name, time] of [
          ['fast', fastUs],
          ['plain', plainUs],
        ]) {
          $(name).textContent = time.toFixed(2) + ' µs'
          $('line-' + name).style.width = (time / slow) * 100 + '%'
        }
        const ratio = slow / Math.min(fastUs, plainUs)
        $('comparison').hidden = false
        const story =
          ratio < 1.01
            ? 'Medians are within 1%.'
            : (fastUs < plainUs ? 'Grouped' : 'Scalar') +
              ' was ' +
              ratio.toFixed(2) +
              '× faster in this run.'
        $('message').textContent =
          story +
          ' The scores matched byte for byte. Median time per call across 16 batches of ' +
          count +
          ' calls per build. Lower is faster.'
      }
      current.postMessage({ binary, scalar, args: args() })
    } catch {
      fail('Could not start the timer.')
    }
  }
  new ResizeObserver(redraw).observe($('graph'))
  window.addEventListener('pagehide', stop)
  panel.setAttribute('aria-busy', 'false')
  preset(70)
}

const output = document.querySelector('[data-example="offsets-1"] .compiled-file')
Promise.all([bytes(output.href), bytes('programs/offsets/scalar.wasm')])
  .then(([a, b]) => mount(a, b))
  .catch(e => {
    $('result').textContent = 'Unavailable'
    $('readout').textContent =
      'The detector could not load. Download the example below. ' + e.message
    panel.setAttribute('aria-busy', 'false')
    for (const el of panel.querySelectorAll('button,input')) el.disabled = true
  })
