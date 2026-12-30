// The crossing follows the same map points as the carrier simulation.
// Only the banking details and the glints in the water are decorative.
export function crossing(point) {
  const path = []
  for (let k = 0; k < 2; k++) {
    const [x, y] = point('river', k),
      [u, v] = point('river', k + 1)
    const length = Math.hypot(u - x, v - y)
    for (let i = 0; i < length; i += 2)
      path.push([x + ((u - x) * i) / length, y + ((v - y) * i) / length])
  }
  return path
}

export function paintRiver(road, frozen, point, unit, phone, draw, bridge = undefined) {
  const { disk, box } = draw
  for (const [radius, ink] of [
    [11, '#4371a1'],
    [10, '#bde3fc'],
    [8, '#2e6e9d'],
    [7, frozen ? '#8ae6f3' : '#4188c0'],
  ])
    for (const [x, y] of road) disk(x, y, radius, ink)
  for (const [i, [x, y]] of road.entries()) {
    if (i % 4 === 0) {
      const offset = ((i * 17) % 11) - 5
      box(x + offset - 1, y + ((13 * i) % 9) - 4, 2 + (i % 4), 1, frozen ? '#f9ffff' : '#8accdf')
    }
    if (frozen && i % 18 === 6) {
      for (let j = 0; j < 7; j++) box(x + j - 3, y + (j < 3 ? j : 2 * j - 4) - 4, 1, 1, '#52b9d1')
      box(x + 1, y - 2, 3, 1, '#f9fffb')
    }
  }
  // Keep the original crossing for Classic. Campaign maps include
  // a surveyed bridge position or null when the streams never cross.
  if (bridge !== null) {
    const [bx, by] = bridge ?? point('stop', 5)
    const x = bridge ? bx : phone ? bx + 2 * unit : bx,
      y = bridge ? by : phone ? by : by - 2 * unit
    const rotate = bridge ? !phone : phone
    function block(u, v, w, h, ink) {
      if (rotate) box(x - v - h, y + u, h, w, ink)
      else box(x + u, y + v, w, h, ink)
    }
    block(-10, -13, 21, 26, '#694457')
    for (let i = 0; i < 7; i++) {
      block(-10, -13 + i * 4, 21, 3, i % 2 ? '#b98058' : '#c99971')
      block(-10, -13 + i * 4, 21, 1, '#f4cb99')
    }
    for (const rail of [-10, 8]) {
      block(rail, -13, 3, 28, '#865358')
      for (const end of [-13, 12]) block(rail, end, 3, 2, '#ffecb7')
    }
  }
  const [ox, oy] = road[0]
  disk(ox, oy, 8, '#173452')
  disk(ox, oy, 6, frozen ? '#ffc459' : '#9db4ce')
  if (!frozen) {
    box(ox - 3, oy - 1, 7, 3, '#254379')
    return
  }
  for (let n = 7; n < road.length - 4; n += 16) {
    const [u, v] = road[n],
      [tx, ty] = road[n - 1]
    const dx = Math.sign(tx - u),
      dy = Math.sign(ty - v)
    for (let i = 0; i < 4; i++)
      for (const side of [-1, 1])
        box(u - dx * i + side * dy * i, v - dy * i + side * dx * i, 2, 2, '#32799a')
  }
  for (let j = 0; j < 4; j++) {
    if (phone) box(ox + j, oy - 3 + j, 1, 7 - 2 * j, '#3d4055')
    else box(ox - 3 + j, oy - j, 7 - 2 * j, 1, '#3d4055')
  }
}

export function glints(road, frozen, ticks, box) {
  const offset = Math.floor(ticks * (frozen ? 9 : 5)) % 17
  for (let n = 18 - offset; n < road.length - 3; n += 17) {
    const [x, y] = road[n]
    box(x - 1, y - 1, 3, 1, frozen ? '#ffffff' : '#abedff')
    if (frozen) box(x, y - 2, 1, 3, '#fffada')
  }
}

// A route card can also be opened during a wave. Its weather forecast
// uses the simulation clock, which stays still while the card is open.
export function routeCard(app, control, change) {
  const { get, e, a, extra, $ } = app
  const dialog = document.createElement('dialog')
  dialog.id = 'riverGuide'
  dialog.setAttribute('aria-labelledby', 'riverTitle')
  dialog.innerHTML = `<h2 id="riverTitle">River run</h2>
  <div class="winterChart">
    <svg viewBox="-2 -1 17 10" role="img" aria-label="The 36-tile road and the 12-tile ice shortcut">
      <g fill="none" stroke-width=".58" stroke-linecap="round" stroke-linejoin="round">
        <polyline stroke="#d5aa80" id="chartRoad"></polyline>
        <polyline stroke="#59d3ef" id="chartRiver"></polyline>
      </g>
      <g id="chartPlots" fill="#152648" stroke="#f8f2d1" stroke-width=".12"></g>
      <path d="M-1 1.1 -1.6 2.8h1.2zM7 -0.9 6.4 .8h1.2z" fill="#daedff"/>
      <path d="M12 5.7 13 4.7 14 5.7V7h-2Z" fill="#fc7860" stroke="#ffedd9" stroke-width=".13"/>
      <path d="M12.7 5.8h.6v.6h-.6Z" fill="#fff5c3"/>
      <path d="M8.2 2.5 7 1.1 5.8 2.5 7 1.8ZM10 5 8.6 6 10 7 9.4 6Z" fill="#ecffff"/>
    </svg>
    <div><span>Road · 36</span><strong>Ice · 12</strong></div>
  </div>
  <p id="riverForecast"></p>
  <p>Snow foxes slip in by the cabin. On ice they escape upstream. During a thaw, new carriers take the long road.</p>
  <p>Move one tower per wave. Choose a tower, tap <b>Move</b>, then pick a + plot. Time stops while you choose. A move in battle takes ¾ second.</p>
  <div><button id="leaveGuide">Close</button><button id="pickRoute" class="action"></button></div>`
  extra.append(dialog)
  const points = (name, n) =>
    Array.from({ length: n }, (_, i) => a[name + '.x'][i] + ',' + a[name + '.y'][i]).join(' ')
  function show() {
    $('chartRoad').setAttribute('points', points('stop', 9))
    $('chartRiver').setAttribute('points', points('river', 3))
    $('chartPlots').innerHTML = Array.from(
      { length: 10 },
      (_, i) => `<circle cx="${a['post.x'][i]}" cy="${a['post.y'][i]}" r=".32"/>`,
    ).join('')
    $('riverForecast').textContent =
      'Wave ' + e.forecast() + ' · ice from ' + e.freezeAt() / 60 + 's to ' + e.thawAt() / 60 + 's'
    $('pickRoute').textContent = get('winter') ? 'Use post road' : 'Play river run'
    $('pickRoute').hidden = get('wave') !== 0
    dialog.showModal()
  }
  $('leaveGuide').onclick = () => dialog.close()
  $('pickRoute').onclick = () => {
    if (!e.route(!get('winter'))) return
    dialog.close()
    change()
  }
  window.addEventListener(
    'keydown',
    ev => {
      if (dialog.open) ev.stopImmediatePropagation()
    },
    true,
  )
  control.onclick = () => {
    control.blur()
    show()
  }
  return dialog
}
