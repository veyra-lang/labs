export function reliefScene() {
  const canvas = document.getElementById('range-art')
  const card = document.getElementById('signal-card')
  const overlay = document.getElementById('rail')
  const tracks = document.querySelector('.terrain')
  const pane = document.getElementById('signal-book')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const skin = [
    ['#797eae', '#ffbe71', '#f4e4cc', '#7184b2', '#1b3658', '#102643', '#214361', '#efa335'],
    ['#27629f', '#ffdbb3', '#e5fbff', '#578acc', '#0e3776', '#0a2459', '#1a4874', '#69dbf1'],
    ['#d18389', '#ffda7c', '#fff0e2', '#917c9c', '#4f4561', '#222c45', '#34515f', '#ffad25'],
    ['#694f92', '#ff9852', '#ffe8d9', '#8577ae', '#433e6c', '#1a2143', '#293259', '#e47738'],
    ['#081539', '#48e9b9', '#d6e9ff', '#526aba', '#1b296b', '#121745', '#1b325f', '#25ada3'],
  ]
  const paths = [
    [
      [68, 387],
      [87, 320],
      [129, 263],
      [254, 229],
      [262, 151],
      [382, 139],
      [469, 107],
      [503, 199],
      [476, 288],
      [506, 351],
    ],
    [
      [71, 387],
      [166, 339],
      [135, 269],
      [83, 194],
      [210, 176],
      [271, 254],
      [381, 260],
      [416, 154],
      [520, 208],
      [503, 349],
    ],
    [
      [67, 389],
      [93, 302],
      [177, 241],
      [103, 160],
      [243, 132],
      [352, 201],
      [286, 295],
      [410, 355],
      [518, 273],
      [494, 134],
    ],
    [
      [75, 385],
      [153, 336],
      [228, 253],
      [91, 218],
      [180, 137],
      [282, 192],
      [375, 157],
      [507, 178],
      [430, 265],
      [508, 358],
    ],
    [
      [78, 378],
      [99, 259],
      [198, 306],
      [299, 242],
      [226, 147],
      [346, 116],
      [466, 168],
      [398, 271],
      [483, 339],
      [554, 269],
    ],
  ]
  const anchors = [
    [
      [104, 407],
      [171, 188],
      [381, 346],
    ],
    [
      [88, 410],
      [139, 242],
      [463, 321],
    ],
    [
      [77, 411],
      [345, 278],
      [495, 180],
    ],
    [
      [73, 416],
      [191, 173],
      [453, 326],
    ],
    [
      [77, 409],
      [307, 141],
      [516, 243],
    ],
  ]
  let range = 0,
    last = '',
    lastCard = '',
    treeSeeds = []
  function recipe(n, postcard = false) {
    let state = (n + 1) * 52991 + (postcard ? 16737 : 0)
    const rand = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
    const [upper, sun, rim, drift, blue, deep, wood, gold] = skin[n]
    const dest = postcard ? card : canvas
    const size = postcard ? card : tracks
    const w = Math.max(1, size.clientWidth),
      h = Math.max(1, size.clientHeight)
    const cssW = dest.clientWidth,
      cssH = dest.clientHeight
    if (cssW < 1 || cssH < 1) return
    const dpr = Math.min(
      2.5,
      Math.max(1, devicePixelRatio || 1),
      Math.sqrt(2350000 / (cssW * cssH)),
    )
    const pw = Math.round(cssW * dpr),
      ph = Math.round(cssH * dpr)
    const key = n + '/' + pw + '/' + ph + '/' + Math.round(w) + '/' + Math.round(h)
    if (postcard ? lastCard === key : last === key) return
    if (postcard) lastCard = key
    else last = key
    dest.width = pw
    dest.height = ph
    const c = dest.getContext('2d', { alpha: false })
    const stretch = postcard ? 1 : Math.max(0.65, Math.min(1.7, (600 * h) / (470 * w)))
    const scaleX = postcard ? pw / 600 : ((pw / cssW) * w) / 600,
      scaleY = postcard ? ph / 470 : ((ph / cssH) * h) / 470
    c.scale(scaleX, scaleY)
    const width = pw / scaleX,
      height = ph / scaleY
    const line = (points, ink, thickness = 1) => {
      c.beginPath()
      for (const [x, y] of points) c.lineTo(x, y)
      c.strokeStyle = ink
      c.lineWidth = thickness
      c.stroke()
    }
    const shape = (points, ink) => {
      c.beginPath()
      for (const [x, y] of points) c.lineTo(x, y)
      c.closePath()
      c.fillStyle = ink
      c.fill()
    }
    const fill = (ink, x, y, ww, hh) => {
      c.fillStyle = ink
      c.fillRect(x, y, ww, hh)
    }
    const grad = (start, finish, ...stops) => {
      const g = c.createLinearGradient(0, start, 0, finish)
      stops.forEach((v, i) => g.addColorStop(i / (stops.length - 1), v))
      return g
    }
    const disk = (ink, x, y, r) => {
      c.fillStyle = ink
      c.beginPath()
      c.arc(x, y, r, 0, Math.PI * 2)
      c.fill()
    }
    const glow = (x, y, r, ink) => {
      const g = c.createRadialGradient(x, y, 0, x, y, r)
      g.addColorStop(0, ink + 'd6')
      g.addColorStop(0.33, ink + '4f')
      g.addColorStop(1, ink + '00')
      disk(g, x, y, r)
    }
    const model = (x, y, f, fn) => {
      c.save()
      c.translate(x, y)
      c.scale(f, f / stretch)
      fn()
      c.restore()
    }
    const ridgeline = (points, level, shake) => {
      let vertices = [points[0]]
      for (const b of points.slice(1)) {
        const a = vertices.at(-1),
          subdivide = (p, q, steps, jitter) => {
            if (!steps) {
              vertices.push(q)
              return
            }
            const x = (p[0] + q[0]) * 0.5,
              y = (p[1] + q[1]) * 0.5 + (rand() - 0.5) * jitter
            subdivide(p, [x, y], steps - 1, jitter * 0.54)
            subdivide([x, y], q, steps - 1, jitter * 0.54)
          }
        subdivide(a, b, level, shake)
      }
      return vertices
    }
    function rangePeaks(points, forward) {
      const chain = ridgeline(points, 4, 10)
      shape([...chain, [width, height], [0, height]], grad(0, 200, drift, blue))
      for (let i = 1; i < chain.length; i++) {
        const a = chain[i - 1],
          b = chain[i],
          sunlit = b[1] < a[1]
        const drop = 8 + rand() ** 1.3 * (forward ? 65 : 38)
        const face = [b[0] + (sunlit ? -drop * 0.42 : drop * 0.73), b[1] + drop]
        shape([a, b, face], sunlit ? (rand() < 0.72 ? rim : drift) : rand() < 0.6 ? blue : drift)
        if (rand() > 0.15)
          shape([a, b, [face[0] + 3, b[1] + drop * 0.47]], sunlit ? '#fff5dfc2' : '#cad9f772')
      }
      line(chain, rim + '9c', 0.85)
    }
    function pine(seed, light) {
      const f = document.createElement('canvas')
      f.width = 120
      f.height = 226
      const g = f.getContext('2d')
      const r = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
      const tip = light
        ? ['#ec8422', '#ffe36e', '#ffc014', '#f9b23e']
        : ['#536997', '#385d89', '#5177a4', '#35517b']
      const dark = light
        ? ['#853e1b', '#a55c2b', '#a46523', '#642834']
        : ['#182d48', '#203550', '#0b2841', '#122941']
      const lit = n === 1 ? '#8fcef1' : n === 4 ? '#5d97a6' : '#ffe6b7'
      const tri = (x, y, u, v, a, b, ink) => {
        g.fillStyle = ink
        g.beginPath()
        g.moveTo(x, y)
        g.lineTo(u, v)
        g.lineTo(a, b)
        g.fill()
      }
      const bend = (r() - 0.5) * 8,
        wide = 0.88 + 0.35 * r()
      tri(57, 220, 63, 220, 60 + bend, 4, dark[2])
      for (let row = 21; row >= 0; row--) {
        const y = row * 8 + 9,
          x = 60 + bend * (1 - row / 22)
        const spread = (10 + 1.86 * row) * wide
        for (let j = 0; j < 5; j++) {
          const side = j % 2 ? 1 : -1,
            span = side * spread * (0.43 + 0.58 * r())
          const h = 12 + 19 * r(),
            drop = y + h,
            px = x + span
          const sunlit = j === 4 || (side === -1 && r() > 0.32)
          const base = sunlit
            ? tip[Math.floor(r() * tip.length)]
            : dark[Math.floor(r() * dark.length)]
          tri(x, y - 6, px, drop, px - span * 0.6, drop + 11, dark[Math.floor(r() * dark.length)])
          tri(x, y - 5, px, drop + 4, x + span * 0.43, drop + 5, base)
          for (let q = 1; q <= 9; q++) {
            const step = q / 10,
              u = x + span * step,
              v = y + h * step
            const shade = sunlit && q >= 7 && r() > 0.4 ? lit : base
            tri(u, v - 3, u + side * (4 + r() * 6), v + 6 + r() * 8, u + side * 2, v + 6, shade)
            if (r() > 0.63)
              tri(u - 3, v - 3, u + 4, v - 4, u, v + 5, sunlit ? '#fff5dfa6' : '#7998c57c')
          }
        }
      }
      return f
    }
    if (!treeSeeds.length)
      treeSeeds = Array.from({ length: 14 }, (_, j) => pine(11 + j * 313, j > 9))
    function tree(x, y, size, autumn = false) {
      const index = Math.floor(rand() * (autumn ? 4 : 10)) + (autumn ? 10 : 0)
      const ht = size / stretch
      c.drawImage(treeSeeds[index], x - size * 0.282, y - ht, size * 0.564, ht)
    }
    function forest(min, max, amount, size, autumn) {
      const stems = Array.from({ length: amount }, () => {
        const x = rand() * width,
          y = min + rand() * (max - min)
        return [
          x,
          y + 8 * Math.sin(x * 0.06) + 14 * Math.cos(x * 0.023),
          size * (0.32 + rand()),
          rand() < autumn,
        ]
      }).sort((a, b) => a[1] - b[1])
      for (const entry of stems) tree(...entry)
    }
    // A narrow snow shelf follows a broken contour. Each face has an
    // independent fall line. The cap partially covers the layer below it.
    function cliff(points, depth) {
      const chain = ridgeline(points, 5, 21)
      const cap = chain.map(([x, y]) => [
        x,
        y - 11 - 6 * Math.cos(x * 0.033) - 3 * Math.sin(x * 0.139),
      ])
      const foot = chain.map(([x, y]) => [
        x - 5 + 11 * Math.sin(0.023 * x),
        y + depth * (0.72 + 0.1 * Math.cos(x * 0.083)),
      ])
      shape([...cap, ...foot.slice().reverse()], blue)
      c.save()
      c.clip()
      for (let i = 12; i < chain.length; i += 7) {
        const [x, y] = chain[i]
        const [px, py] = chain[i - 12]
        const lit = py > y
        const lean = -8 + 15 * Math.cos(x * 0.043)
        const fall = depth * (0.5 + rand() * 0.63)
        const r = rand()
        const face = [
          [px, py - 5],
          [x, y - 9],
          [x - 3 + lean * 0.46, y + fall * 0.45],
          [x + lean, y + fall],
          [px - 6 + lean, py + fall + 4],
          [px - 7 + lean * 0.3, py + fall * 0.3],
        ]
        shape(face, lit ? (r > 0.58 ? '#546e92' : drift) : r > 0.7 ? '#31466b' : deep)
        shape(
          [
            [px, py],
            [x, y + 5],
            [x + lean * 0.4, y + 11],
            [px + lean * 0.5, y + fall * 0.73],
          ],
          lit ? '#d2d8e573' : '#152b4c85',
        )
        for (let j = 0; j < 15; j++) {
          const u = px + rand() * (x - px),
            v = y + rand() * fall
          line(
            [
              [u, v],
              [u + lean * 0.12, v + 3 + rand() * 14],
            ],
            rand() > 0.42 ? '#0c182e63' : '#e6d9c859',
            0.5 + rand() * 2.5,
          )
          if (j % 4 === 0)
            line(
              [
                [u, v],
                [u + 3 + rand() * 9, v - 2],
              ],
              rand() > 0.75 ? '#fff1c5a6' : '#03092b86',
              0.8 + rand() * 2,
            )
        }
      }
      c.restore()
      const lip = chain.map(([x, y]) => [x, y + 6 + 4 * Math.sin(x * 0.15)])
      shape([...cap, ...lip.slice().reverse()], drift)
      line(
        cap.map(([x, y]) => [x, y + 7]),
        '#b4cafa',
        9,
      )
      line(
        cap.map(([x, y]) => [x, y - 3]),
        '#dee7ff',
        11,
      )
      line(cap, rim, 4)
      for (let j = 0; j < chain.length; j += 5) {
        const [x, y] = cap[j]
        line(
          [
            [x - 12, y + 4],
            [x, y + 3],
            [x + 6, y - 2],
          ],
          rand() > 0.56 ? '#fff5d5a5' : '#829dce87',
          0.9 + rand() * 2.4,
        )
      }
    }
    function lodgeFlakes(x, y, w) {
      model(x, y, w, () => {
        const band = [
          [-63, -1],
          [-28, -9],
          [-8, -5],
          [18, -9],
          [43, -6],
          [65, 3],
          [45, 9],
          [18, 8],
          [-46, 12],
        ]
        shape(band, '#788dad')
        shape(
          band.map(([u, v]) => [u, v - 4]),
          '#ecf3ff',
        )
        line(
          [
            [-45, -2],
            [-16, -3],
            [35, -4],
          ],
          '#fff9e0',
          6,
        )
        const plume = (p, q, r) => {
          const shine = c.createRadialGradient(p, q, 0, p, q, r)
          shine.addColorStop(0, '#ffefcd74')
          shine.addColorStop(1, '#ffefe900')
          disk(shine, p, q, r)
        }
        for (let j = 0; j < 13; j++)
          plume(-26 + Math.sin(j * 0.55) * 4 + j * 1.6, -64 - j * 3, 3 + j * 1.3)
      })
    }
    function house(x, y, w, flag = false) {
      if (!postcard) {
        const size = w * 66
        const edge = ridgeline(
          [
            [x - size * 1.35, y + 40],
            [x - size, y + 11],
            [x, y + 3],
            [x + size * 0.72, y + 4],
            [x + size * 1.45, y + 25],
          ],
          3,
          7,
        )
        const bottom = edge.map(([a, b]) => [a - 6, b + 39 + rand() * 13])
        shape([...edge, ...bottom.reverse()], grad(y - 5, y + 47, drift, blue, deep))
        for (let j = 1; j < edge.length; j++) {
          const [u, v] = edge[j],
            [a, b] = edge[j - 1]
          shape(
            [
              [a, b],
              [u, v],
              [u - 5, v + 36 + rand() * 9],
              [a - 9, b + 25 + rand() * 7],
            ],
            j % 3 === 0 ? '#344c6e86' : '#1824418d',
          )
          if (j % 2 === 0)
            line(
              [
                [u, v + 8],
                [u - 3, v + 17 + rand() * 18],
              ],
              '#b2c5e051',
              1,
            )
        }
        const top = edge.map(([a, b]) => [a + 3, b - 7 - rand() * 3])
        shape([...edge, ...top.slice().reverse()], '#b0c1db')
        line(top, rim, 5)
        for (let j = 0; j < 7; j++)
          tree(
            x + size * (0.6 + 0.47 * rand()),
            y + 15 + rand() * 16,
            26 + rand() * 21,
            rand() > 0.77,
          )
      }
      lodgeFlakes(x, y, w)
      model(x, y, w, () => {
        shape(
          [
            [-48, 1],
            [9, 9],
            [64, 2],
            [8, -13],
          ],
          '#20305288',
        )
        fill('#5d2f29', -23, -35, 55, 33)
        for (let j = 0; j < 6; j++) fill('#98533b', -22, -34 + j * 5.2, 54, 1.3)
        shape(
          [
            [-23, -33],
            [6, -56],
            [33, -34],
          ],
          '#9c4725',
        )
        shape(
          [
            [-45, -35],
            [-23, -31],
            [-23, -2],
            [-45, -9],
          ],
          '#382342',
        )
        shape(
          [
            [-49, -35],
            [-25, -57],
            [10, -57],
            [-22, -31],
          ],
          drift,
        )
        fill('#5b3246', -29, -63, 7, 17)
        fill('#bd6433', -30, -61, 7, 3)
        fill('#fffadf', -31, -65, 11, 4)
        shape(
          [
            [-48, -40],
            [-24, -61],
            [9, -61],
            [-21, -38],
          ],
          '#fffaf3',
        )
        line(
          [
            [-30, -33],
            [6, -58],
            [41, -33],
          ],
          '#5f2825',
          8,
        )
        line(
          [
            [-31, -36],
            [6, -61],
            [41, -36],
          ],
          rim,
          5,
        )
        line(
          [
            [-30, -36],
            [6, -61],
            [41, -36],
          ],
          '#fffbee',
          2,
        )
        fill('#f7ce96', -21, -31, 51, 2)
        for (const k of [-16, 0, 17]) {
          fill('#39172e', k - 2, -26, 13, 16)
          fill('#ffc140', k, -24, 9, 12)
          fill('#ffec85', k + 1, -22, 7, 9)
          fill('#a34c1b', k + 4, -24, 0.9, 12)
          fill('#a34c1b', k, -19, 10, 0.9)
          glow(k + 4, -18, 18, '#ffb74c')
        }
        fill('#fcdf7b', 4, -45, 5, 8)
        line(
          [
            [-50, -3],
            [-13, -1],
            [42, -4],
          ],
          '#fff6de',
          4,
        )
        for (let i = 0; i < 8; i++) {
          const tx = -35 + i * 10
          fill('#72352b', tx, -14, 2, 14)
          fill('#fff0d3', tx, -15, 2, 3)
        }
        fill('#7e3829', -35, -9, 73, 2)
        fill('#ffecd8', -35, -11, 73, 2)
        if (flag) {
          fill('#573029', 5, -95, 2, 36)
          shape(
            [
              [7, -94],
              [34, -86],
              [7, -79],
            ],
            '#ea4812',
          )
          line(
            [
              [7, -93],
              [23, -88],
            ],
            '#ffac4b',
            2,
          )
        }
      })
    }
    function monument(x, y) {
      model(x, y, 1, () => {
        if (n === 0) return
        if (n === 1) {
          for (let i = -1; i <= 1; i++) {
            const d = i * 23
            const h = -112 + 46 * Math.abs(i)
            shape(
              [
                [d - 19, 0],
                [d - 13, h + 23],
                [d + 1, h],
                [d + 15, h + 16],
                [d + 22, 0],
              ],
              '#45b4e2',
            )
            shape(
              [
                [d - 12, h + 23],
                [d + 2, h],
                [d - 2, -5],
              ],
              '#bfedff',
            )
            line(
              [
                [d - 16, -9],
                [d - 11, h + 22],
                [d + 1, h],
                [d + 16, h + 19],
              ],
              '#e4ffff',
              3,
            )
          }
          return
        }
        if (n === 2) {
          fill('#6d4861', -18, -79, 36, 79)
          fill('#ce894e', -17, -79, 14, 79)
          shape(
            [
              [-24, -78],
              [0, -127],
              [24, -78],
            ],
            deep,
          )
          line(
            [
              [-24, -78],
              [0, -127],
              [22, -79],
            ],
            rim,
            4,
          )
          disk('#fff0cd', 1, -59, 13)
          line(
            [
              [1, -68],
              [1, -59],
              [7, -55],
            ],
            blue,
            2.4,
          )
          fill('#ffc55f', -8, -31, 15, 32)
          return
        }
        if (n === 3) {
          fill('#733633', -15, -69, 30, 69)
          shape(
            [
              [-24, -61],
              [0, -97],
              [21, -62],
            ],
            deep,
          )
          for (let j = 0; j < 4; j++) {
            c.save()
            c.translate(0, -65)
            c.rotate(0.52 + (j * Math.PI) / 2)
            fill('#f4ba73', 0, -2, 49, 3)
            shape(
              [
                [21, 1],
                [52, 1],
                [50, 15],
                [17, 9],
              ],
              '#bc451b',
            )
            line(
              [
                [23, 3],
                [47, 8],
              ],
              '#822b10',
              1.8,
            )
            c.restore()
          }
          disk('#f8df7f', 0, -65, 6)
          return
        }
        fill('#243053', -41, -40, 79, 40)
        for (let j = -33; j <= 30; j += 12) fill('#ffad41', j, -32, 7, 16)
        c.beginPath()
        c.arc(0, -42, 39, Math.PI, 0)
        c.fillStyle = '#748db0'
        c.fill()
        line(
          [
            [-41, -42],
            [40, -42],
          ],
          rim,
          4,
        )
        line(
          [
            [4, -56],
            [41, -91],
          ],
          '#ef923a',
          14,
        )
        line(
          [
            [35, -96],
            [47, -85],
          ],
          '#ffd477',
          5,
        )
        glow(41, -92, 19, '#ffac29')
      })
    }
    c.lineJoin = 'round'
    c.lineCap = 'round'
    fill(
      grad(0, postcard ? 256 : 144, upper, n === 4 ? '#213f8f' : '#e3a18d', sun),
      0,
      0,
      width,
      height,
    )
    const rise = postcard ? 105 : 45
    const sx = postcard ? 341 : 503
    glow(sx, rise, 131, n === 4 ? '#7cffef' : '#ffb56e')
    disk(n === 4 ? '#f1fffe' : '#fff4c2', sx, rise, postcard ? 34 : 16)
    if (n === 4) {
      for (let i = 0; i < 380; i++) {
        const x = rand() * width,
          y = 30 + 22 * Math.sin(x * 0.017) + 17 * Math.cos(x * 0.02)
        line(
          [
            [x, y],
            [x + 19, Math.max(0, y - rand() * 90)],
          ],
          '#5cffd346',
          2.4,
        )
        if (i % 5 === 0) disk('#eafffe', x, rand() * 85, 0.75)
      }
    }
    const shift = postcard ? 135 : 0
    c.save()
    c.translate(0, shift)
    rangePeaks(
      [
        [0, 37],
        [79, 26],
        [135, 50],
        [238, 17],
        [310, 51],
        [366, 32],
        [432, 57],
        [481, 13],
        [523, 36],
        [580, -4],
        [668, 29],
        [724, 5],
        [810, 37],
        [width, 55],
      ],
      false,
    )
    rangePeaks(
      [
        [0, 67],
        [137, 41],
        [198, 73],
        [275, 58],
        [349, 92],
        [412, 29],
        [459, 63],
        [500, 48],
        [554, 77],
        [640, 42],
        [701, 90],
        [811, 59],
        [width, 80],
      ],
      true,
    )
    fill(grad(60, 189, '#31477600', blue + '88', deep), 0, 60, width, height)
    forest(113, 200, 430, 23, n === 4 ? 0.04 : 0.1)
    c.restore()
    if (postcard) {
      fill(grad(290, 470, drift, rim), 0, 294, width, 250)
      forest(285, 392, 270, 71, 0.16)
      shape(
        [
          [0, 355],
          [185, 336],
          [420, 373],
          [600, 350],
          [600, 470],
          [0, 470],
        ],
        rim,
      )
      for (let q = 0; q < 11; q++) tree(q * 24, 380 + rand() * 19, 67 + rand() * 140, q % 4 === 0)
      house(392, 367, 2.27)
      for (let i = 0; i < 4; i++) tree(510 + i * 27, 420, 179 + rand() * 102, i === 1)
      return
    }
    forest(109, height, 997, 42, n === 1 ? 0.05 : 0.16)
    const far = ridgeline(
      [
        [166, 142],
        [250, 91],
        [344, 103],
        [413, 54],
        [432, 68],
        [451, 56],
        [524, 123],
        [551, 133],
      ],
      4,
      12,
    )
    shape([...far, [510, 174], [338, 201], [252, 174]], grad(94, 187, rim, drift, blue))
    for (let j = 1; j < far.length; j++) {
      const [x, y] = far[j],
        [u, v] = far[j - 1]
      const normal = y < v
      const lift = (normal ? -1 : 1) * rand()
      shape(
        [
          [u, v],
          [x, y],
          [x + 16 * lift, y + 14],
          [x + lift * 28, y + 32 + rand() * 34],
        ],
        normal ? '#fff3d4' : '#496998c7',
      )
    }
    line(far, '#fff3d7', 2)
    forest(138, 190, 130, 38, 0.22)
    cliff(
      [
        [0, 205],
        [74, 160],
        [158, 208],
        [203, 214],
        [253, 178],
        [342, 182],
        [408, 155],
        [453, 111],
        [484, 113],
        [555, 206],
        [606, 195],
        [704, 167],
        [789, 203],
        [width, 181],
      ],
      91,
    )
    cliff(
      [
        [0, 303],
        [52, 290],
        [130, 274],
        [179, 250],
        [250, 260],
        [299, 249],
        [362, 222],
        [399, 237],
        [471, 288],
        [536, 268],
        [606, 312],
        [724, 283],
        [width, 292],
      ],
      86,
    )
    cliff(
      [
        [0, 436],
        [85, 422],
        [135, 424],
        [207, 440],
        [287, 390],
        [366, 408],
        [413, 389],
        [457, 363],
        [523, 379],
        [623, 358],
        [740, 372],
        [width, 426],
      ],
      104,
    )
    forest(300, 365, 136, 35, 0.23)
    forest(458, height + 51, 169, 61, n === 1 ? 0.04 : 0.15)
    if (height > 500) {
      cliff(
        [
          [0, 467],
          [115, 516],
          [203, 501],
          [274, 485],
          [387, 461],
          [475, 472],
          [575, 451],
          [617, 490],
        ],
        88,
      )
      forest(552, height + 39, 100, 66, 0.23)
    }
    // Powder banks under the village, protected by darker outcrops.
    cliff(
      [
        [-10, 379],
        [56, 346],
        [110, 354],
        [191, 372],
        [234, 356],
        [279, 380],
        [315, 361],
        [355, 331],
        [395, 334],
        [438, 324],
        [484, 348],
        [531, 372],
        [566, 334],
        [617, 309],
        [width, 326],
      ],
      67,
    )
    for (let j = 0; j < 44; j++) {
      const x = 58 + rand() * 412,
        y = 349 + 68 * Math.sin(0.008 * x) + rand() * 12
      tree(x, y, 24 + rand() * 32, rand() > 0.66)
    }
    const woods = [
      [42, 151, 92],
      [86, 122, 57],
      [51, 147, 72],
      [110, 153, 95],
      [148, 132, 57],
      [190, 140, 109],
      [217, 146, 91],
      [337, 123, 76],
      [387, 88, 49],
      [439, 85, 81],
      [476, 84, 66],
      [553, 188, 115],
      [588, 214, 124],
      [285, 248, 81],
      [347, 259, 62],
      [67, 236, 117],
      [41, 279, 75],
      [208, 345, 94],
      [354, 397, 105],
      [399, 376, 125],
      [452, 361, 65],
      [315, 370, 75],
      [289, 388, 89],
      [573, 307, 74],
      [598, 374, 81],
    ]
    for (const [x, y, size] of woods)
      for (let k = 0; k < 5; k++)
        tree(
          x + rand() * 48 - 24,
          y + rand() * 20 - 14,
          size * (0.32 + rand() * 0.25),
          rand() < 0.31,
        )
    const [[a, b], [d, e], [f, g]] = anchors[n]
    house(a, b, 1.15, true)
    if (n !== 0) house(d, e, 0.74)
    if (n === 0) house(365, 334, 0.84, true)
    else {
      lodgeFlakes(f, g, 1.1)
      monument(f, g)
    }
    if (n === 0) house(d, e, 0.78)
    const [finishX, finishY] = paths[n][9]
    const slopeY = finishY + 40
    cliff(
      [
        [finishX - 104, slopeY + 13],
        [finishX - 79, slopeY],
        [finishX - 41, slopeY - 4],
        [finishX + 8, slopeY],
        [finishX + 36, slopeY + 31],
      ],
      45,
    )
    for (let j = 0; j < 4; j++) {
      const x = finishX - 91 + j * 23,
        y = finishY + 22 - Math.cos(j * 2.4) * 4
      fill('#93401d', x, y - 22, 3, 37)
      fill('#ffab40', x, y - 20, 1, 29)
      fill('#ffe8cc', x - 1, y - 22, 5, 4)
      if (j !== 0) {
        const b = finishX - 91 + (j - 1) * 23
        shape(
          [
            [b + 2, y - 18],
            [x, y - 19],
            [x, y - 11],
            [b + 2, y - 10],
          ],
          '#e64618',
        )
      }
    }
    function lift(x, y, X, Y) {
      const sag = 15
      for (const u of [0.09, 0.57, 0.97]) {
        const ax = x + (X - x) * u,
          ay = y + (Y - y) * u + sag * 4 * u * (1 - u)
        fill('#6c3426', ax - 3, ay, 6, 37)
        fill('#db8129', ax, ay, 3, 35)
        line(
          [
            [ax - 10, ay],
            [ax + 10, ay],
          ],
          '#331c25',
          5,
        )
        line(
          [
            [ax - 9, ay - 2.4],
            [ax + 9, ay - 2.4],
          ],
          rim,
          2,
        )
      }
      const rope = new Path2D(
        'M' + x + ' ' + y + 'Q' + (x + X) / 2 + ' ' + ((y + Y) / 2 + sag * 2) + ' ' + X + ' ' + Y,
      )
      c.lineWidth = 3.5
      c.strokeStyle = '#13233d'
      c.stroke(rope)
      c.lineWidth = 1.1
      c.strokeStyle = '#f9eba7'
      c.stroke(rope)
    }
    lift(148, 334, 337, 274)
    lift(263, 184, 458, 198)
    kindRoad(c, paths[n], rim, drift)
    for (const i of [6, 9]) {
      const [x, y] = paths[n][i]
      model(x + 13, y - 12, 1, () => {
        fill('#543121', 0, -31, 2, 43)
        shape(
          [
            [2, -31],
            [25, -23],
            [2, -16],
          ],
          '#ff561a',
        )
        line(
          [
            [2, -31],
            [18, -25],
          ],
          '#ffe05e',
          2,
        )
      })
    }
    const dust = Math.ceil((cssW * cssH) / 70)
    for (let j = 0; j < dust; j++)
      fill(j % 3 ? '#d2ebff4a' : '#140e2d38', rand() * width, rand() * height, 0.55, 0.49)
  }
  function kindRoad(ctx, track, rim, drift) {
    const route = new Path2D()
    let [x, y] = track[0]
    route.moveTo(x, y)
    const controls = [
      [
        [-19, -26],
        [-16, 22],
      ],
      [
        [-8, -31],
        [-35, 6],
      ],
      [
        [48, -7],
        [-40, 14],
      ],
      [
        [-57, -32],
        [-37, 18],
      ],
      [
        [34, -15],
        [-51, 11],
      ],
      [
        [66, -8],
        [-18, 8],
      ],
      [
        [48, 11],
        [22, -24],
      ],
      [
        [-84, 22],
        [-47, -25],
      ],
      [
        [59, 39],
        [23, -26],
      ],
    ]
    track.slice(1).forEach(([a, b], k) => {
      const [[u, v], [p, q]] = controls[k]
      route.bezierCurveTo(x + u, y + v, a + p, b + q, a, b)
      x = a
      y = b
    })
    for (const [size, color] of [
      [24, '#142d4a47'],
      [22, '#adc0dc88'],
      [18, '#c7d7e8ce'],
      [14, '#efeaffcc'],
      [10, '#cc3b1145'],
      [7.8, '#c52c12'],
      [6.1, '#ed481d'],
      [3.8, '#fffdf3'],
    ]) {
      ctx.lineWidth = size
      ctx.strokeStyle = color
      if (size === 3.8) ctx.setLineDash([11, 7])
      ctx.stroke(route)
    }
    ctx.setLineDash([])
  }
  function cabins() {
    const moving = !reduced.matches
    const lines = ['M148 334Q242.5 334 337 274', 'M263 184Q360.5 221 458 198']
    overlay.innerHTML = lines
      .map((d, k) =>
        Array.from({ length: 3 }, (_, j) => {
          const u = (j + 0.55) / 3,
            x = k ? 263 + 195 * u : 148 + 189 * u,
            y = k ? 184 + 14 * u + 60 * u * (1 - u) : 334 - 60 * u + 60 * u * (1 - u)
          return `<g ${moving ? '' : `transform="translate(${x} ${y})"`}>
   ${moving ? `<animateMotion path="${d}" dur="19.8s" begin="-${j * 6.6 + 2.6}s" repeatCount="indefinite"/>` : ''}
   <path d="M0 0v9" stroke="#1b2743" stroke-width="2"/><path d="M-5 8h10l4 4v9l-3 3H-6l-3-3v-9Z" fill="#ec7218" stroke="#43222b" stroke-width="1.5"/><path d="M-6 10H6l1 7H-7Z" fill="#21365d" stroke="#ffe0a6" stroke-width="1.8"/><path d="M-4 12h3v3h-3Z" fill="#81bfd4"/>
   </g>`
        }).join(''),
      )
      .join('')
  }
  function draw() {
    if (!pane.open) return
    recipe(range)
    recipe(range, true)
    const positions = paths[range]
    ;[...document.getElementById('signal-trails').children].forEach((b, j) => {
      b.style.left = positions[j][0] / 6 + '%'
      b.style.top = positions[j][1] / 4.7 + '%'
    })
  }
  new ResizeObserver(draw).observe(tracks)
  reduced.addEventListener('change', () => {
    if (pane.open) cabins()
  })
  pane.addEventListener('close', () => {
    overlay.replaceChildren()
  })
  return {
    paint(n) {
      if (n !== range) treeSeeds = []
      if (n !== range || !overlay.childNodes.length) cabins()
      range = n
      draw()
    },
  }
}
