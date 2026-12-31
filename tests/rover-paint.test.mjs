import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import {
  LIMITS,
  checkPaint,
  fromDecal,
  fromText,
  mirrored,
  openPaint,
  pack,
  picsOf,
  stillWebp,
  tidy,
  toText,
  unpack,
} from '../web/rover-pack/paint/art.mjs'
import { SHAPES, clearLike, visible } from '../web/rover-pack/paint/cut.mjs'
import { fitNumber, rearNumber } from '../web/rover-pack/paint/liveries.mjs'
import { fromLink } from '../web/rover-pack/paint/maker.mjs'
import { NAMES } from '../web/rover-pack/paint/names.mjs'
import { fromRoom, plan } from '../web/rover-pack/paint/room.mjs'
import {
  NEXT,
  SIDES,
  SIX,
  addKind,
  carry,
  shellOf,
  spot,
  unfold,
  unspot,
  wrap,
} from '../web/rover-pack/paint/shell.mjs'
import { covers, lay, lift, spread } from '../web/rover-pack/paint/stick.mjs'
import { GROUPS, STICKERS } from '../web/rover-pack/paint/stickers.mjs'
import { LOOKS, view } from '../web/rover-pack/paint/view.mjs'
import { places } from '../web/rover-pack/places/paint.mjs'

const near = (a, b, e = 1e-3) => assert.ok(Math.abs(a - b) <= e, `${a} is not near ${b}`)

/** The smallest lossless picture: only its head matters here. */
function webp(w = 16, h = 16, extra = '') {
  const bits = ((w - 1) | ((h - 1) << 14) | (1 << 28)) >>> 0
  const data = [0x2f, bits & 255, (bits >> 8) & 255, (bits >> 16) & 255, bits >>> 24, 0, 0, 0]
  const le = n => String.fromCharCode(n & 255, (n >> 8) & 255, (n >> 16) & 255, n >>> 24)
  const chunk = (name, s) => name + le(s.length) + s + (s.length & 1 ? '\0' : '')
  const body = 'WEBP' + extra + chunk('VP8L', String.fromCharCode(...data))
  return 'data:image/webp;base64,' + btoa('RIFF' + le(body.length) + body)
}

test('every sticker has a number for the short text and a drawing', () => {
  assert.ok(NAMES.length >= 40 && NAMES.length <= 256)
  assert.equal(new Set(NAMES).size, NAMES.length)
  assert.deepEqual([...NAMES].sort(), Object.keys(STICKERS).sort())
  for (const s of Object.values(STICKERS)) {
    assert.ok(GROUPS.includes(s.group), s.id)
    assert.ok(s.name && s.box[0] > 0 && s.box[1] > 0, s.id)
  }
  // Designs on the way hold numbers, so the list may only grow at its end.
  const first = createHash('sha256').update(NAMES.slice(0, 100).join()).digest('hex')
  assert.equal(first.slice(0, 16), '37169673d3a26a06')
})

test('a design survives the short text', () => {
  const items = Array.from({ length: LIMITS.items }, (_, i) => ({
    id: i % 9 === 4 ? '#p' + (i % 5) : NAMES[i % NAMES.length],
    side: SIDES[i % 5],
    x: (i % 13) / 12,
    y: (i % 7) / 6,
    size: 0.05 * 1.06 ** i,
    turn: i * 37 - 180,
    flip: i % 2 === 1,
    only: i % 3 === 1,
    alpha: i % 4 ? 1 : 0.5,
    tint: i % 5 ? undefined : '#12aBc3',
  }))
  const design = tidy({ items, bare: true })
  const text = pack(design)
  assert.ok(text.length <= LIMITS.code, String(text.length))
  assert.match(text, /^A[\w-]+$/)
  const back = unpack(text)
  assert.equal(back.items.length, design.items.length)
  assert.equal(back.bare, true)
  const keys = picsOf(design)
  back.items.forEach((b, i) => {
    const a = design.items[i]
    assert.equal(b.id, a.id[0] === '#' ? '#' + keys.indexOf(a.id.slice(1)) : a.id)
    for (const k of ['side', 'flip', 'only', 'alpha', 'tint']) assert.equal(b[k], a[k], k)
    near(b.x, a.x)
    near(b.y, a.y)
    near(b.size / a.size, 1, 2e-3)
    near(((b.turn - a.turn + 540) % 360) - 180, 0, 0.1)
  })
  assert.equal(pack(unpack(text)), text)
})

test('bad designs are cleaned or refused', () => {
  for (const bad of [null, 3, 'x', {}, { items: 'x' }, { items: [] }, { items: [{}] }])
    assert.equal(tidy(bad), null)
  const [item] = tidy({ items: [{ id: NAMES[0], side: 'lid', x: 1e9, size: -4, turn: 725 }] }).items
  assert.equal(item.x, 1.25)
  assert.equal(item.size, 0.02)
  assert.equal(item.turn, 5)
  assert.equal(tidy({ items: [{ id: '__proto__', side: 'lid' }] }), null)
  assert.equal(tidy({ items: [{ id: '#a"b', side: 'lid' }] }), null)
  assert.equal(tidy({ items: [{ id: NAMES[0], side: 'wheel' }] }), null)
  const many = tidy({ items: Array(500).fill({ id: NAMES[1], side: 'left' }) })
  assert.equal(many.items.length, LIMITS.items)
  const own = tidy({
    items: Array.from({ length: 20 }, (_, i) => ({ id: '#k' + i, side: 'left' })),
  })
  assert.equal(picsOf(own).length, LIMITS.pics)
  for (const bad of ['', 'A', 'B' + 'A'.repeat(20), 'A?', 'AB', 'A' + 'A'.repeat(5000)])
    assert.equal(unpack(bad), null)
  const text = pack({ items: [{ id: NAMES[3], side: 'back' }] })
  for (let i = 2; i < text.length - 1; i++) assert.equal(unpack(text.slice(0, i)), null)
  assert.deepEqual(fromText(toText(Uint8Array.of(1, 2, 3, 4))), Uint8Array.of(1, 2, 3, 4))
})

test('only small still pictures come through', () => {
  const fine = stillWebp(webp(300, 200))
  assert.deepEqual([fine.width, fine.height], [300, 200])
  assert.equal(stillWebp(webp(5000, 10)), null)
  assert.equal(stillWebp('data:image/svg+xml;base64,' + btoa('<svg/>')), null)
  assert.equal(stillWebp(webp(8, 8, 'ANIM\x06\0\0\0\0\0\0\0\0\0')), null)
  assert.equal(stillWebp(webp(8, 8), 4), null)
  // Notes inside the file (place, camera) are dropped.
  assert.equal(stillWebp(webp(8, 8, 'EXIF\x04\0\0\0abcd')).src, stillWebp(webp(8, 8)).src)
})

test('what comes from others is checked as a whole', () => {
  const design = { items: ['#a', NAMES[5], '#b'].map(id => ({ id, side: 'back' })) }
  const code = pack(design)
  const both = checkPaint({ code, pics: [webp(20, 20), webp(30, 30)] })
  assert.deepEqual(both, { code, pics: [stillWebp(webp(20, 20)).src, stillWebp(webp(30, 30)).src] })
  // A bad picture goes, the rest stays and is numbered again.
  const one = openPaint({ code, pics: ['data:text/html,x', webp(30, 30)] })
  assert.deepEqual(
    one.items.map(i => i.id),
    [NAMES[5], '#0'],
  )
  assert.equal(one.pics[0], stillWebp(webp(30, 30)).src)
  for (const bad of [null, 1, {}, { code: 5 }, { code: 'A' }, { code, pics: 7 }])
    assert.doesNotThrow(() => checkPaint(bad))
  assert.equal(checkPaint({ code: 'A' }), null)
})

test('decals of the first version find their place', () => {
  const [left, right] = fromDecal(
    { side: 'both', x: 0.5, y: 0.5, scale: 0.65, rotation: 0 },
    '#d',
    100,
    100,
  )
  assert.equal(left.side, 'left')
  assert.equal(right.side, 'right')
  near(left.x + right.x, 1, 0.01)
  // As wide as on the old page, in metres.
  near(lay(left, SIX).long, 0.65 * 0.486, 0.004)
  assert.equal(fromDecal({ side: 'lid' }, '#d', 4, 3)[0].side, 'lid')
  assert.equal(fromDecal({}, '#d', 4, 3)[0].side, 'left')
  assert.equal(fromRoom({ side: 'left', x: 0.5, y: 0.5, scale: 0.65, rotation: 0 }, {}), null)
  assert.equal(
    fromRoom({ side: 'both', x: 0.5, y: 0.5, scale: 3.3745, rotation: 0 }, {}).middle,
    'left',
  )
  assert.equal(
    fromRoom({ side: 'right', x: 0.5, y: 0.5, scale: 3.3746, rotation: 0 }, {}).middle,
    'right',
  )
})

test('the other side of the rover', () => {
  const item = tidy({ items: [{ id: NAMES[0], side: 'left', x: 0.2, y: 0.3, turn: 20 }] }).items[0]
  const twin = mirrored(item)
  assert.deepEqual(
    [twin.side, twin.x, twin.y, twin.turn, twin.flip],
    ['right', 0.8, 0.3, -20, true],
  )
  assert.deepEqual(mirrored(twin), item)
  assert.equal(mirrored(item, true).flip, undefined)
})

test('panels lie apart on the sheet, for every kind of body', () => {
  addKind('box-test', { x: 0.4, y: [0.16, 0.7], z: [-0.5, 0.45] })
  assert.equal(shellOf('nothing like it'), SIX)
  for (const shell of [SIX, shellOf('box-test')]) {
    const boxes = [...SIDES.map(s => shell.cell[s]), shell.plate].map(c => [
      c.x,
      c.y,
      c.x + c.w,
      c.y + c.h,
    ])
    boxes.forEach((a, i) => {
      assert.ok(
        a[0] >= 0 &&
          a[1] >= 0 &&
          a[2] <= shell.sheet.width + 1e-6 &&
          a[3] <= shell.sheet.height + 1e-6,
      )
      for (const b of boxes.slice(i + 1))
        assert.ok(
          a[2] <= b[0] + 1e-6 || b[2] <= a[0] + 1e-6 || a[3] <= b[1] + 1e-6 || b[3] <= a[1] + 1e-6,
        )
    })
    for (const side of SIDES) {
      const [u0, u1, v0, v1] = shell.face[side]
      const [u, v] = [u0 + (u1 - u0) * 0.3, v0 + (v1 - v0) * 0.6]
      const place = unspot(...spot(side, u, v, shell), shell)
      assert.equal(place.side, side)
      near(place.u, u, 1e-6)
      near(place.v, v, 1e-6)
      const item = lift(shell, side, u, v)
      const there = lay({ ...item, size: 0.4, turn: 0 }, shell)
      near(there.u, u, 1e-6)
      near(there.v, v, 1e-6)
    }
  }
})

test('a sticker on an edge goes on on the next side', () => {
  for (const from of SIDES)
    for (const to of NEXT[from]) {
      const [u0, u1, v0, v1] = SIX.face[from]
      const t = unfold(from, to, (u0 + u1) / 2, (v0 + v1) / 2, 0.05)
      if (!t) continue
      near(Math.hypot(t.cos, t.sin), 1, 1e-6)
      const [a, b] = [carry(t, 0.1, 0.1), carry(t, 0.2, 0.1)]
      near(Math.hypot(a[0] - b[0], a[1] - b[1]), 0.1, 1e-6)
    }
  const [u0, u1, , v1] = SIX.face.back
  const item = { id: NAMES[0], ...lift(SIX, 'back', (u0 + u1) / 2, v1 - 0.01), size: 0.6, turn: 0 }
  const on = spread(item, SIX).map(p => p.side)
  assert.equal(on[0], 'back')
  assert.ok(on.includes('lid'))
  assert.deepEqual(
    spread({ ...item, only: true }, SIX).map(p => p.side),
    ['back'],
  )
  assert.ok(covers(item, SIX, null, 'back', (u0 + u1) / 2, v1 - 0.02))
  assert.ok(!covers(item, SIX, null, 'left', 0, 0.4))
})

test('the shell of another kind gets its places on the sheet', () => {
  addKind('box-test', { x: 0.4, y: [0.16, 0.7], z: [-0.5, 0.45] })
  const shell = shellOf('box-test')
  // One triangle on each wall and the roof, and one of the tyres (region 9).
  const walls = {
    left: [
      [-0.4, 0.3, -0.2],
      [-0.4, 0.3, 0.2],
      [-0.4, 0.6, 0],
      [-1, 0, 0],
    ],
    right: [
      [0.4, 0.3, 0.2],
      [0.4, 0.3, -0.2],
      [0.4, 0.6, 0],
      [1, 0, 0],
    ],
    back: [
      [-0.2, 0.3, 0.45],
      [0.2, 0.3, 0.45],
      [0, 0.6, 0.45],
      [0, 0, 1],
    ],
    front: [
      [0.2, 0.3, -0.5],
      [-0.2, 0.3, -0.5],
      [0, 0.6, -0.5],
      [0, 0, -1],
    ],
    lid: [
      [-0.2, 0.7, 0.2],
      [0.2, 0.7, 0.2],
      [0, 0.7, -0.2],
      [0, 1, 0],
    ],
  }
  const mesh = { points: [], normals: [], colours: [], finishes: [], uv: [], indices: [] }
  const add = ([a, b, c, n], region) => {
    for (const point of [a, b, c]) {
      mesh.indices.push(mesh.points.length / 3)
      mesh.points.push(...point)
      mesh.normals.push(...n)
      mesh.colours.push(1, 1, 1)
      mesh.finishes.push(0.5, 0, 0, region)
      mesh.uv.push(0.5, 0.5)
    }
  }
  for (const side of SIDES) add(walls[side], side === 'lid' ? 2 : 1)
  add(walls.left, 9)
  wrap(mesh, shell)
  SIDES.forEach((side, k) => {
    for (let j = 0; j < 3; j++) {
      const i = mesh.indices[k * 3 + j]
      const place = unspot(mesh.uv[i * 2], 1 - mesh.uv[i * 2 + 1], shell)
      assert.equal(place?.side, side)
      const [x, y, z] = walls[side][j]
      const u = { left: z, right: -z, back: x, front: -x, lid: x }[side]
      near(place.u, u, 0.03)
      near(place.v, side === 'lid' ? -z : y, 0.03)
    }
  })
  // What is not paint is left alone.
  assert.deepEqual(mesh.uv.slice(30, 36), Array(6).fill(0.5))
})

test("the picture for today's server holds five sides, and old pages see one", () => {
  for (const middle of ['left', 'right']) {
    const cells = Object.entries(plan(middle))
    assert.equal(cells.length, 5)
    const overlap = (a, b) =>
      a.x < b.x + b.w - 1e-9 &&
      b.x < a.x + a.w - 1e-9 &&
      a.y < b.y + b.h - 1e-9 &&
      b.y < a.y + a.h - 1e-9
    // What the old page draws on the side of the rover.
    const panel = { x: -0.243, y: -0.1555, w: 0.486, h: 0.311 }
    cells.forEach(([side, a], i) => {
      assert.ok(Math.max(-a.x, -a.y, a.x + a.w, a.y + a.h) <= 0.82 + 1e-9, side)
      for (const [, b] of cells.slice(i + 1)) assert.ok(!overlap(a, b), side)
      assert.equal(overlap(a, panel), side === middle, side)
    })
  }
})

test('cutting out takes only what hangs together', () => {
  // A white field with a red square, and a white spot inside the square.
  const [w, h] = [20, 20]
  const picture = () => {
    const data = new Uint8ClampedArray(w * h * 4).fill(255)
    for (let y = 5; y < 15; y++)
      for (let x = 5; x < 15; x++) {
        const hole = x > 8 && x < 11 && y > 8 && y < 11
        data.set(hole ? [255, 255, 255, 255] : [220, 20, 30, 255], (y * w + x) * 4)
      }
    return { data, width: w, height: h }
  }
  const alpha = (p, x, y) => p.data[(y * w + x) * 4 + 3]
  const a = picture()
  assert.equal(clearLike(a, [[1, 1]], 0.18), 300)
  assert.equal(alpha(a, 0, 19), 0)
  assert.equal(alpha(a, 9, 9), 255) // the spot inside stays
  assert.equal(alpha(a, 7, 7), 255)
  assert.ok(alpha(a, 5, 10) < 255 && alpha(a, 5, 10) > 0) // a soft edge
  assert.deepEqual(visible(a), [5, 5, 10, 10])
  assert.equal(clearLike(a, [[1, 1]], 0.18), 0) // nothing left there
  assert.equal(clearLike(picture(), [[-4, 90]], 0.18), 0)
  const all = picture()
  clearLike(all, [[1, 1]], 1)
  assert.equal(visible(all), null)
})

test('the shop shows the side it names, however the garage left the rover', () => {
  let yaw = 2.3
  const none = () => {}
  const stage = {
    renderer: { domElement: { clientWidth: 1280, clientHeight: 720 } },
    camera: {
      up: { set: none },
      position: { set: none },
      clearViewOffset: none,
      lookAt: none,
      setViewOffset: none,
      updateProjectionMatrix: none,
      updateMatrixWorld: none,
    },
    changeYaw: by => (yaw += by),
    model: { root: { rotation: { set: none }, updateMatrixWorld: none } },
  }
  const eye = view({ T: { V3: class {} } }, stage, none, () => ({ x: 0, y: 0, w: 800, h: 600 }))
  const settle = () => {
    for (let i = 0; i < 400; i++) eye.step(1 / 60)
  }
  const off = side => Math.cos(yaw + (LOOKS[side][0] * Math.PI) / 180)
  eye.turned(yaw)
  eye.look('left')
  eye.step(-0.6) // a picture from before the page was opened
  assert.ok(Math.abs(eye.now.high) < 90)
  for (const side of ['left', 'back', 'right', 'front', 'lid']) {
    eye.look(side)
    settle()
    assert.ok(off(side) > 0.9999, side)
  }
  // The rover is built anew, and something else has turned it.
  yaw += 1
  eye.turned(yaw)
  settle()
  assert.ok(off('lid') > 0.9999)
  assert.equal(eye.step(1 / 60), false) // and then nothing is drawn for nothing
})

test('the number at the back stays clear of the turbines', () => {
  const other = { ...SIX }
  for (const shell of [SIX, other])
    for (let n = 0; n < 8; n++) {
      const plain = rearNumber({ shell }, n)
      assert.equal(plain.x, 0)
      const one = rearNumber({ shell }, n, 1)
      const half = (one.h * 1.26) / 2 // two digits
      assert.ok(one.x + half <= -70, 'beside the turbine')
      assert.ok(one.x - half >= -190, 'on the wall')
      assert.equal(rearNumber({ shell }, n, 2), null)
      // The cover of the first body has cameras where the number would stand.
      assert.equal(one.wall, shell === SIX)
      assert.ok(one.wall ? one.y + one.h / 2 < -316 : one.y - one.h / 2 > -316)
    }
})

test('the number on the side stays on the flat part', () => {
  assert.deepEqual(fitNumber(SIX, 238, 190), { x: 238, h: 190 })
  const face = { left: [-0.379, 0.379] }
  for (const [free, x, h] of [
    [[-0.2, 0.271], 238, 190],
    [[-0.15, 0.303], 226, 178],
    [[-0.036, 0.24], -52, 128],
    [[-0.036, 0.24], 268, 132],
    [[0.1, 0.2], 224, 146], // hardly any room at all
  ]) {
    const at = fitNumber({ free, face }, x, h)
    assert.ok(at.x + 0.73 * at.h <= free[1] * 1000 + 0.01, 'rear')
    assert.ok(at.x - 0.73 * at.h >= free[0] * 1000 - 0.01, 'front')
    if (free[1] - free[0] > 0.2) assert.ok(at.h >= h * 0.8 - 0.01)
  }
  // Where there is room nothing changes, and a little too much only makes it smaller.
  assert.deepEqual(fitNumber({ free: [-0.3, 0.37], face }, 200, 150), { x: 200, h: 150 })
  const some = fitNumber({ free: [-0.3, 0.3], face }, 200, 150)
  near(some.x - 0.73 * some.h, 200 - 0.73 * 150, 0.01)
})

test('a sticker link holds one small picture and nothing else', () => {
  const src = stillWebp(webp(40, 40)).src
  const text = src
    .slice(src.indexOf(',') + 1)
    .replace(/=+$/, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
  assert.equal(fromLink('https://x.test/rover/#sticker=' + text), src)
  assert.equal(fromLink('sticker=' + text), src)
  for (const bad of [
    '',
    '#sticker=',
    '#sticker=abcd',
    '#sticker=' + 'A'.repeat(7000),
    '#duel=' + text,
  ])
    assert.equal(fromLink(bad), null)
  for (const [name, d] of Object.values(SHAPES))
    assert.ok(name && /^M[-\d. MLHVCQAZ]+$/.test(d), name)
})

const site = process.env.VEYRA_SITE
const page = site && path.join(site, 'rover', 'index.html')
test(
  'every place of the paint is in the page exactly once',
  { skip: !page || !existsSync(page) },
  () => {
    const text = readFileSync(page, 'utf8')
    for (const [name, before, after] of places) {
      assert.equal(text.split(before).length - 1, 1, name)
      assert.notEqual(before, after, name)
    }
  },
)
