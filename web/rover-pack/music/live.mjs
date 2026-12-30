// The band on the stage of the game. A timer calls `tick`; each call puts the notes of the next
// moment into the queue of the audio thread and turns the race into music on the beat.
import { band } from './band.mjs'
import { conductor } from './conductor.mjs'

// How loud each part plays: calm drive, drive, fast, fight.
const HEAT = {
  beat: [0.75, 0.92, 1, 1.1],
  bass: [0.95, 1, 1, 1.05],
  comp: [0.7, 0.9, 1, 1],
  top: [0, 0.75, 1, 1.1],
  spark: [0, 0, 0.55, 1],
  lead: [0.95, 1, 1, 1],
}
const PARTS = Object.keys(HEAT)
const OPEN = 17000

/**
 * load(name) promises { song, sounds, room, more }: enough for the menu. What is missing comes
 * later: more(fn) calls fn with every new list of sounds and returns a function that ends it.
 */
export function live(context, destination, load, light = false) {
  const level = context.createGain()
  level.gain.value = 0
  level.connect(destination)
  const dip = context.createGain()
  dip.connect(level)
  let act = null // the band that plays
  let coming = null // the song that is being made
  let look = 0.4
  let wall = null
  let gap = 0
  let volume = 0

  function begin({ song, sounds, room, more }, late) {
    const c = conductor(song, { seed: 1 + Math.floor(Math.random() * 1e6) })
    act = {
      song,
      band: band(context, dip, song, sounds, room, light),
      conductor: c,
      scene: null,
      next: 0, // when the next bar begins
      bar: null, // when the last one began, and its beat
      beat: 60 / song.bpm,
      wait: [],
      go: null, // the green light, on the clock of the sound
      step: 0, // beats to the green light
      heat: -1,
      air: null,
      lost: false,
      dead: false,
      last: false,
      silent: 0,
      first: late,
    }
    const own = act.band
    act.leave = more?.(list => own.add(list))
  }
  /** This band leaves on its beat. */
  function drop() {
    if (!act) return false
    act.leave?.()
    act.band.stop(0.5)
    act = null
    return true
  }

  /** The first half beat after `t`. */
  const edge = (t, part = 2) => {
    if (!act.bar) return t
    const size = act.bar.beat / part
    return act.bar.at + Math.ceil((t - act.bar.at) / size - 1e-6) * size
  }
  function parts(at, slow = 0.02, only) {
    const h = Math.max(0, act.heat)
    for (const p of only ?? PARTS) act.band.part(p, HEAT[p][h], at, slow)
  }
  function clear(at) {
    act.wait = []
    act.band.hush(at, 0.3)
  }

  function enter(scene) {
    const t = context.currentTime
    const old = act.scene
    act.scene = scene
    if (scene === 'menu') {
      // The end of a race may ring out; everything else fades on the beat.
      if (
        act.conductor.mode === 'win' ||
        act.conductor.mode === 'podium' ||
        act.conductor.mode === 'lost'
      )
        return
      const at = old ? edge(t + 0.03) : t
      clear(at)
      act.conductor.cut('calm')
      act.heat = 2
      parts(at + 0.4, 0.05)
      act.band.fog(OPEN, at, 0.1)
      act.next = at + (old ? 0.9 : act.first)
      act.dead = false
    } else if (scene === 'wait') {
      // The page is about to be busy with a circuit: ring out now, not break off later.
      clear(edge(t + 0.03))
      act.band.hush(edge(t + 0.03), 1.2)
      act.bar = null
    } else if (scene === 'grid') {
      clear(t + 0.03)
      act.heat = 1
      parts(t + 0.05, 0.02)
      act.band.fog(OPEN, t, 0.05)
      act.go = null
      act.last = act.lost = act.dead = false
      act.air = null
      act.bar = null
      act.over = null
    } else if (scene === 'race' && act.conductor.mode !== 'road') {
      // Joined in the middle: a race that already runs.
      clear(t + 0.03)
      act.conductor.cut('road')
      act.next = t + 0.15
      act.dead = false
      act.over = null
    }
  }

  /** Beats that lead to the green light, counted from it, so that the first bar starts on it. */
  function grid(t, state) {
    const go = t + state.countdown
    const size = act.beat
    if (act.go === null || Math.abs(go - act.go) > 0.25) {
      if (act.go !== null) act.band.hush(t + 0.02, 0.15)
      act.step = Math.max(-act.conductor.lead * act.song.beats, Math.ceil((t + 0.05 - go) / size))
      act.ticks = Math.floor(state.countdown)
    }
    act.go = go
    while (act.step < 0 && go + act.step * size < t + look) {
      const beats = act.song.beats
      const bar = Math.floor(act.step / beats)
      const inside = act.step - bar * beats
      if (inside === 0 || !act.page) act.page = act.conductor.before(bar)
      const at = go + act.step * size
      act.bar = { at, beat: size }
      for (const n of act.page?.notes ?? [])
        if (n.at >= inside - 0.02 && n.at < inside + 0.98)
          act.band.play(n, at + (n.at - inside) * size + (n.late ?? 0) / 1000, n.len * size)
      act.step++
    }
    // Step aside for the three beeps and the green light.
    while (act.ticks >= 0 && go - act.ticks < t + look) {
      if (go - act.ticks > t - 0.05 && act.ticks <= 3)
        duck(act.ticks ? 0.5 : 0.7, 0.16, go - act.ticks)
      act.ticks--
    }
    if (act.step >= 0 && go < t + look) {
      act.page = null
      act.conductor.cut('road')
      act.next = go
      act.scene = 'race'
    }
  }

  /** Bars, one after the other, and the notes of the next moment. */
  function run(t) {
    while (!act.dead && act.next < t + look) {
      const b = act.conductor.next()
      if (!b) {
        act.dead = true
        act.silent = act.next
        break
      }
      const quick = b.mode === 'last' ? (act.song.rush ?? 1.03) : 1
      const beat = 60 / (act.song.bpm * b.pace * quick)
      for (const n of b.notes)
        act.wait.push({ n, at: act.next + n.at * beat + (n.late ?? 0) / 1000, len: n.len * beat })
      act.bar = { at: act.next, beat, name: b.name, mode: b.mode, up: b.up }
      act.next += b.beats * beat
    }
    act.wait.sort((a, b) => a.at - b.at)
    let k = 0
    for (; k < act.wait.length && act.wait[k].at < t + look; k++) {
      const { n, at, len } = act.wait[k]
      // The page was away for longer than the queue lasts: skip, never play a heap at once.
      if (at > t - 0.02) act.band.play(n, at, len)
    }
    act.wait.splice(0, k)
  }

  /** The state of the race becomes music, always on an edge of the beat. */
  function react(t, s) {
    const soon = edge(t + 0.03)
    if (s.done) {
      if (act.over) return
      act.over = s.done
      // The tune of the end starts on the next beat. What rings may ring a little.
      const at = edge(t + 0.03, 1)
      clear(at)
      act.conductor.cut(s.done)
      act.heat = 3
      parts(at - 0.02, 0.01)
      act.band.fog(OPEN, at - 0.03, 0.05)
      act.next = at
      act.air = null
      act.lost = false
      return
    }
    if (s.last && !act.last) {
      act.last = true
      act.conductor.ask('last')
    }
    // In the air the band holds its breath. Only the tune goes on.
    if (s.air && act.air === null) {
      act.air = soon
      for (const p of PARTS) if (p !== 'lead') act.band.part(p, 0, soon, 0.018)
    } else if (!s.air && act.air !== null) {
      const long = t - act.air
      act.air = null
      parts(soon - 0.004, 0.003)
      if (long > 0.3 && !s.lost)
        for (const who of act.song.land ?? [])
          act.band.play({ who, v: Math.min(1, 0.7 + long * 0.3) }, soon, 1)
    }
    if (s.lost !== act.lost && act.air === null) {
      act.lost = s.lost
      if (s.lost) {
        act.band.fog(620, soon, 0.05)
        act.band.part('beat', 0.4, soon, 0.03)
        for (const p of ['top', 'spark']) act.band.part(p, 0, soon, 0.03)
      } else {
        const at = edge(t + 0.03, 1)
        act.band.fog(OPEN, at, 0.35)
        parts(at, 0.05)
      }
    }
    const heat = act.conductor.mode === 'last' ? Math.max(2, s.heat) : s.heat
    if (heat !== act.heat) {
      act.heat = heat
      if (!act.lost && act.air === null) parts(edge(t + 0.03, 1), 0.04)
    }
  }

  function duck(to, seconds, at = context.currentTime) {
    dip.gain.cancelScheduledValues(at)
    dip.gain.setTargetAtTime(to, at, 0.012)
    dip.gain.setTargetAtTime(1, at + seconds, 0.11)
  }

  return {
    /**
     * state: { song, scene: 'menu' | 'race' | 'pause' | 'off', countdown, heat, air, lost, last, done }
     * clock: seconds of the page, to see how long it was busy.
     */
    tick(state, clock = context.currentTime) {
      if (context.state !== 'running') return
      const t = context.currentTime
      if (wall !== null) gap = Math.max(gap * 0.985, clock - wall)
      wall = clock
      look = Math.min(2.5, Math.max(state.scene === 'menu' ? 0.7 : 0.32, gap * 1.6 + 0.12))
      const off = state.scene === 'off'
      const other = act && state.song !== act.song.id
      if (!other && coming && act) coming = null
      if ((other || !act) && !off && coming !== state.song) {
        coming = state.song
        load(state.song).then(
          got => {
            if (coming !== got.song.id) return
            coming = null
            // Another island: the old band plays until the new one is ready.
            begin(got, drop() ? 0.7 : 0.1)
          },
          () => {},
        )
      }
      if (!act) return
      if (other && !off && state.scene !== 'menu') {
        // Never the song of one island on the road of another.
        if (act.scene !== 'wait') enter('wait')
        act.band.sweep()
        return
      }
      if (off !== !!act.off) {
        act.off = off
        if (off) {
          act.band.hush(t, 0.2)
          act.wait = []
        } else act.next = Math.max(act.next, t + 0.12)
      }
      if (off) return
      const paused = state.scene === 'pause'
      if (paused !== !!act.paused) {
        act.paused = paused
        const at = edge(t + 0.03)
        act.band.fog(paused ? 480 : OPEN, at, 0.08)
        dip.gain.cancelScheduledValues(at)
        dip.gain.setTargetAtTime(paused ? 0.45 : 1, at, 0.08)
        if (paused) for (const p of ['beat', 'top', 'spark']) act.band.part(p, 0, at, 0.05)
        else parts(at, 0.03)
      }
      if (!paused) {
        const scene =
          state.scene === 'race' && state.countdown > 0 && !state.running ? 'grid' : state.scene
        // The first bar is already on its way while the last tenths of the countdown run.
        const ready = act.scene === 'race' && act.conductor.mode === 'road' && state.countdown < 1.5
        if (scene !== act.scene && !(scene === 'grid' && ready)) enter(scene)
        if (act.scene === 'grid') grid(t, state)
        else if (act.scene === 'race' && state.countdown <= 0) react(t, state)
      }
      if (act.scene === 'menu' || act.scene === 'race') {
        // A page that slept comes back in time, not in a hurry.
        while (!act.dead && act.next < t - 0.05 && act.bar) act.next += act.bar.beat
        run(t)
      }
      // After the end a pause, then the quiet version of the same tune.
      if (act.dead && t > act.silent + 2.2 && state.scene === 'menu') {
        act.conductor.cut('calm')
        act.dead = false
        act.next = t + 0.1
        act.heat = 2
        parts(t, 0.02)
      }
      act.band.sweep()
    },
    duck,
    /** 0..1 as the player set it; 0 is off. */
    volume(v) {
      if (v === volume) return
      volume = v
      level.gain.setTargetAtTime(v ? 0.9 * v ** 1.6 : 0, context.currentTime, 0.06)
    },
    /** For tests and the lab. */
    get act() {
      return (
        act && {
          song: act.song.id,
          scene: act.scene,
          mode: act.conductor.mode,
          heat: act.heat,
          bar: act.bar,
          busy: act.band.busy,
          look,
        }
      )
    },
    stop() {
      act?.leave?.()
      act?.band.stop(0.1)
      act = null
      coming = null
      setTimeout(() => level.disconnect(), 600)
    },
  }
}
