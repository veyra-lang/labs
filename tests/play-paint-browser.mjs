// Invoke directly with Node, optionally --both, --webkit or --firefox.
// The fixture is bundled into an empty document. It has no server, user
// files, third-party images or external requests.
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { chromium, firefox, webkit } from 'playwright-core'

const engines = process.argv.includes('--both')
  ? [chromium, webkit]
  : process.argv.includes('--webkit')
    ? [webkit]
    : process.argv.includes('--firefox')
      ? [firefox]
      : [chromium]
const bundle = await build({
  stdin: {
    contents: `
    import {Game,encodeInput,readGame,arenaProject,arenaRun} from './packages/engine/play/index.mjs'
    import {createPainter,glassProject,glassRun} from './packages/engine/paint/index.mjs'
    import {importAsset} from './packages/engine/assets/index.mjs'
    window.gameKit={Game,encodeInput,readGame,arenaProject,arenaRun,createPainter,glassProject,glassRun,importAsset}
  `,
    resolveDir: process.cwd(),
  },
  bundle: true,
  format: 'iife',
  platform: 'browser',
  minify: true,
  target: 'es2022',
  write: false,
})

function setup(mobile) {
  const {
    Game,
    encodeInput,
    readGame,
    arenaProject,
    arenaRun,
    createPainter,
    glassProject,
    glassRun,
    importAsset,
  } = window.gameKit
  const canvas = document.querySelector('canvas')
  const check = (v, why) => {
    if (!v) throw Error(why)
  }
  const w = mobile ? 390 : 1120,
    h = mobile ? 500 : 690
  canvas.style.width = w + 'px'
  canvas.style.height = h + 'px'
  const project = glassProject()
  let game = new Game(project)
  const painter = createPainter(canvas, project)
  const inputs = []
  const fresh = next => {
    game.dispose()
    game = new Game(next)
    painter.setProject(next)
  }
  async function pixels(scale) {
    const file = await painter.snapshot({ scale })
    check(file.type === 'image/png' && file.size > 512, 'Expected PNG output')
    const url = URL.createObjectURL(file)
    try {
      const image = new Image()
      image.src = url
      await image.decode()
      const target = document.createElement('canvas')
      target.width = image.naturalWidth
      target.height = image.naturalHeight
      const context = target.getContext('2d')
      context.drawImage(image, 0, 0)
      const rgba = context.getImageData(0, 0, target.width, target.height)
      target.width = target.height = 0
      return rgba
    } finally {
      URL.revokeObjectURL(url)
    }
  }
  function differences(a, b) {
    check(a.width === b.width && a.height === b.height, 'Mismatched PNG sizes')
    let changed = 0
    const left = new Uint32Array(a.data.buffer),
      right = new Uint32Array(b.data.buffer)
    for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) changed++
    return changed
  }
  const screen = (x, y) => painter.screen(x, y)
  const pick = (x, y, objectsOnly = false) => {
    const p = screen(x, y)
    return painter.pick(p.x, p.y, { objectsOnly })
  }
  const pixel = (x, y) => {
    const p = screen(x, y),
      rect = canvas.getBoundingClientRect()
    const ctx = canvas.getContext('2d')
    return Array.from(
      ctx.getImageData(
        Math.floor(((p.x - rect.left) * canvas.width) / rect.width),
        Math.floor(((p.y - rect.top) * canvas.height) / rect.height),
        1,
        1,
      ).data,
    )
  }
  canvas.addEventListener('pointerdown', event => {
    event.preventDefault()
    const p = painter.point(event.clientX, event.clientY)
    if (!p) return
    const picked = painter.pick(event.clientX, event.clientY, { objectsOnly: true })
    const word = encodeInput(game.project, { pointer: { x: p.u, y: p.v, down: true } })
    game.step(word)
    game.step()
    const rotate = painter.box.rotate
    painter.draw(game.frame(), { rotate })
    inputs.push({ type: event.pointerType, id: picked?.object, x: p.x, y: p.y, word })
  })
  const box = painter.draw(game.frame())
  check(
    canvas.width === w * devicePixelRatio && canvas.height === h * devicePixelRatio,
    'Live canvas density',
  )
  const margin = canvas.getBoundingClientRect()
  check(painter.point(margin.left + 1, margin.top + 1) === null, 'Letterbox coordinates')
  check(painter.point(margin.left + 1, margin.top + 1, true).inside === false, 'Drag clamping')
  check(pick(476, 188, true)?.object === 'mirror11', 'First mirror')
  check(pick(92, 380, true)?.object === 'lamp21', 'Green source')
  function status() {
    return { state: game.state, inputs, box: painter.box }
  }
  function settle() {
    for (let i = 0; i < 36; i++) game.step()
    painter.draw(game.frame())
    return status()
  }
  async function prove(tape, tick) {
    game.reset()
    for (let i = 0; i < tick; i++) check(game.step(tape[i]), 'Unexpected end')
    const frame = game.frame()
    check(frame.events.length > 0, 'Choose an active effect')
    painter.draw(frame)
    const clean = await pixels(1)
    check(clean.width === frame.width && clean.height === frame.height, 'Canonical PNG dimensions')
    game.seek(tick - 13)
    painter.draw(game.frame())
    const delta = differences(clean, await pixels(1))
    check(delta > 20, 'A moving frame should change')
    game.seek(tick)
    painter.draw(game.frame(), {
      grid: true,
      selected: frame.graphics[0].id,
      rotate: true,
      camera: { x: frame.width * 0.36, y: frame.height * 0.29, zoom: 1.75 },
    })
    const changed = differences(clean, await pixels(1))
    check(changed === 0, 'Rewind, turn and overlay changed ' + changed + ' world pixels')
    const retina = await pixels()
    check(
      retina.width === frame.width * 2 && retina.height === frame.height * 2,
      'Retina PNG dimensions',
    )
    let solid = 0
    for (let i = 3; i < retina.data.length; i += 4) solid += Number(retina.data[i] === 255)
    check(solid === retina.width * retina.height, 'Unexpected alpha')
    return { tick, changed, delta, pixels: clean.width * clean.height, retina: solid }
  }
  async function checkOptics() {
    const report = await prove(glassRun(), 200)
    let refused = false
    try {
      await pixels(100)
    } catch (e) {
      refused = e instanceof RangeError
    }
    check(refused, 'Pixel budget exceeded without a diagnostic')
    return report
  }
  function openSea() {
    const sea = arenaProject()
    check(sea.portrait === 'rotate', 'Portrait mode missing')
    fresh(sea)
    const box = painter.draw(game.frame(), { rotate: mobile })
    check(box.rotate === mobile, 'Rotation missing')
    check(pick(300, 168, true).object === 'reef1', 'Reef picking through rotation')
    check(pick(132, 92, true).object === 'post1', 'Mail picking through rotation')
    check(pick(132, 270).id === 'cabin', 'Boat centre')
    const [red, green, blue] = pixel(132, 92)
    check(red > 165 && green > 115 && red > blue, 'Wrong envelope pixel ' + [red, green, blue])
    return { box, target: screen(132, 92) }
  }
  async function checkSea() {
    const all = status()
    check(all.state.boatY < 270, 'Physical pointer should steer the boat north')
    return { last: inputs.at(-1), report: await prove(arenaRun(), 460) }
  }
  async function checkSprites() {
    async function asset(tint) {
      const art = document.createElement('canvas')
      art.width = art.height = 8
      const g = art.getContext('2d')
      g.fillStyle = tint
      g.fillRect(0, 0, 4, 4)
      const png = await new Promise(resolve => art.toBlob(resolve))
      return importAsset(await png.arrayBuffer(), { id: 'chip' })
    }
    const p = readGame({
      format: 'veyra.game.1',
      name: 'Sprite probe',
      surface: 'paper',
      background: '#dfe3dd',
      width: 320,
      height: 180,
      source: 'fn start() {} fn advance(command: int) {}',
      assets: [await asset('#ff0000')],
      objects: [{ id: 'piece', x: 80, y: 60 }],
      graphics: [
        {
          id: 'base',
          kind: 'disc',
          field: 'playObject',
          x: 'playObject.x',
          y: 'playObject.y',
          radius: 42,
          color: '#63a6b0',
        },
        {
          id: 'ink',
          kind: 'sprite',
          field: 'playObject',
          x: 'playObject.x',
          y: 'playObject.y',
          width: 64,
          height: 64,
          angle: Math.PI / 2,
          asset: 'chip',
        },
        { id: 'badge', kind: 'disc', x: 80, y: 60, radius: 8, color: '#081320' },
        { id: 'emptyRing', kind: 'ring', x: 130, y: 60, radius: 5, strokeWidth: 0, shadow: 3 },
        { id: 'zeroLine', kind: 'line', x: 127, y: 60, x2: 182, y2: 60, width: 0 },
        {
          id: 'caption',
          kind: 'text',
          x: 210,
          y: 90,
          width: 130,
          height: 20,
          text: 'Turn {value}|Earlier {value}',
          value: 2,
          color: '#242e36',
        },
      ],
    })
    for (const [tint, channel] of [
      ['#ff0000', 0],
      ['#00ff00', 1],
    ]) {
      if (channel === 1) p.assets = [await asset(tint)]
      fresh(p)
      check(painter.pick(100, 50) === null, 'Previous project still picked')
      let refused = false
      try {
        await painter.snapshot()
      } catch {
        refused = true
      }
      check(refused, 'Snapshot should need a drawn frame')
      painter.draw(game.frame(), { rotate: true })
      check(pick(100, 40).id === 'ink', 'Rotated sprite pixel')
      check(pick(60, 40).id === 'base', 'Transparent pixel should not conceal the base')
      check(pick(80, 60).id === 'badge', 'Forward painting order')
      check(pick(80, 60, true).object === 'piece', 'Object-only pick through artwork')
      check(!pick(135, 60), 'Zero-width graphics should be invisible')
      check(pixel(100, 40)[channel] > 250, 'Stale sprite cache on canvas')
      const picture = await pixels(1)
      const offset = (100 + 40 * picture.width) * 4
      check(
        picture.data[offset + channel] === 255 && picture.data[offset + 1 - channel] === 0,
        'Stale sprite cache in PNG',
      )
      const marked = game.frame()
      marked.graphics = marked.graphics.map(item =>
        item.id === 'caption' ? { ...item, text: '★ Moon {value}' } : item,
      )
      painter.draw(marked, { rotate: false })
      check(!painter.box.rotate, 'Return to regular view')
      check(differences(picture, await pixels(1)) > 30, 'Updated Unicode caption missing')
    }
    const c = document.createElement('canvas')
    c.width = 160
    c.height = 120
    document.body.append(c)
    const bare = createPainter(c, p, { reducedMotion: true, maxPixels: 80000 })
    const frame = game.frame()
    try {
      for (let i = 0; i < 5; i++) bare.draw(frame)
      check(c.clientWidth === 160 && c.clientHeight === 120, 'Intrinsic canvas growth on Retina')
      const scale = bare.resize(600, 400, 3)
      check(c.width * c.height <= 80000 && scale.dpr < 1, 'Live backing budget')
      bare.resize()
      bare.draw(frame, { selected: 'piece', grid: 16 })
      check(c.clientWidth === 160 && c.clientHeight === 120, 'Restore automatic sizing')
    } finally {
      bare.dispose()
      bare.dispose()
      c.remove()
    }
    let dead = false
    try {
      bare.draw(frame)
    } catch {
      dead = true
    }
    check(dead, 'Disposed painter should reject work')
    const effects = ['spark', 'trail', 'ring', 'pulse', 'label', 'burst']
    frame.events = effects.map((effect, i) => ({
      id: effect,
      label: 'Score',
      text: 'Value {value}',
      effect,
      value: 11,
      count: 12,
      color: '#be6428',
      x: 130 + (i % 3) * 62,
      y: 55 + Math.floor(i / 3) * 82,
      age: 0.12,
      duration: 0.65,
      dx: 0.3,
      dy: 0.3,
      serial: i,
      seed: i + 1,
      tick: 20,
    }))
    painter.draw(frame)
    const a = await pixels(1)
    painter.draw(frame, { grid: 20, selected: 'piece', rotate: true })
    check(
      differences(a, await pixels(1)) === 0,
      'Effects must depend only on recorded time and seed',
    )
    painter.draw({ ...frame, events: [] })
    check(differences(a, await pixels(1)) > 100, 'Expected visible particles')
    painter.dispose()
    game.dispose()
    return { colours: 2, effects: effects.length }
  }
  window.scene = { status, screen, settle, checkOptics, openSea, checkSea, checkSprites }
  return { box, scale: devicePixelRatio }
}

async function run(browser, mobile) {
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 780 } : { width: 1240, height: 820 },
    deviceScaleFactor: mobile ? 2 : 1,
    hasTouch: mobile,
  })
  const errors = [],
    network = []
  page.on('pageerror', e => errors.push(e.message))
  await page.route(/^https?:/, route => {
    network.push(route.request().url())
    return route.abort()
  })
  try {
    await page.setContent(
      '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0}canvas{display:block;margin:28px auto;touch-action:none}</style><canvas></canvas>',
    )
    await page.addScriptTag({ content: bundle.outputFiles[0].text })
    const start = await page.evaluate(setup, mobile)
    assert.equal(start.scale, mobile ? 2 : 1)
    const click = point =>
      mobile ? page.touchscreen.tap(point.x, point.y) : page.mouse.click(point.x, point.y)
    const route = [11, 23, 25, 34, 37, 45]
    for (const index of route) {
      const position = await page.evaluate(
        k => window.scene.screen(92 + (k % 7) * 96, 92 + Math.floor(k / 7) * 96),
        index,
      )
      await click(position)
    }
    const { state, inputs } = await page.evaluate(() => window.scene.settle())
    assert.equal(state.won, true)
    assert.equal(state.turnScore, 270)
    assert.equal(inputs.length, route.length)
    for (const [i, s] of inputs.entries()) {
      assert.equal(s.type, mobile ? 'touch' : 'mouse')
      assert.equal(Number(s.id.match(/\d+$/)[0]), route[i])
    }
    const glass = await page.evaluate(() => window.scene.checkOptics())
    const { box, target } = await page.evaluate(() => window.scene.openSea())
    assert.equal(box.rotate, mobile)
    await click(target)
    const sea = await page.evaluate(() => window.scene.checkSea())
    assert.equal(sea.last.id, 'post1')
    assert.ok(Math.abs(sea.last.x - 132) < 3 && Math.abs(sea.last.y - 92) < 3)
    const sprites = await page.evaluate(() => window.scene.checkSprites())
    assert.deepEqual(network, [])
    assert.deepEqual(errors, [])
    console.log(
      browser.browserType().name(),
      mobile ? 'touch 390 × 780 @2x' : 'mouse 1240 × 820 @1x',
      { glass, sea: sea.report, sprites },
    )
  } finally {
    await page.close()
  }
}
for (const type of engines) {
  const browser = await type.launch({
    headless: true,
    ...(type === chromium && process.platform === 'darwin'
      ? { channel: 'chromium', args: ['--use-angle=metal'] }
      : {}),
  })
  try {
    for (const mobile of [false, true]) await run(browser, mobile)
  } finally {
    await browser.close()
  }
}
