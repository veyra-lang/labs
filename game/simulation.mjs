import { LiveModule, load, Timeline } from '../src/index.mjs'
import { isWing } from './relay.mjs'
import { deliveries, layPost } from './express.mjs'

const cap = (n, lo, hi) => Math.max(lo, Math.min(hi, n))
function verify(vm) {
  const f = vm.exports
  if (
    ![
      f.x,
      f.y,
      f.vx,
      f.vy,
      f.speed,
      f.distance,
      f.clock,
      f.roll,
      f.energy,
      f.boost,
      f.partnerX,
      f.partnerY,
      f.partnerVx,
      f.partnerVy,
      f.partnerRoll,
    ].every(v => Number.isFinite(v.value)) ||
    Math.abs(f.x.value) > 108.1 ||
    f.y.value < 6 ||
    f.y.value > 76 ||
    f.gate.value < 0 ||
    f.gate.value > 24 ||
    f.stage.value < 0 ||
    f.stage.value > 2 ||
    f.speed.value < 0 ||
    f.speed.value > 351
  )
    throw Error('Invalid flight state')
}
function probe(vm) {
  const f = vm.exports
  // Check all phases in a disposable instance, including full boost and a stopped engine.
  for (let stage = 0; stage < 3; stage++) {
    f.reset()
    f.stage.value = stage
    const out = [f.cruise(stage), f.turbo(), f.turn(), f.assist(), f.tint(0), f.tint(9.4)]
    if (!out.every(Number.isFinite)) throw Error('Expected finite profile values')
    for (let i = 0; i < 5; i++) {
      f.fly(0.4, -0.23, i & 1, 0)
      verify(vm)
    }
  }
}
export const densities = [16384, 65536, 262144, 1048576]
export class Flight {
  constructor(sources, { density = 65536, simd, onError = () => {} } = {}) {
    this.sources = sources
    this.onError = onError
    this.simd = simd
    this.arrays = {}
    this.live = new LiveModule(this.program(sources.profile), {
      probe,
      budget: 24000,
      maxBytes: 131072,
      simd,
      validate: verify,
    })
    this.bind()
    this.time = 0
    this.idle = 1
    this.zone = 0
    this.reset()
    this.resize(density)
    this.advance(0, null)
  }
  program(profile) {
    const files = [
      { name: 'profile.vey', source: profile },
      { name: 'flight.vey', source: this.sources.flight },
      { name: 'bridge.vey', source: this.sources.bridge },
    ]
    if (this.sources.express) files.push({ name: 'express.vey', source: this.sources.express })
    if (this.sources.marathon) files.push({ name: 'marathon.vey', source: this.sources.marathon })
    if (this.sources.bot) files.push({ name: 'bot.vey', source: this.sources.bot })
    return files
  }
  bind() {
    this.f = this.live.vm.exports
    Object.assign(this.arrays, this.live.vm.arrays)
    this.profile = this.live.source[0].source
    this.history = new Timeline(this.live.vm)
    this.recordable = false
  }
  replace(profile) {
    if (this.post) throw Error('Finish the delivery before editing the profile.')
    if (this.relay) throw Error('Finish the relay before editing the flight profile.')
    if (profile.length > 12288) throw RangeError('Maximum profile length is 12 KiB')
    this.live.replace(this.program(profile))
    this.bind()
  }
  undo() {
    if (this.relay || this.post) return false
    const ok = this.live.undo()
    this.bind()
    return ok
  }
  resize(n) {
    if (!densities.includes(n)) throw RangeError('Unsupported particle count')
    const source = 'const MOTES = ' + n + '\n' + this.sources.swarm
    const swarm = load(source, {
      file: 'swarm.vey',
      ...(this.simd === undefined ? {} : { simd: this.simd }),
    })
    swarm.exports.create()
    this.motes = swarm
    this.density = n
    this.hot = false
    this.lightChange = true
  }
  // Recover a failed edit in the same frame. The guard keeps the last successful tick.
  safe(name, ...args) {
    try {
      return this.live.call(name, ...args)
    } catch (e) {
      this.bind()
      if (!e.reverted || this.broken) throw e
      this.broken = true
      this.onError(e)
      try {
        return this.live.call(name, ...args)
      } finally {
        this.broken = false
      }
    }
  }
  reset(course = 0, paired = false, wing = null, post = 0) {
    if (
      !Number.isInteger(post) ||
      post < 0 ||
      post > deliveries.length ||
      (post && (!this.sources.express || paired || wing || course))
    )
      throw RangeError('Choose a Sky Express flight between 1 and 50.')
    this.post = post ? deliveries[post - 1] : null
    this.postRestarts = 0
    this.checkpoints = []
    if (
      wing !== null &&
      (this.profile !== this.sources.profile ||
        !Number.isInteger(course) ||
        course < 0 ||
        course > 65535 ||
        (wing !== 'send' && (!isWing(wing) || wing.course !== course)))
    )
      throw Error('Use the original flight profile and a verified wing for this course.')
    this.course = course
    this.relay = wing
    this.endless = false
    if (this.post)
      layPost(
        {
          exports: {
            postRoute: (...args) => this.safe('postRoute', ...args),
            postRing: (...args) => this.safe('postRing', ...args),
            postReady: () => this.safe('postReady'),
          },
        },
        this.post,
      )
    else if (wing !== null) this.safe(wing === 'send' ? 'sendWing' : 'receiveWing', course)
    else {
      this.safe('course', course)
      if (paired) this.safe('formation')
    }
    this.stride = wing === 'send' ? 1 : wing ? 4 : paired ? 6 : 4
    this.steps = 0
    this.accumulator = 0
    this.tape = []
    this.playback = null
    this.cursor = 0
    this.recordable = true
    this.zone = 0
    this.history.clear()
    this.idle = 1
    this.state = this.read()
  }
  // Legs follow one another without a tape. Rewind stays off in a run.
  marathon(key, first = 0) {
    this.reset()
    this.safe('marathonOpen', key, first)
    this.endless = true
    this.recordable = false
    this.state = this.read()
  }
  nextLeg(key) {
    if (!this.endless || !this.safe('marathonLeg', key)) return false
    this.history.clear()
    this.zone = 0
    this.state = this.read()
    return true
  }
  replay() {
    if (this.profile !== this.sources.profile || !this.recordable || !this.tape.length) return false
    const recorded = this.tape,
      restarts = this.postRestarts
    this.reset(this.course, !!this.f.paired.value, this.relay, this.post?.id)
    this.postRestarts = restarts
    this.playback = recorded
    this.tape = recorded
    return true
  }
  dockIfReady() {
    const at = this.f.postReadyAt.value
    if (!at || at === this.checkpoints.at(-1)?.at) return
    const frame = new Timeline(this.live.vm, { steps: 1 })
    frame.save()
    this.checkpoints.push({ at, step: this.steps, frame, zone: this.zone })
  }
  retryDock() {
    const c = this.checkpoints.at(-1)
    if (!this.post || !c || this.playback) return false
    c.frame.rewind()
    c.frame.save()
    this.history.clear()
    this.steps = c.step
    this.accumulator = 0
    this.tape.length = c.step * this.stride
    this.zone = c.zone
    this.postRestarts++
    this.state = this.read()
    return true
  }
  read() {
    const f = this.f
    const post = this.post
    const i = post ? Math.min(post.stops.length - 1, f.gate.value) : 0
    return {
      x: f.x.value,
      y: f.y.value,
      vx: f.vx.value,
      vy: f.vy.value,
      roll: f.roll.value,
      speed: f.speed.value,
      distance: f.distance.value,
      clock: f.clock.value,
      gate: f.gate.value,
      hits: f.hits.value,
      clean: f.clean.value,
      boost: f.boost.value,
      energy: f.energy.value,
      shield: f.shield.value,
      score: f.points.value,
      chain: f.streak.value,
      best: f.bestStreak.value,
      stage: f.stage.value,
      outcome: f.outcome.value,
      lastEvent: f.lastEvent.value,
      award: f.lastAward.value,
      flash: f.flash.value,
      locked: !!f.locked.value,
      multiplier: f.multiplier(),
      remaining: f.nextDistance(),
      paired: !!f.paired.value,
      sending: !!f.sending.value,
      receiving: !!f.receiving.value,
      partnerX: f.partnerX.value,
      partnerY: f.partnerY.value,
      partnerVy: f.partnerVy.value,
      partnerRoll: f.partnerRoll.value,
      partnerHits: f.partnerHits.value,
      jointHits: f.jointHits.value,
      charge: f.charge.value,
      shortcuts: f.shortcuts.value,
      saved: f.metresSaved.value,
      cut: post ? !!this.arrays['post.fork'][i] : !!f.cutOpen(),
      post,
      parcel: post ? f.parcel.value : 0,
      goal: post ? f.postLane() : 0,
      kind: post ? post.stops[i].kind : 0,
      aimingCut: !!f.aimingCut.value,
      finish: post ? this.arrays['ring.depth'][post.stops.length - 1] : f.finish(),
      tint: this.tint ?? 0.53,
      zone: post
        ? Math.min(2, [0, 0.36, 1.8, 0.85, 1.33][post.port] + this.zone * 0.13)
        : this.zone,
      idle: this.idle,
      time: this.time,
    }
  }
  steering(input, x, y) {
    const p = input.destination,
      f = this.f
    if (!p || p.gate !== f.gate.value) return [Math.fround(x), Math.fround(y)]
    const tx = this.post ? this.arrays[p.cut ? 'ring.cutX' : 'ring.x'][p.gate] : p.x
    const ty = this.post ? this.arrays[p.cut ? 'ring.cutY' : 'ring.y'][p.gate] : p.y
    return [
      f.pointAxis(tx - f.x.value, f.vx.value, false),
      f.pointAxis(ty - f.y.value, f.vy.value, true),
    ]
  }
  relayStep(x, y, boost, cut) {
    const wing = this.relay.at(this.f.legPosition(), this.f.gate.value)
    if (!this.safe('followStep', x, y, boost, cut, wing.x, wing.y, wing.bank, wing.hit))
      throw Error('Wing playback stopped.')
  }
  advance(elapsed, input) {
    const dt = cap(elapsed, 0, 0.1)
    this.time += dt
    if (input && !this.f.outcome.value) {
      this.idle = Math.max(0, this.idle - dt * 1.6)
      if (input.rewind && !this.playback && !this.endless) {
        const back = this.history.rewind(Math.max(1, Math.round(dt * 240)))
        this.tape.length = Math.max(0, this.tape.length - back * this.stride)
        this.steps -= back
        if (this.post && back > 0) {
          this.postRestarts++
          while (this.checkpoints.at(-1)?.step > this.steps) this.checkpoints.pop()
        }
        this.accumulator = 0
        this.zone = Math.min(this.zone, this.f.stage.value)
      } else this.accumulator += dt
      const ax = cap(input.x || 0, -1, 1),
        ay = cap(input.y || 0, -1, 1)
      while (this.accumulator >= 1 / 120 && !this.f.outcome.value) {
        if (this.playback) {
          if (this.cursor >= this.playback.length) throw Error('Replay exhausted')
          const i = this.cursor,
            a = this.playback
          if (this.post) this.safe('postStep', a[i], a[i + 1], a[i + 2], a[i + 3])
          else if (this.relay === 'send') this.safe('sendStep', a[i])
          else if (this.relay) this.relayStep(a[i], a[i + 1], a[i + 2], a[i + 3])
          else if (this.stride === 6)
            this.safe('flyPair', a[i], a[i + 1], a[i + 2], a[i + 4], a[i + 5], a[i + 3])
          else if (a[i + 3] === 3) this.safe('teacherTick', a[i + 2])
          else if (a[i + 3] === 2) this.safe('botTick', a[i], a[i + 1], a[i + 2])
          else this.safe('fly', a[i], a[i + 1], a[i + 2], a[i + 3])
          this.cursor += this.stride
        } else {
          this.history.save()
          let args
          if (this.post) {
            const [sx, sy] = this.steering(input, ax, ay)
            args = [
              sx,
              sy,
              +!!input.boost,
              +(input.destination?.gate === this.f.gate.value && !!input.destination?.cut),
            ]
            this.safe('postStep', ...args)
          } else if (this.relay) {
            const [sx, sy] = this.steering(input, ax, ay)
            if (this.relay === 'send') {
              const word = this.f.wingWord(sx, sy, !!input.boost)
              args = [word]
              if (!this.safe('sendStep', word)) throw Error('Invalid wing input.')
            } else {
              const cut = +(
                input.destination?.gate === this.f.gate.value && !!input.destination?.cut
              )
              args = [sx, sy, +!!input.boost, cut]
              this.relayStep(...args)
            }
          } else if (this.stride === 6) {
            const [dx, dy] = input.partner.steer(this.f, this.arrays, true)
            if (!Number.isFinite(dx) || !Number.isFinite(dy)) throw Error('Invalid partner output')
            const [sx, sy] = this.steering(input, ax, ay)
            const cut = +(input.destination?.gate === this.f.gate.value && !!input.destination?.cut)
            args = [sx, sy, +!!input.boost, cut, dx, dy]
            this.safe('flyPair', sx, sy, args[2], dx, dy, cut)
          } else if (input.teacher) {
            const boost = +(this.steps % 642 > 372)
            args = [0, 0, boost, 3]
            this.safe('teacherTick', boost)
          } else if (input.brain) {
            const [dx, dy] = input.brain.steer(this.f, this.arrays)
            if (!Number.isFinite(dx) || !Number.isFinite(dy)) throw Error('Invalid pilot output')
            const boost = +(this.steps % 642 > 372)
            args = [dx, dy, boost, 2]
            this.safe('botTick', dx, dy, boost)
          } else {
            const [sx, sy] = this.steering(input, ax, ay)
            args = [sx, sy, +!!input.boost, +!!input.auto]
            if (this.endless) this.safe('marathonFly', sx, sy, args[2])
            else this.safe('fly', ...args)
          }
          if (this.recordable) {
            if (this.tape.length >= 120 * 180 * this.stride) this.recordable = false
            else this.tape.push(...args)
          }
        }
        this.steps++
        if (this.post && !this.playback) this.dockIfReady()
        this.accumulator -= 1 / 120
      }
      this.zone = Math.min(this.f.stage.value, this.zone + dt * 0.43)
    }
    const hue = this.safe('tint', this.time)
    this.tint = hue - Math.floor(hue)
    const s = (this.state = this.read())
    this.lightChange = this.hot !== s.boost > 0.44
    if (this.lightChange) {
      this.hot = s.boost > 0.44
      this.motes.exports.selectLights(this.hot)
    }
    // Keep the spring stable if a tab is briefly starved of frames.
    const steps = Math.max(1, Math.ceil(dt * 30))
    for (let i = 0; i < steps; i++)
      this.motes.exports.drift(dt / steps, this.time, s.x, s.y, s.distance, s.boost)
    return s
  }
}
