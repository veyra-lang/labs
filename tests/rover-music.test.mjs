// The music of Rover Rally: notes, form, sounds and how the band follows a race. No browser.
import assert from 'node:assert/strict'
import test from 'node:test'
import { band, needs } from '../web/rover-pack/music/band.mjs'
import { conductor } from '../web/rover-pack/music/conductor.mjs'
import { live } from '../web/rover-pack/music/live.mjs'
import { workshop } from '../web/rover-pack/music/workshop.mjs'
import { mood, verdict } from '../web/rover-pack/music/mood.mjs'
import { chord, grip, line, section } from '../web/rover-pack/music/score.mjs'
import { SONGS } from '../web/rover-pack/music/songs/index.mjs'
import { studio } from '../web/rover-pack/music/studio.mjs'
import { TestContext, fft } from './rover-music-context.mjs'

const RATE = 48000
const songs = Object.values(SONGS)

test('a line of text becomes notes, and a bar that does not add up is refused', () => {
  const notes = line('g4:2 >a4+c5 _ | ~b4:3 -', 2)
  assert.deepEqual(
    notes.map(n => [n.at, n.len, n.m]),
    [
      [0, 1, 67],
      [1, 0.5, 69],
      [1, 0.5, 72],
      [2, 2, 71],
    ],
  )
  assert.equal(notes[3].sway, 1)
  assert.throws(() => line('g4:2 a4', 2), /Bar 1/)
  assert.throws(() => line('h4:4', 2), /Cannot read/)
})

test('the hand moves to the nearest grip', () => {
  const g = grip(chord('G'), { low: 55, high: 72 })
  const c = grip(chord('C'), { low: 55, high: 72 }, g)
  const move = g.reduce((s, n, i) => s + Math.abs(n - c[i]), 0)
  assert.ok(move <= 5, `${g} -> ${c}`)
})

for (const song of songs) {
  test(`${song.name}: every section can be read, and long notes rest on their chords`, () => {
    let bad = 0
    let all = 0
    for (const [name, s] of Object.entries(song.sections)) {
      const versions = Math.max(
        1,
        ...Object.values(s.parts).map(p => (Array.isArray(p) ? p.length : 1)),
      )
      for (let turn = 0; turn < versions; turn++) {
        const { bars, chords } = section(song, name, turn)
        assert.ok(bars.length > 0)
        const length = chords.at(-1).at + chords.at(-1).len
        bars.forEach((bar, b) => {
          for (const n of bar) {
            assert.ok(song.players[n.who], `${name}: nobody plays ${n.who}`)
            if (n.drum || song.players[n.who].drum || n.len < 0.99) continue
            const at = (b * song.beats + n.at) % length
            const c = chords.findLast(x => x.at <= at + 1e-6)
            const above = (((Math.round(n.m) - c.root) % 12) + 12) % 12
            all++
            const own = c.tones.includes((c.root + above) % 12) || (c.root + above) % 12 === c.bass
            // The fifth, a ninth, a sixth, or an eleventh over a minor chord may rest too.
            // A bare fifth leaves the third to the tune.
            const free = c.tones.length === 2 ? [2, 3, 4, 5, 7, 9] : [2, 5, 7, 9]
            if (!own && !free.includes(above)) bad++
          }
        })
      }
    }
    assert.ok(bad / all < 0.03, `${bad} of ${all} long notes stand beside their chord`)
  })

  test(`${song.name}: three minutes without a passage of eight bars that returns note for note`, () => {
    const c = conductor(song, { seed: 3 })
    c.cut('road')
    const bars = []
    let seconds = 0
    while (seconds < 180) {
      const b = c.next()
      bars.push(
        b.notes
          .map(n => `${n.who}${Math.round(n.at * 8)},${n.m ?? ''}`)
          .sort()
          .join(' '),
      )
      seconds += (b.beats * 60) / (song.bpm * b.pace)
    }
    let longest = 0
    for (let lag = 1; lag < bars.length; lag++) {
      let run = 0
      for (let i = 0; i + lag < bars.length; i++) {
        run = bars[i] === bars[i + lag] ? run + 1 : 0
        longest = Math.max(longest, run)
      }
    }
    assert.ok(longest < 8, `${longest} bars return`)
  })

  test(`${song.name}: the last lap rises, and the three ends differ`, () => {
    const c = conductor(song, { seed: 1 })
    c.cut('road')
    c.next()
    c.ask('last')
    const next = [c.next(), c.next()]
    assert.equal(next[1].mode, 'last')
    assert.equal(next[1].up, song.lift)
    const ends = ['win', 'podium', 'lost'].map(end => {
      const e = conductor(song, { seed: 1 })
      e.cut(end)
      const bars = []
      for (let b = e.next(); b; b = e.next()) bars.push(b.notes.map(n => n.who + n.m).join(' '))
      assert.ok(bars.length >= 2 && bars.length < 12)
      return bars.join('|')
    })
    assert.equal(new Set(ends).size, 3)
  })
}

test('strings are in tune within four cents', () => {
  const s = studio(RATE)
  for (const [voice, m] of [
    ['twang', 45],
    ['twang', 69],
    ['upright', 31],
    ['pick', 40],
    ['chop', 62],
    ['banjo', 62],
    ['mandolin', 69],
    ['folk', 57],
    ['saz', 62],
    ['balalaika', 66],
  ]) {
    const x = s.make({ voice, m, seconds: 1.4 })
    const f = 440 * 2 ** ((m - 69) / 12)
    // The phase of the tone against a perfect one, 0.4 seconds apart.
    const phase = from => {
      let re = 0
      let im = 0
      const n = Math.round(RATE * 0.12)
      for (let i = 0; i < n; i++) {
        const w = (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n)) * (x[from + i] ?? 0)
        const a = (2 * Math.PI * f * (from + i)) / RATE
        re += w * Math.cos(a)
        im -= w * Math.sin(a)
      }
      return Math.atan2(im, re)
    }
    const hop = Math.round(RATE * 0.05)
    let turn = 0
    for (let k = 0; k < 6; k++) {
      const d = phase(4800 + (k + 1) * hop) - phase(4800 + k * hop)
      turn += d - 2 * Math.PI * Math.round(d / (2 * Math.PI))
    }
    const off = 1200 * Math.log2(1 + turn / (2 * Math.PI * f * 0.3))
    assert.ok(Math.abs(off) < 4, `${voice} ${m}: ${off.toFixed(1)} cents`)
  }
})

const race = (car, more = {}) => ({
  me: 0,
  laps: 2,
  players: [{}, {}],
  track: { length: 100, step: 0.2, nodes: Array.from({ length: 500 }, () => ({ width: 2 })) },
  race: {
    cars: [{ speed: 8, s: 10, d: 0, progress: 10, bump: 0, grounded: 6, ...car }, { progress: 60 }],
  },
  ...more,
})

test('the mood of a race', () => {
  const m = mood()
  let t = 0
  const read = (r, seconds = 0.05) => {
    let s
    for (const end = t + seconds; t < end;) s = m.read(r, (t += 0.05))
    return s
  }
  assert.equal(read(race({ speed: 1 })).heat, 0)
  assert.equal(read(race({ speed: 8 })).heat, 2)
  const close = race({ speed: 8 })
  close.race.cars[1].progress = 14
  assert.equal(read(close).heat, 3)
  assert.equal(read(race({ speed: 8 })).heat, 3, 'a fight does not end at once')
  assert.equal(read(race({ speed: 8 }), 4).heat, 2)
  assert.equal(read(race({ grounded: 0 })).air, false)
  assert.equal(read(race({ grounded: 0 }), 0.3).air, true)
  assert.equal(read(race({})).air, false)
  assert.equal(read(race({ bump: 0.9 })).lost, true)
  assert.equal(read(race({ bump: 0.9 }), 3).lost, false)
  assert.equal(read(race({ progress: 120, bump: 0.9 })).last, true)
  assert.equal(read(race({ progress: 200, bump: 0.9, finished: 40, place: 1 })).done, 'win')
})
test('the end that a result deserves', () => {
  const six = Array.from({ length: 6 }, () => ({}))
  assert.equal(verdict(race({ finished: 40, place: 2 }, { players: six })), 'podium')
  assert.equal(verdict(race({ finished: 40, place: 5 }, { players: six })), 'lost')
  assert.equal(verdict(race({ finished: 40, place: 2 })), 'lost')
  assert.equal(verdict(race({ finished: 40 }, { players: [{}], chase: { time: 41 } })), 'win')
  assert.equal(verdict(race({ finished: 42 }, { players: [{}], chase: { time: 41 } })), 'podium')
})

/** Plays a race on a context whose time the test moves. Returns every stroke with its time. */
async function perform(song, script, { seconds, step = () => 0.05 }) {
  const context = new TestContext(1)
  const sounds = needs(song).map(n => ({ ...n, data: new Float32Array(480).fill(0.1) }))
  sounds.rate = RATE
  const strokes = []
  const make = context.createBufferSource.bind(context)
  context.createBufferSource = () => {
    const source = make()
    const start = source.start.bind(source)
    source.start = t => {
      start(t)
      if (t !== undefined) strokes.push({ at: t, asked: context.currentTime, source })
    }
    return source
  }
  const stage = live(context, context.destination, async () => ({ song, sounds, room: null }))
  stage.volume(1)
  const seen = []
  for (let t = 0; t < seconds; t += step(t)) {
    context.currentTime = t
    stage.tick({ song: song.id, ...script(t) }, t)
    await null
    await null
    if (stage.act) seen.push({ t, ...stage.act })
  }
  // A stroke that was taken back before it sounded does not count.
  return { seen, strokes: strokes.filter(s => s.source.until > s.at) }
}

for (const song of songs)
  test(`${song.name}: the first bar starts on the green light, the last tune on a beat`, async () => {
    const green = 9.37
    const line = 31.13
    let bars = []
    const { seen, strokes } = await perform(
      song,
      t => ({
        scene: t < 2 ? 'menu' : 'race',
        countdown: green - t,
        running: t > green,
        heat: 2,
        last: t > 22,
        done: t > line ? 'win' : null,
      }),
      // The page stalls for a third of a second now and then.
      { seconds: 36, step: t => (Math.round(t * 20) % 47 === 0 ? 0.33 : 0.04) },
    )
    bars = seen.filter(s => s.bar).map(s => s.bar)
    const first = bars.find(b => b.mode === 'road')
    assert.ok(Math.abs(first.at - green) < 0.002, `road at ${first.at}`)
    const beat = first.beat
    // Something loud stands on the light itself, within the looseness of hands.
    assert.ok(strokes.some(s => Math.abs(s.at - green) < 0.025))
    const last = bars.find(b => b.mode === 'last')
    const off = (last.at - green) / beat
    assert.ok(Math.abs(off - Math.round(off)) < 0.01, 'the last lap enters on a beat')
    // An even bar, and what was already promised to the clock.
    assert.ok(last.at - 22 < beat * song.beats * 2 + 1, `${last.at - 22} s after the line`)
    const end = bars.find(b => b.mode === 'win')
    assert.ok(
      end.at >= line && end.at - line < beat + 0.4,
      `the end comes ${end.at - line} s after the line`,
    )
    const lastBars = bars.filter(b => b.mode === 'last')
    const from = lastBars.at(-1)
    const place = (end.at - from.at) / from.beat
    assert.ok(Math.abs(place - Math.round(place)) < 0.02, 'and on a beat')
    // Nothing is asked for too late, even when the page stalls.
    const late = strokes.filter(s => s.at < s.asked + 0.0005).length
    assert.ok(late / strokes.length < 0.02, `${late} of ${strokes.length} strokes came late`)
  })

test('silence costs nothing: switched off, the band does not load and does not play', async () => {
  let asked = 0
  const context = new TestContext(1)
  const stage = live(context, context.destination, async () => {
    asked++
    return new Promise(() => {})
  })
  for (let t = 0; t < 3; t += 0.05) {
    context.currentTime = t
    stage.tick({ song: 'quay', scene: 'off' }, t)
  }
  assert.equal(asked, 0)
})

for (const rate of [48000, 44100])
  test(`the band sounds at ${rate} Hz, and no value on the way is broken`, () => {
    const song = songs[0]
    const s = studio(RATE)
    const sounds = needs(song)
      .filter(n => ['bass', 'kick', 'chop'].includes(n.who))
      .map(n => ({ ...n, data: s.make(n) }))
    sounds.rate = RATE
    const context = new TestContext(5, rate)
    const b = band(context, context.destination, song, sounds, s.room(song.room))
    const c = conductor(song, { seed: 1 })
    c.cut('road')
    for (const bar of [c.next(), c.next()])
      for (const n of bar.notes) b.play(n, 0.2 + (bar.bar * 4 + n.at) * 0.43, n.len * 0.43)
    const [left, right] = context.render()
    const top = left.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
    assert.ok(left.every(Number.isFinite) && right.every(Number.isFinite))
    assert.ok(top > 0.1 && top < 1.2, `peak ${top}`)
    // Bass where the bass belongs: the strongest tone lies under 250 Hz.
    const re = Float64Array.from(left.subarray(9600, 9600 + 65536))
    const im = new Float64Array(65536)
    fft(re, im)
    let best = 0
    for (let k = 1; k < 32768; k++)
      if (Math.hypot(re[k], im[k]) > Math.hypot(re[best], im[best])) best = k
    assert.ok((best * rate) / 65536 < 250)
  })

for (const song of Object.values(SONGS))
  test(`${song.name}: the first sounds are enough for the menu`, () => {
    const list = needs(song)
    const stages = list.map(n => n.stage)
    assert.deepEqual(
      stages,
      stages.toSorted((a, b) => a - b),
    )
    const first = list.filter(n => n.stage === 0)
    assert.ok(first.length < list.length * 0.52, `${first.length} of ${list.length}`)
    for (const name of new Set(song.forms.calm))
      for (let turn = 0; turn < 3; turn++)
        for (const n of section(song, name, turn).bars.flat()) {
          const p = song.players[n.who]
          const own = first.filter(x => x.who === n.who)
          assert.ok(own.length || p.voice === 'whistle' || p.voice === 'clarinet', n.who)
          if (!p.drum && own.length)
            assert.ok(Math.min(...own.map(x => Math.abs(x.m - n.m))) <= 2.3, `${n.who} ${n.m}`)
        }
  })

const tiny = (id, high) => ({
  ...SONGS.quay,
  id,
  room: { kind: 'wood', seconds: 0.1, size: 1, bright: 4000 },
  players: { rim: { voice: 'rim', drum: 1, gain: 0 }, kick: { voice: 'kick', drum: 1, gain: 0 } },
  drums: { a: { rim: '8...' }, b: { kick: '8...' } },
  sections: {
    calm: { chords: 'C', parts: { drums: 'a' } },
    road: { chords: 'C', parts: { drums: high ? 'b' : 'a' } },
  },
  forms: Object.fromEntries(
    ['calm', 'grid', 'road', 'last', 'win', 'podium', 'lost'].map(f => [
      f,
      [f === 'calm' ? 'calm' : 'road'],
    ]),
  ),
})
test('the studio retains its script through the first worker result and releases it once on failure', async t => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'Worker')
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'Worker', descriptor)
    else delete globalThis.Worker
  })
  const retired = []
  let mode = 'ready',
    worker
  t.mock.method(URL, 'createObjectURL', () => 'blob:' + mode)
  t.mock.method(URL, 'revokeObjectURL', url => retired.push(url))
  globalThis.Worker = class {
    constructor(url) {
      assert.equal(url, 'blob:' + mode)
      if (mode === 'constructor') throw Error('Blocked')
      worker = this
    }
    postMessage(job) {
      if (mode === 'post') throw Error('Cannot send')
      this.sent = job
    }
    respond() {
      const { id, list, room } = this.sent
      this.onmessage({
        data: { id, sounds: list.map(() => new Float32Array(1)), echo: room ? [] : null },
      })
    }
    terminate() {
      this.closed = true
    }
  }
  const set = { one: tiny('one', false), two: tiny('two', false) }
  const shop = workshop(set)
  const one = shop.load('one')
  assert.deepEqual(retired, [])
  worker.respond()
  await one
  assert.deepEqual(retired, ['blob:ready'])
  const two = shop.load('two')
  worker.respond()
  await two
  assert.deepEqual(retired, ['blob:ready'])
  for (mode of ['constructor', 'post', 'network']) {
    const failed = workshop(set)
    const loaded = failed.load('one')
    if (mode === 'network') worker.onerror()
    assert.ok((await loaded).sounds.length)
    if (mode !== 'constructor') assert.equal(worker.closed, true)
  }
  assert.deepEqual(retired, ['blob:ready', 'blob:constructor', 'blob:post', 'blob:network'])
})

test('the studio: the quiet version first, then the rest, and the newest song before the old one', async () => {
  // Without a worker the page makes the sounds itself.
  const shop = workshop({ one: tiny('one', true), two: tiny('two', true) })
  shop.prepare('one')
  const one = await shop.load('one')
  assert.ok(one.sounds.length && one.sounds.every(s => s.who === 'rim' && s.data.length))
  assert.equal(one.room.length, 2)
  const more = []
  one.more(list => more.push(...list))
  const two = await shop.load('two')
  assert.equal(two.song.id, 'two')
  while (one.sounds.length < needs(tiny('one', true)).length)
    await new Promise(r => setTimeout(r, 5))
  assert.ok(more.some(s => s.who === 'kick'))
})

test('another island: the old song plays in the menu until the new one is ready, never in a race', async () => {
  const context = new TestContext(1)
  const doors = {}
  const load = name =>
    new Promise(open => {
      doors[name] = () => {
        const song = SONGS[name]
        const sounds = needs(song).map(n => ({ ...n, data: new Float32Array(480).fill(0.1) }))
        sounds.rate = RATE
        open({ song, sounds, room: null })
      }
    })
  const stage = live(context, context.destination, load)
  stage.volume(1)
  const until = async (end, state) => {
    for (; context.currentTime < end; context.currentTime += 0.05) {
      stage.tick(state, context.currentTime)
      await null
      await null
    }
  }
  await until(1, { song: 'quay', scene: 'menu' })
  assert.equal(stage.act, null)
  doors.quay()
  await until(3, { song: 'quay', scene: 'menu' })
  assert.equal(stage.act.song, 'quay')
  await until(6, { song: 'blue', scene: 'menu' })
  assert.equal(stage.act.song, 'quay')
  assert.ok(stage.act.bar.at > 3, 'it goes on')
  doors.blue()
  await until(8, { song: 'blue', scene: 'menu' })
  assert.equal(stage.act.song, 'blue')
  // A race on a third island, whose song is late.
  await until(12, { song: 'ember', scene: 'race', countdown: 5 })
  assert.equal(stage.act.scene, 'wait')
  assert.equal(stage.act.busy, 0)
  doors.ember()
  await until(13, { song: 'ember', scene: 'race', countdown: 3 })
  assert.equal(stage.act.song, 'ember')
  assert.equal(stage.act.scene, 'grid')
  stage.stop()
})

test('a small device hears the same band with a cheaper echo', () => {
  const song = SONGS.sandbar
  const s = studio(RATE)
  const sounds = needs(song)
    .filter(n => n.who === 'twang' && n.stage < 3)
    .map(n => ({ ...n, data: s.make(n) }))
  sounds.rate = RATE
  const room = s.room(song.room)
  const [full, light] = [false, true].map(light => {
    const context = new TestContext(4)
    const b = band(context, context.destination, song, sounds, room, light)
    const c = conductor(song, { seed: 1 })
    c.cut('road')
    for (const bar of [c.next(), c.next()])
      for (const n of bar.notes) b.play(n, 0.2 + (bar.bar * 4 + n.at) * 0.36, n.len * 0.36)
    return context.render().map(x => Math.sqrt(x.reduce((n, v) => n + v * v, 0) / x.length))
  })
  for (const k of [0, 1]) {
    const db = 20 * Math.log10(light[k] / full[k])
    assert.ok(Math.abs(db) < 1.2, `side ${k}: ${db} dB`)
  }
})
