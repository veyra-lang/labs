export function element(tag, value, cls) {
  const node = document.createElement(tag)
  if (value !== undefined) node.textContent = value
  if (cls) node.className = cls
  return node
}
export function instruments(root, title, hint, data, onDismiss) {
  const figure = element('section', undefined, 'run-view')
  figure.dataset.view = data.kind
  const side = element('div', undefined, 'viz-side')
  const header = element('div', undefined, 'viz-head')
  const heading = element('h3', title)
  const close = element('button', 'Close', 'viz-close')
  close.type = 'button'
  close.onclick = onDismiss
  header.append(heading, close)
  const controls = element('div', undefined, 'viz-controls')
  const body = element('div', undefined, 'viz-body')
  const canvas = element('canvas')
  canvas.setAttribute('role', 'img')
  canvas.setAttribute('aria-label', hint)
  const context = canvas.getContext('2d')
  const files = element('div', undefined, 'viz-files')
  function save(blob, name) {
    const link = element('a')
    link.href = URL.createObjectURL(blob)
    link.download = name
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 10000)
  }
  const button = (name, action, where = controls) => {
    const b = element('button', name)
    b.type = 'button'
    b.onclick = action
    where.append(b)
    return b
  }
  button(
    'Save image',
    () =>
      canvas.toBlob(blob => {
        if (blob) save(blob, data.kind + '.png')
      }),
    files,
  )
  button(
    'Save data',
    () => {
      const body = JSON.stringify(data, (_, v) => (ArrayBuffer.isView(v) ? Array.from(v) : v))
      save(new Blob([body], { type: 'application/json' }), data.kind + '.json')
    },
    files,
  )
  const text = (s = '', cls) => {
    const p = element('p', s, cls)
    body.append(p)
    return p
  }
  const message = s => {
    text(s, 'viz-note')
  }
  side.append(header, body, controls, files)
  figure.append(canvas, side)
  root.replaceChildren(figure)
  root.hidden = false
  let frame = 0,
    paint,
    dead = false
  function draw() {
    if (!paint || !canvas.clientWidth || !canvas.clientHeight || dead) return
    const width = canvas.clientWidth,
      height = canvas.clientHeight
    const factor = Math.min(
      3,
      Math.max(1.5, devicePixelRatio),
      Math.sqrt(2359296 / (width * height)),
    )
    const w = Math.round(width * factor),
      h = Math.round(height * factor)
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    context.setTransform(w / width, 0, 0, h / height, 0, 0)
    context.clearRect(0, 0, width, height)
    context.save()
    paint(width, height)
    context.restore()
  }
  const observer = new ResizeObserver(draw)
  observer.observe(canvas)
  function timeline(
    limit,
    render,
    { auto = true, ms = 2300, label = 'Step', scale = 1, offset = 0 } = {},
  ) {
    const slider = element('input')
    slider.type = 'range'
    slider.min = 0
    slider.max = limit
    slider.step = 1
    slider.setAttribute('aria-label', label)
    const group = element('div', undefined, 'viz-time')
    const value = element('output')
    let current = 0
    const jump = index => {
      slider.value = String(index)
      value.textContent = label + ' ' + (index * scale + offset) + ' / ' + (limit * scale + offset)
      slider.setAttribute('aria-valuetext', value.textContent)
      current = index
      render(index)
      draw()
    }
    const play = button(
      'Play',
      () => {
        if (frame) stop()
        else start()
      },
      group,
    )
    group.append(slider, value)
    controls.prepend(group)
    function stop() {
      cancelAnimationFrame(frame)
      frame = 0
      play.textContent = current === limit ? 'Replay' : 'Play'
    }
    function start() {
      if (current === limit) jump(0)
      const start = performance.now() - (ms * current) / limit
      play.textContent = 'Pause'
      function tick(now) {
        if (dead) return
        const n = Math.max(current, Math.min(limit, Math.round(((now - start) / ms) * limit)))
        if (n !== current) jump(n)
        if (current < limit) frame = requestAnimationFrame(tick)
        else stop()
      }
      frame = requestAnimationFrame(tick)
    }
    slider.oninput = () => {
      jump(+slider.value)
      stop()
    }
    if (auto && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      jump(0)
      start()
    } else {
      jump(limit)
      stop()
    }
  }
  return {
    canvas,
    context,
    side,
    controls,
    body,
    draw,
    button,
    text,
    message,
    timeline,
    paint(fn) {
      paint = fn
      draw()
    },
    dispose() {
      dead = true
      cancelAnimationFrame(frame)
      observer.disconnect()
      figure.remove()
    },
  }
}
