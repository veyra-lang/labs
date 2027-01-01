import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { initialDetail, batteryLimit } from '../web/rover-pack/perf.mjs'
import { budget, ratio, LARGE_FIELD, supportsRGB11 } from '../web/rover-pack/quality.mjs'
import { fitStrip } from '../web/rover-pack/prints.mjs'
import { distant } from '../web/rover-pack/fleet.mjs'
import { FLOOR, pacer, refreshHz } from '../web/rover-pack/pace.mjs'
import { coarse, drum, trim } from '../web/rover-pack/coarse.mjs'
import { prepare } from '../web/rover-pack/prepare.mjs'
import { acrossOf, bigFirst, endFor, rows, SIZES, strip } from '../web/rover-pack/thin.mjs'
import { variants } from '../web/rover-pack/variant.mjs'

/**
 * A screen and a graphics card with a short queue, as in a browser. `cost(scale,
 * t)` is the work of the card for one frame. The page is called on every step of
 * the screen, except while two frames wait for the card. Returns the gaps
 * between the pictures on the screen and the pacer.
 */
function drive(hz, cost, seconds, pace = pacer(), automatic = true, from = 0) {
  const step = 1000 / hz
  const shown = []
  let free = 0
  let last = 0
  let at = Math.ceil(from / step)
  const end = at + seconds * hz
  for (; at < end; at++) {
    const now = at * step
    if (free - now > step * 1.01) continue
    last = now
    if (!pace.tick(now, automatic)) continue
    free = Math.max(free, now) + cost(pace.scale, now)
    shown.push(Math.ceil(free / step - 0.001) * step)
  }
  const gaps = shown.slice(1).map((t, i) => t - shown[i])
  return { gaps, pace, last }
}
const mean = l => l.reduce((a, b) => a + b, 0) / l.length
const uneven = l => l.slice(1).filter((g, i) => Math.abs(g - l[i]) > 2).length / l.length

test('jitter on ProMotion never turns a stable 60 fps game into a 144 Hz miss', () => {
  const gaps = Array.from({ length: 30 }, (_, i) => (i % 2 ? 1000 / 60 - 6.9 : 6.9))
  assert.equal(refreshHz(gaps), 120)
  assert.equal(refreshHz(gaps.map((v, i) => v + (i % 5 ? 0 : 1000 / 120))), 120)
  const pace = pacer()
  pace.crowded = true
  let t = 0,
    drawn = 0
  for (let i = 0; i < 18 * 120; i++) {
    t += gaps[i % gaps.length]
    if (pace.tick(t, true, false)) {
      pace.worked(7)
      if (i >= 17 * 120) drawn++
    }
  }
  assert.equal(pace.step, 1000 / 120)
  assert.equal(drawn, 60)
  assert.equal(pace.scale, 1)
  assert.equal(pace.level, 1)
})

test('a machine that is fast enough is left alone', () => {
  for (const hz of [60, 90, 120, 144]) {
    const { gaps, pace } = drive(hz, () => 4, 20)
    assert.equal(pace.scale, 1)
    assert.equal(pace.every, 1)
    assert.ok(Math.abs(mean(gaps) - 1000 / hz) < 0.1, hz + ' Hz')
    assert.ok(Math.abs(pace.step - 1000 / hz) < 0.2)
  }
})

test('60 Hz: a slow card gets a smaller picture and then keeps every step', () => {
  // 22 ms at full size; most of it depends on the number of pixels.
  const run = drive(60, s => 3 + 19 * s * s, 30)
  assert.ok(run.pace.scale < 0.88 && run.pace.scale >= FLOOR)
  const late = run.gaps.slice(-600)
  assert.ok(late.filter(g => g > 20).length < 12, 'late frames ' + late.filter(g => g > 20).length)
})

test('the size settles instead of swinging', () => {
  const pace = pacer()
  let changes = 0
  let old = 1
  drive(
    60,
    s => {
      if (s !== old) changes++
      old = s
      return 3 + 19 * s * s
    },
    120,
    pace,
  )
  assert.ok(changes < 16, changes + ' changes in two minutes')
})

test('120 Hz: a machine for 80 pictures shows a steady 60', () => {
  const { gaps, pace } = drive(120, () => 12, 20)
  assert.equal(pace.every, 2)
  assert.equal(pace.scale, 1)
  const late = gaps.slice(-300)
  assert.ok(uneven(late) < 0.02, 'uneven ' + uneven(late))
  assert.ok(Math.abs(mean(late) - 1000 / 60) < 0.3)
})

test('90 Hz: 45 pictures only when nothing better holds', () => {
  const { pace, gaps } = drive(90, s => 2 + 24 * s * s, 60)
  assert.ok(pace.every <= 2)
  assert.ok(uneven(gaps.slice(-300)) < 0.1)
})

test('one hitch does not change anything', () => {
  const { pace } = drive(60, (s, t) => (t > 5000 && t < 5010 ? 90 : 6), 20)
  assert.equal(pace.scale, 1)
  assert.equal(pace.every, 1)
})

test('a stop and a hidden tab are not slow frames', () => {
  const pace = pacer()
  const a = drive(60, () => 5, 5, pace)
  drive(60, () => 5, 5, pace, true, a.last + 60000)
  assert.equal(pace.scale, 1)
  assert.equal(pace.every, 1)
})

test('a level chosen by hand keeps its sharpness', () => {
  const { pace } = drive(60, () => 30, 20, pacer(), false)
  assert.equal(pace.scale, 1)
  assert.equal(pace.every, 1)
})

test('when the script is slow, the picture stays sharp', () => {
  const pace = pacer()
  for (let i = 0; i < 200; i++) pace.worked(24)
  drive(
    60,
    () => {
      pace.worked(24)
      return 24
    },
    20,
    pace,
  )
  assert.equal(pace.scale, 1)
  assert.ok(pace.level < 1)
})

test('automatic detail can choose high on a powerful laptop, even in a narrow window', () => {
  const laptop = { cores: 12, texture: 16384, samples: 4 }
  assert.equal(initialDetail(laptop), 2)
  assert.equal(initialDetail({ ...laptop, small: true }), 2)
  assert.equal(initialDetail({ ...laptop, cores: 4 }), 1)
  assert.equal(initialDetail({ ...laptop, texture: 8192 }), 1)
  assert.equal(initialDetail({ ...laptop, memory: 2 }), 0)
  assert.equal(initialDetail({ ...laptop, handheld: true }), 1)
  assert.equal(initialDetail({ ...laptop, handheld: true, small: true }), 0)
  assert.equal(initialDetail({ ...laptop, handheld: true, saver: true }), 0)
  assert.equal(initialDetail({}), 1)
})

test('only a crowded automatic High race spends less on offscreen passes', () => {
  const desk = { quality: 2, cores: 12, memory: 8, texture: 16384, samples: 4 }
  const high = budget(desk)
  const field = budget({ ...desk, autoDrivers: LARGE_FIELD })
  assert.ok(field.highField)
  assert.equal(field.base, high.base)
  assert.equal(field.filter, high.filter)
  assert.equal(field.samples, 2)
  assert.equal(field.shadow, 1536)
  assert.equal(ratio(field, 'track', 2, 1512, 982, 2), ratio(high, 'track', 2, 1512, 982, 2))
  assert.equal(high.highField, false)
  assert.equal(high.shadow, 2048)
  assert.equal(high.samples, 4)
  for (const options of [
    { autoDrivers: LARGE_FIELD - 1 },
    { autoDrivers: 30, quality: 1 },
    { autoDrivers: 30, handheld: true },
    { autoDrivers: 30, saver: true },
    { autoDrivers: 30, quality: 3 },
  ]) {
    const value = budget({ ...desk, ...options })
    assert.equal(value.highField, false)
    assert.deepEqual(value, budget({ ...desk, ...options, autoDrivers: 0 }))
  }
})

test('packed HDR requires rendering support at the actual sample count', () => {
  const gl = {
    RENDERBUFFER: 1,
    R11F_G11F_B10F: 2,
    SAMPLES: 3,
    getExtension: () => null,
    getInternalformatParameter: (...args) => {
      assert.deepEqual(args, [1, 2, 3])
      return new Int32Array([4, 2])
    },
  }
  const renderer = { getContext: () => gl }
  assert.equal(supportsRGB11(), false)
  assert.equal(supportsRGB11(renderer), false)
  gl.getExtension = key => key === 'EXT_color_buffer_float'
  assert.equal(supportsRGB11(renderer), true)
  gl.getInternalformatParameter = () => new Int32Array([4])
  assert.equal(supportsRGB11(renderer), false)
  gl.getInternalformatParameter = () => null
  assert.equal(supportsRGB11(renderer), false)
})

test('a slow start keeps pixels until persistent pressure and does not affect the next race', () => {
  const pace = pacer()
  pace.crowded = pace.highField = true
  const frame = i => {
    if (pace.tick(100 + (i * 1000) / 30)) pace.worked(4)
  }
  for (let i = 0; i < 70; i++) frame(i)
  assert.equal(pace.scale, 0.82)
  for (let i = 70; i < 230; i++) frame(i)
  assert.equal(pace.level, 0.5)
  assert.equal(pace.scale, FLOOR)
  pace.restart()
  assert.equal(pace.scale, 1)
  assert.ok(!pace.highField && !pace.crowded)
})

test('a 120 Hz handset draws sixty sharp pictures per second', () => {
  const pace = pacer()
  let rendered = 0
  for (let i = 1; i <= 360; i++) {
    if (pace.tick((i * 1000) / 120, true, true) && i > 240) rendered++
  }
  assert.equal(rendered, 60)
  assert.equal(pace.scale, 1)
  pace.scale = FLOOR
  pace.level = 0.5
  pace.worked(48)
  pace.restart()
  assert.equal(pace.every, 1)
  assert.equal(pace.script, 0)
  assert.equal(pace.scale, 1)
  assert.equal(pace.level, 1)
  assert.ok(!pace.known)
})

test('the idle menu wakes up on the next frame and never delays a race', () => {
  const wait = batteryLimit()
  let frames = 0
  for (let i = 0; i < 240; i++) if (!wait((1000 * i) / 120, 20)) frames++
  assert.equal(frames, 40)
  assert.equal(wait(1975, 60), false)
  assert.equal(wait(1983, 60), true)
  assert.equal(wait(1984, 0), false)
})

test('the distant field follows camera depth and keeps nearby shadow casters', () => {
  const id = { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }
  const camera = { matrixWorldInverse: id, projectionMatrix: id, far: 120 }
  const test = (x, z) => distant(camera, { x, y: 0, z }, 9)
  assert.equal(test(0, 4), 0)
  assert.equal(test(0, 6), -1)
  assert.equal(test(0, -8), 0)
  assert.equal(test(0, -10), 1)
  assert.equal(test(28, -17), -1)
  assert.equal(test(0, -123), -1)
  id.elements[5] = 7
  assert.equal(test(0, -24), 0, 'a long lens keeps a large subject detailed')
})

test('Ultra adds resolution on desktop and obeys tight GPU and handheld ceilings', () => {
  const desk = { quality: 3, cores: 12, memory: 16, texture: 16384, samples: 4 }
  const max = budget(desk),
    high = budget({ ...desk, quality: 2 })
  assert.ok(max.full && !high.full)
  assert.equal(max.base, 2)
  assert.ok(max.shadow > high.shadow && max.filter > high.filter)
  for (const [w, h, dpr] of [
    [1512, 982, 2],
    [1920, 1080, 1],
    [3840, 2160, 2],
  ]) {
    assert.ok(ratio(max, 'track', 2, w, h, dpr) > ratio(high, 'track', 2, w, h, dpr))
  }
  for (const q of [
    budget({ ...desk, handheld: true }),
    budget({ ...desk, texture: 4096, cores: 2 }),
  ]) {
    assert.ok(q.ultra && !q.full)
    for (const [w, h] of [
      [390, 844],
      [844, 390],
      [3840, 2160],
      [480, 6250],
    ]) {
      const scale = ratio(q, 'track', q.base, w, h, 3)
      assert.ok(w * h * scale * scale <= q.pixels + 1)
      assert.ok(Math.max(w, h) * scale <= q.maximum)
    }
  }
})

test('a long lap fits small GPUs without interpolating different road IDs', () => {
  const original = {
    width: 2,
    height: 6,
    data: Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]),
  }
  const texture = { image: original }
  fitStrip(texture, 6)
  assert.equal(texture.image, original)
  fitStrip(texture, 3)
  assert.equal(texture.image.height, 3)
  assert.deepEqual([...texture.image.data], [1, 2, 5, 6, 9, 10])
  assert.equal(original.height, 6)
})

test('the pictures that load ahead are the ones the game uses', async t => {
  const site = process.env.VEYRA_SITE
  if (!site) return t.skip('set VEYRA_SITE to the published site')
  const { roads } = await import('../web/rover-pack/perf.mjs')
  const page = readFileSync(site + '/rover/index.html', 'utf8')
  for (const name of [...roads(true), ...roads(false)]) {
    assert.ok(existsSync(site + '/rover/assets/road/' + name), name)
    assert.ok(page.includes(name.replace('-small', '').split('.')[0]), name)
  }
})

test('kept shader settings are used again only when nothing changed', () => {
  const variant = variants()
  const material = { version: 1, side: 0, envMap: null, blending: 1 }
  const scene = { environment: {}, fog: null }
  const renderer = { toneMapping: 4, shadowMap: { enabled: true, type: 1 } }
  const thing = more => ({
    geometry: { attributes: { position: {}, normal: {} }, morphAttributes: {} },
    ...more,
  })
  const ask = ({
    m = material,
    lights = 3,
    shadows = 1,
    s = scene,
    o = thing(),
    to = null,
    r = renderer,
  } = {}) => variant(m, lights, shadows, s, o, to, r)
  const first = ask()
  assert.equal(ask(), first, 'another mesh of the same kind')
  const others = [
    ask({ o: thing({ isInstancedMesh: true }) }),
    ask({ o: thing({ isInstancedMesh: true, instanceColor: {} }) }),
    ask({ lights: 4 }),
    ask({ shadows: 0 }),
    ask({ to: {} }),
    ask({ s: { environment: {}, fog: null } }),
    ask({ s: { ...scene, fog: {} } }),
    ask({ r: { ...renderer, toneMapping: 0 } }),
    ask({ m: { ...material } }),
  ]
  assert.equal(new Set([first, ...others]).size, others.length + 1)
  assert.equal(ask(), first, 'still there')
  for (const change of [{ version: 2 }, { side: 2 }, { map: {} }, { alphaTest: 0.5 }]) {
    Object.assign(material, change)
    assert.notEqual(ask(), first, Object.keys(change)[0])
  }
  // What the comparison does not cover is worked out every time.
  const skinned = thing({ isSkinnedMesh: true })
  assert.notEqual(ask({ o: skinned }), ask({ o: skinned }))
})

test('the first picture shows everything once and leaves the scene as it was', () => {
  const geometry = count => ({ drawRange: { start: 0, count } })
  const things = [
    { isMesh: true, isInstancedMesh: true, visible: false, frustumCulled: true, count: 0 },
    { isMesh: true, visible: true, frustumCulled: true, geometry: geometry(Infinity) },
    { isMesh: true, visible: true, frustumCulled: true, geometry: geometry(0) },
    { isMesh: true, isInstancedMesh: true, visible: true, frustumCulled: false, count: 5 },
    { visible: false, frustumCulled: true },
    { isLight: true, visible: false },
  ]
  const before = structuredClone(things)
  let seen = null
  const target = class {
    dispose() {}
  }
  const renderer = broken => ({
    getContext: () => ({ readPixels() {} }),
    setScissorTest() {},
    setScissor() {},
    setRenderTarget() {},
    render() {
      seen = structuredClone(things)
      if (broken) throw Error('lost')
    },
  })
  const scene = { traverse: f => things.forEach(f) }
  prepare({ Target: target }, renderer(false), scene, {}, false)
  assert.ok(seen.slice(0, 5).every(o => o.visible))
  assert.ok(seen.slice(0, 4).every(o => !o.frustumCulled && (o.count ?? 1) === 1))
  assert.equal(seen[1].geometry.drawRange.count, 3)
  assert.equal(seen[2].geometry.drawRange.count, 0)
  assert.equal(seen[5].visible, false, 'lights keep their number')
  assert.deepEqual(things, before)
  assert.throws(() => prepare({ Target: target }, renderer(true), scene, {}, true))
  assert.deepEqual(things, before, 'also after a fault')
})

test('rougher shapes: small pieces go, big ones and their places stay', () => {
  // A plate of 1 m, a bolt of 1 cm and a part that came off (no size).
  const position = new Float32Array([
    0, 0, 0, 1, 0, 0, 0, 0, 1, 5, 0, 0, 5.01, 0, 0, 5, 0, 0.01, 7, 0, 0, 9, 0, 0, 7, 0, 2,
  ])
  const cut = trim(position, [0, 1, 2, 3, 4, 5, 6, 6, 6], 0.03)
  assert.deepEqual([...cut.position], [0, 0, 0, 1, 0, 0, 0, 0, 1])
  assert.deepEqual(cut.index, [0, 1, 2])
})

test('rougher shapes: a wheel is a closed drum of the same size', () => {
  const { position, index } = drum(new Float32Array([0.1, -0.03, 0, 0, 0.04, -0.105]), 16)
  assert.equal(index.length / 3, 16 * 2 + 14 * 2)
  const edges = new Map()
  let volume = 0
  for (let i = 0; i < index.length; i += 3) {
    const t = [index[i], index[i + 1], index[i + 2]]
    const [a, b, c] = t.map(v => position.subarray(v * 3, v * 3 + 3))
    volume +=
      (a[0] * (b[1] * c[2] - b[2] * c[1]) +
        a[1] * (b[2] * c[0] - b[0] * c[2]) +
        a[2] * (b[0] * c[1] - b[1] * c[0])) /
      6
    for (let k = 0; k < 3; k++) {
      const key = t[k] + '>' + t[(k + 1) % 3]
      assert.ok(!edges.has(key), 'both sides of an edge look the same way')
      edges.set(key, 1)
    }
  }
  for (const key of edges.keys()) assert.ok(edges.has(key.split('>').reverse().join('>')), key)
  // Outside is outside: the volume is positive and close to that of a wheel.
  const round = Math.PI * 0.105 ** 2 * 0.07
  assert.ok(volume > 0.96 * round && volume < round, String(volume / round))
})

test('rougher shapes: only during the pass, and never for a body that is cut open', () => {
  class Geometry {
    attributes = {}
    userData = {}
    drawRange = { start: 0, count: Infinity }
    setAttribute(name, a) {
      this.attributes[name] = a
    }
    setIndex(list) {
      this.index = { array: Uint16Array.from(list), count: list.length }
    }
    dispose() {
      this.gone = true
    }
  }
  const T = {
    Geometry,
    Attribute: class {
      constructor(array) {
        this.array = array
      }
    },
  }
  const plate = () => {
    const g = new Geometry()
    g.setAttribute('position', new T.Attribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 0, 1])))
    g.setIndex([0, 1, 2])
    return g
  }
  const names = [
    'Chassis, optics and cargo tub',
    'Hinged cover and number plate',
    'Six independently driven tires',
    'Independent dampers and drive arms',
    'Flexible mast',
  ]
  const one = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
  const rover = () => {
    const parts = names.map(name => ({
      name,
      geometry: plate(),
      castShadow: true,
      visible: true,
      count: 6,
      instanceMatrix: { array: new Float32Array(Array(6).fill(one).flat()) },
      position: { x: 0, y: 0, z: 0 },
      quaternion: { x: 0, y: 0, z: 0 },
    }))
    return { parts, root: { getObjectByName: name => parts.find(p => p.name === name) } }
  }
  const [mine, rival] = [rover(), rover()]
  const [body, lid, tires, legs, mast] = mine.parts
  const shown = r => r.parts.map(p => p.geometry)
  const dark = r => r.parts.map(p => p.castShadow)
  const before = [shown(mine), shown(rival)]
  const as = () => {
    assert.deepEqual([shown(mine), shown(rival)], before)
    assert.ok([...dark(mine), ...dark(rival)].every(Boolean))
  }
  const rough = coarse(T)
  const low = { body: plate(), lid: plate(), tire: plate(), leg: plate() }
  rough.rovers([mine, rival], [{ loadout: {} }, { loadout: {} }], 0, 0, () => low)
  rough.use('mirror')
  assert.deepEqual(shown(mine), [low.body, low.lid, low.tire, low.leg, mast.geometry])
  assert.deepEqual(shown(rival), before[1])
  rough.use(null)
  as()
  // Body, lid and six legs are one shape while the lid is shut.
  rough.use('shade')
  assert.equal(body.geometry.index.count, 3 * 8)
  assert.deepEqual(dark(mine), [true, false, true, false, true])
  assert.deepEqual(dark(rival), [true, false, true, false, false])
  assert.notEqual(tires.geometry, before[0][2])
  rough.use(null)
  as()
  lid.quaternion.x = 0.1
  rough.use('shade')
  assert.equal(body.geometry.index.count, 3 * 7)
  assert.deepEqual(dark(mine), [true, true, true, false, true])
  rough.use(null)
  as()
  body.geometry.userData.open = true
  rough.use('shade')
  assert.equal(body.geometry, before[0][0])
  assert.ok(lid.castShadow && legs.castShadow)
  rough.clear()
  as()
  assert.ok(low.body.gone && !before[0][0].gone)
})

test('far away: big pieces come first, and nothing is lost', () => {
  const position = []
  const index = []
  // Triangles of 2 cm, 2 m, 10 cm, 0.7 m.
  for (const size of [0.02, 2, 0.1, 0.7]) {
    const n = position.length / 3
    position.push(n, 0, 0, n + size, 0, 0, n, size, 0)
    index.push(n, n + 1, n + 2)
  }
  const { index: sorted, ends } = bigFirst(new Float32Array(position), Uint16Array.from(index))
  assert.deepEqual([...sorted], [3, 4, 5, 9, 10, 11, 6, 7, 8, 0, 1, 2])
  assert.equal(endFor(0.001, ends, 12), 12)
  assert.equal(endFor(0.05, ends, 12), 9)
  assert.equal(endFor(0.2, ends, 12), 6)
  assert.equal(endFor(9, ends, 12), 3)
  // What is left out is always smaller than asked for.
  for (const least of [0.03, 0.07, 0.4, 1.2])
    assert.ok(SIZES.some(s => s <= least && endFor(least, ends, 12) >= 3))
})

test('far away: the road keeps its ends and every bump', () => {
  const across = 4
  const n = 24
  const position = []
  // Flat, with one step of 20 cm after row 13.
  for (let r = 0; r <= n; r++)
    for (let c = 0; c <= across; c++) position.push(c, r > 13 ? 0.2 : 0, r * 0.13)
  const index = []
  for (let r = 0; r < n; r++)
    for (let c = 0; c < across; c++) {
      const a = (r + 1) * (across + 1) + c + 1
      index.push(a - across - 2, a - across - 1, a, a - across - 2, a, a - 1)
    }
  const list = Uint16Array.from(index)
  assert.equal(acrossOf(list), across)
  assert.equal(acrossOf(Uint16Array.from([0, 1, 2, 0, 2, 3])), 0)
  const kept = rows(position, across, 0, n, 4, 0.025)
  assert.equal(kept[0], 0)
  assert.equal(kept.at(-1), n)
  assert.ok(kept.includes(13) && kept.includes(14), 'both sides of the step stay')
  assert.ok(kept.length < 10)
  // Every row in the pattern of the grid gives the grid itself.
  const all = Array.from({ length: n + 1 }, (_, r) => r)
  assert.deepEqual(strip(list, across, all), index)
  assert.equal(strip(list, across, kept).length, (kept.length - 1) * across * 6)
})

test('winter road keeps the manual picture, reach, detail and shadow budget', () => {
  const device = { memory: 8, cores: 12, samples: 4, texture: 16384 }
  for (const q of [0, 1, 2, 3]) {
    const standard = budget({ ...device, quality: q })
    for (const theme of ['ice', 'slush', 'lights']) {
      const winter = budget({ ...device, quality: q, theme })
      assert.equal(winter.winter, q > 0)
      assert.equal(winter.highField, false)
      assert.equal(winter.samples, q > 0 ? 2 : standard.samples)
      for (const k of ['base', 'ultra', 'full', 'shadow', 'pixels', 'filter'])
        assert.equal(winter[k], standard[k])
      assert.equal(
        ratio(winter, 'track', winter.base, 1728, 1007, 2),
        ratio(standard, 'track', standard.base, 1728, 1007, 2),
      )
    }
  }
  assert.equal(budget({ ...device, quality: 2, theme: 'surf' }).samples, 4)
  assert.equal(budget({ ...device, quality: 3, theme: 'slush', samples: 1 }).samples, 1)
})
