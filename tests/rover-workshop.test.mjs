import test from 'node:test'
import assert from 'node:assert/strict'
import { backdrop, station, workshop } from '../web/rover-pack/workshop.mjs'
import { LINES, full, plain } from '../web/rover-pack/upgrades.mjs'
import { empty } from '../web/rover-pack/shop.mjs'
import { KINDS, livery, mounts } from '../web/rover-pack/kinds.mjs'
import { VIEWS } from '../web/rover-pack/pit.mjs'
import { frameOf, silhouette } from '../web/rover-pack/bay-frame.mjs'
import { parkedCars, parkingPlaces } from '../web/rover-pack/parked.mjs'

test('each upgrade line shares its section of the garage', () => {
  for (const part of LINES) {
    const expected = part.group === 'tires' ? 'wheels' : part.group
    assert.equal(station('upgrades', part.id), expected, part.id)
  }
  for (const page of ['style', 'skins', 'paint', 'rover']) assert.equal(station(page), 'paint')
  for (const page of ['home', 'garage', 'online', 'lobby', 'race', 'driver', 'settings'])
    assert.equal(station(page, 'engine'), null)
  assert.equal(station('upgrades', 'engine'), 'engine')
  assert.equal(station('upgrades', 'tires'), 'wheels')
  assert.equal(station('repair'), 'body')
  assert.equal(backdrop('paint', true), 'assets/pit/bay-paint-tall.jpg')
  assert.equal(backdrop('wheels', false), 'assets/pit/bay-wheels-wide.jpg')
})

// Give downloads, decoding and the compositor separate clocks, as on a phone.
function shop({ touch = true, saveData = false, reduced = false } = {}) {
  const pending = new Set(),
    photos = [],
    layers = new Set(),
    animations = []
  const win = {
    navigator: { connection: { saveData } },
    performance: { now: () => 0 },
    matchMedia: () => ({ matches: false }),
    setTimeout: fn => {
      pending.add(fn)
      return fn
    },
    clearTimeout: fn => pending.delete(fn),
    Image: class {
      dataset = {}
      naturalWidth = 960
      constructor() {
        photos.push(this)
      }
      remove() {
        layers.delete(this)
      }
      removeAttribute(key) {
        delete this[key]
      }
      animate() {
        const effect = {
          finished: new Promise(resolve => {
            this.finish = resolve
          }),
          cancel: () => this.finish(),
        }
        animations.push(effect)
        return effect
      }
    },
  }
  const doc = { defaultView: win, getElementById: () => ({ append: photo => layers.add(photo) }) }
  const host = {
    ui: { ownerDocument: doc },
    settings: () => ({ reduced }),
    asset: url => '/game/' + url,
  }
  const view = workshop(host, { touch: { handheld: touch } })
  return {
    view,
    photos,
    animations,
    tick() {
      for (const fn of pending) fn()
      pending.clear()
    },
    visible: () => [...layers].map(img => img.dataset.bay),
    held: () => photos.filter(p => p.src).length,
    finish: async photo => {
      photo.finish()
      await Promise.resolve()
    },
  }
}

test('preload waits for a garage visit and never replaces the home image', async () => {
  for (const touch of [true, false]) {
    const { view, photos, tick, visible } = shop({ touch })
    view.open('home', 'home', true)
    tick()
    assert.equal(photos.length, 0)
    view.open('garage', 'garage', true)
    assert.equal(photos.length, 0)
    tick()
    assert.equal(photos.length, touch ? 1 : 2)
    assert.equal(photos[0].fetchPriority, 'low')
    assert.ok(photos.every(p => p.src.endsWith('-tall.jpg')))
    await photos[0].onload()
    assert.deepEqual(visible(), [])
    view.open('upgrades', 'turbine', true)
    assert.deepEqual(visible(), ['turbo'])
    assert.equal(photos[0].fetchPriority, 'high')
    view.open('home', 'home', true)
    assert.deepEqual(visible(), [])
    assert.ok(photos.every(p => !p.src))
  }
})

test('late decodes, rotation and a portrait cannot overwrite the selected room photo', async () => {
  const { view, photos, visible, tick } = shop({ saveData: true, reduced: true })
  view.open('garage', 'garage', false)
  tick()
  assert.equal(photos.length, 0)
  view.open('upgrades', 'gears', false)
  let resolve
  photos[0].decode = () => new Promise(done => (resolve = done))
  const late = photos[0].onload()
  assert.deepEqual(visible(), [])
  view.focus('tires')
  await photos[1].onload()
  assert.deepEqual(visible(), ['wheels'])
  resolve()
  await late
  assert.deepEqual(visible(), ['wheels'])
  assert.equal(view.rotate(true), true)
  assert.ok(photos[2].src.endsWith('wheels-tall.jpg'))
  assert.deepEqual(visible(), ['wheels'])
  await photos[2].onload()
  assert.equal(photos[1].src, undefined)
  view.open('lobby', undefined, true)
  assert.equal(view.rotate(false), false)
  view.focus('engine')
  assert.equal(photos.length, 3)
  assert.deepEqual(visible(), [])
})

test('rapidly choosing the previous upgrade reverses the live animation, then frees layers', async () => {
  const { view, photos, animations, visible, finish, held } = shop()
  view.open('upgrades', 'turbine', false)
  await photos[0].onload()
  await finish(photos[0])
  view.focus('engine')
  await photos[1].onload()
  assert.deepEqual(visible(), ['turbo', 'engine'])
  view.focus('turbo')
  assert.ok(animations[1].playbackRate < 0)
  await finish(photos[1])
  assert.deepEqual(visible(), ['turbo'])
  view.focus('body')
  await photos[2].onload()
  view.focus('tires')
  await photos[3].onload()
  assert.equal(visible().length, 2)
  await finish(photos[2])
  assert.deepEqual(visible(), ['body', 'wheels'])
  await finish(photos[3])
  assert.deepEqual(visible(), ['wheels'])
  assert.equal(held(), 2)
  view.open('home', 'home', false)
  assert.equal(held(), 0)
})

test('a broken picture falls back to the base, a later visit retries without motion', async () => {
  const { view, photos, animations, visible } = shop({ reduced: true })
  view.open('paint', undefined, true)
  await photos[0].onload()
  view.open('upgrades', 'engine', true)
  photos[1].onerror()
  assert.deepEqual(visible(), [])
  view.focus('engine')
  await photos[2].onload()
  assert.deepEqual(visible(), ['engine'])
  assert.equal(animations.length, 0)
})

test('parking prioritises the owner’s other builds, including copies of one chassis', () => {
  const fleet = {}
  const own = (id, details = {}) => {
    const kind = id.split('-')[0]
    fleet[id] = { ...empty(), kind, skin: livery(kind), ...details }
  }
  own('courier', { used: 1001 })
  own('goose', { gift: true })
  own('rookie')
  own('barrow', { art: 'bubbles' })
  own('courier-2', { used: 1000 })
  own('pip', { used: 950 })
  const garage = {
    first: true,
    current: 'courier',
    of: id => fleet[id],
    list: Object.entries(fleet).map(([id, r]) => ({ id, kind: r.kind })),
  }
  assert.deepEqual(parkedCars(garage, 3), [])
  garage.first = false
  const ids = n => parkedCars(garage, n).map(r => r.id)
  assert.deepEqual(ids(3), ['courier-2', 'pip', 'barrow'])
  assert.deepEqual(ids(5).slice(-2), ['rookie', 'goose'])
  garage.current = 'courier-2'
  assert.deepEqual(ids(1), ['courier'])
  assert.deepEqual(ids(0), [])
})

test('the row stays within the picture and off the workshop and storefront', () => {
  for (const [w, h] of [
    [320, 568],
    [390, 844],
    [568, 320],
    [844, 390],
    [820, 1180],
    [700, 700],
    [1024, 768],
    [1440, 850],
    [1920, 720],
  ]) {
    const tall = w / h < 0.91
    for (const page of ['garage', 'home']) {
      const spaces = parkingPlaces(page, w, h, tall)
      assert.ok(spaces.length > 0 && spaces.length <= 3)
      for (const { x, base, height } of spaces) {
        assert.ok(x - height / 2 >= 0 && x + height / 2 <= w)
        assert.ok(base - height > 0 && base < h)
      }
      for (const other of [
        'rover',
        'welcome',
        'style',
        'name',
        'upgrades',
        'online',
        'lobby',
        'race',
      ])
        assert.deepEqual(parkingPlaces(other, w, h, tall), [])
    }
  }
})

test('the inspection lens fits all nine chassis, including lifted builds and the longest pennant', () => {
  const spaces = [
    {
      w: 320,
      h: 568,
      left: 6,
      right: 314,
      top: 64,
      bottom: 227,
      banner: { right: 193, bottom: 106 },
    },
    {
      w: 568,
      h: 320,
      left: 160,
      right: 334,
      top: 8,
      bottom: 260,
      banner: { right: 252, bottom: 102 },
    },
    {
      w: 1440,
      h: 830,
      left: 330,
      right: 960,
      top: 30,
      bottom: 671,
      banner: { right: 520, bottom: 140 },
    },
  ]
  const geometry = {
    boundingBox: { min: { x: -0.46, y: 0, z: -0.006 }, max: { x: 0.006, y: 0.191, z: 0.006 } },
  }
  const root = { userData: { flag: { choice: { shape: 'streamer' }, head: { geometry } } } }
  for (const { id: kind } of KINDS)
    for (const build of [plain(), full('road', 'v8')]) {
      const m = mounts({ kind, build })
      const kit = { at: () => m, build, parts: [], root }
      for (const [name, pose] of Object.entries(VIEWS)) {
        if (name === 'rover') continue
        const { body, flag } = silhouette(kit, pose, pose.see)
        const focus = name === 'flag'
        for (const s of spaces) {
          const { x, y, lens } = frameOf({ body, flag }, s, focus)
          const k = s.h / (2 * Math.tan((lens * Math.PI) / 360))
          for (const box of focus ? [flag] : [body, flag]) {
            const left = x * s.w + box.left * k,
              right = x * s.w + box.right * k
            const top = y * s.h + box.top * k,
              bottom = y * s.h + box.bottom * k
            const label = [kind, name, s.w].join('/')
            assert.ok(left >= s.left - 0.01 && right <= s.right + 0.01, label + ' horizontal')
            assert.ok(top >= s.top - 0.01 && bottom <= s.bottom + 0.01, label + ' vertical')
            assert.ok(
              left >= s.banner.right - 0.01 || top >= s.banner.bottom - 0.01,
              label + ' heading',
            )
          }
        }
      }
    }
})
