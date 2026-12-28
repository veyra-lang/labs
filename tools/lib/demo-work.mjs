// Input construction, imports, drawing, file I/O and GPU work are outside
// these timers. Each function returns a scalar that is checked across builds.
export function workload(id, vm) {
  const { exports: e, arrays: a } = vm
  switch (id) {
    case 'bridge':
      return () => {
        e.init(0)
        for (let point = 1; point <= 3; point++) e.add(point, 5, 1)
        e.launch()
        let ticks = 0
        while (e.status.value === 1 && ticks < 1200) {
          e.step()
          ticks++
        }
        if (e.status.value !== 3) throw Error('The train did not arrive')
        return ticks
      }
    case 'chess':
      return () => {
        e.init()
        return e.perft(3)
      }
    case 'maze':
      return () => {
        e.init(1987)
        for (let i = 0; i < 2048 && !e.won.value; i++) e.step(e.hint())
        if (!e.won.value) throw Error('Floor not solved')
        return e.steps.value
      }
    case 'islet':
      e.init(1124)
      return () => {
        e.Coast_markAll()
        return e.survey(2)
      }
    case 'verse':
    case 'parallax':
    case 'bulb':
    case 'coral':
    case 'voice':
      return () => e.benchmark()
    case 'play':
      return () => {
        e.reset()
        e.course(101)
        for (let j = 0; j < 240; j++) e.fly(0.1, -0.06, false, true)
        return e.distance.value
      }
    case 'islands': {
      e.init(902, false)
      const n = vm.manifest.worlds[0].chunks
      return () => {
        e.Land_markAll()
        let faces = 0
        for (let i = 0; i < n; i++) faces += e.Land_mesh(i)
        return faces
      }
    }
    case 'rail':
      return () => {
        e.init(0)
        e.start()
        for (let j = 0; j < 600; j++) e.tick(1 / 60)
        return a['train.s'][0]
      }
    case 'echo':
      return () => {
        e.init(1)
        for (let person = 0; person < 3; person++) {
          for (let i = 0; i < 200; i++) e.step(1, (person - 1) * 0.52)
          e.cut()
        }
        return e.take.value
      }
    case 'runes':
      return () => {
        e.reset()
        return e.loss.value
      }
    case 'deep':
      return () => {
        e.init()
        for (let i = 0; i < 120; i++) {
          if (i === 56) e.switchLight()
          e.step(1 / 60, 1.8, 2.1)
        }
        return e.dark.value
      }
    case 'silk':
      return () => {
        e.reset(0)
        e.grab()
        for (let i = 0; i < 120; i++) e.step()
        return e.x.value
      }
    case 'glass':
      return () => {
        e.init(6)
        for (let i = 0; i < 49; i++) e.turn(i)
        return e.tail.value
      }
    case 'frost':
      return () => {
        e.init()
        e.build(3)
        e.choose(2)
        e.build(2)
        e.start()
        for (let i = 0; i < 600; i++) e.tick()
        return e.caught.value
      }
    case 'cards':
      return () => {
        e.reset()
        for (let j = 0; j < 3; j++) {
          for (let i = 0; i < 4; i++) e.play(i)
          e.finish()
        }
        return e.foe.value
      }
    case 'radio':
      return () => {
        e.init(0)
        for (let i = 0; i < 3; i++) {
          e.tune(a['station.khz'][i])
          for (let j = 0; j < 48; j++) e.step(1 / 60)
        }
        return e.bearings.value
      }
    case 'link':
      return () => {
        e.reset()
        for (let i = 0; i < 512; i++) {
          const v = e.signal(i * 0.04, 0, 0)
          e.Pulse_pack(i, v, false, 1)
          e.Pulse_unpack(16)
          e.commit(v, i * 40, true)
          e.receive(e.Pulse_seq.value, e.Pulse_value.value, 1 + (i % 15))
        }
        return e.arrived.value
      }
    case 'wind':
      return () => {
        e.init(0)
        e.advance(5)
        e.trace()
        return a['flow.rho'][49000]
      }
    case 'loop':
      return () => e.main(1)
    case 'rows': {
      e.sample()
      return () => {
        e.filterX(7, 44)
        e.filterY(17, 58)
        e.aggregate()
        return e.selected.value
      }
    }
    case 'ink': {
      for (let j = 0; j < a.rgba.length; j++) a.rgba[j] = ((j * 67) ^ (j >> 4)) & 255
      return () => {
        e.prepare()
        e.render(5, 0, 0, true)
        return e.strokes.value
      }
    }
    case 'orbit':
      return () => {
        e.reset(95)
        for (let j = 0; j < 5; j++) {
          e.centres(0.01)
          e.step(0.01)
        }
        return a['star.x'][1212]
      }
    case 'routes':
      return () => {
        e.init()
        e.advance(12)
        e.bridge(1)
        e.bridge(0)
        return e.served.value
      }
    case 'sound': {
      e.calibration(true)
      e.region(4 * 24000, 8 * 24000)
      e.filter(60, 4, 3)
      return () => {
        e.filter(60, 4, 3)
        return e.difference.value
      }
    }
    case 'stack': {
      for (let j = 0; j < a.reference.length; j++)
        a.reference[j] = ((j * 67) ^ (j >> 4) ^ (Math.floor(j / 2880) * 13)) & 255
      e.synth(23)
      return () => {
        e.register(8, 0)
        e.stack(8, 1)
        return e.rms.value
      }
    }
    case 'attention': {
      for (let i = 0; i < 8; i++) e.token(i, i % 4, i * 20, 111, 200 - i * 10)
      return () => {
        e.run(0.85, true)
        return a.output[23]
      }
    }
    case 'draw':
      return () => {
        e.train(2800)
        e.sample(2, 0.125)
        return e.classify(72)
      }
    case 'loom':
      return () => {
        e.pattern(0)
        e.flip(2, 5, true, true)
        return e.longest.value
      }
    default:
      throw Error('Missing workload for ' + id)
  }
}
export const cases = {
  bridge: [
    'Assemble three beams and simulate the loaded train to the far bank',
    'simulation steps',
  ],
  chess: ['Count all legal sequences through three plies', 'legal move sequences'],
  maze: ['Generate floor 1987, follow the route and recover the tapes', 'steps'],
  islet: ['Extract a smooth surface over the entire headland', 'triangles'],
  verse: [
    'Train a two-head character transformer for 12 steps and evaluate a separate suffix',
    'nats per character',
  ],
  parallax: [
    'Project a 256 × 144 depth grid into a 320 × 180 view',
    'newly visible background pixels',
  ],
  coral: ['Render a 128 × 80 double-precision Mandelbrot crop', 'sum of red channels'],
  bulb: ['Trace a 64 × 48 power-eight Mandelbulb with soft shadows', 'sum of red channels'],
  voice: ['Classify a synthetic hidden-ink trajectory against six examples', 'matched class'],
  play: ['Simulate 240 assisted flight ticks', 'distance units'],
  islands: ['Rebuild every chunk of a 160 × 80 × 160 world', 'visible quads'],
  rail: ['Advance the timetable by 600 ticks', 'train position'],
  echo: ['Save three routes and hold each final position until step 720', 'previous takes'],
  runes: ['Reset and train the three gestures for 1,560 updates', 'final loss'],
  deep: ['Project nine bells over 120 frames with a light change', 'dark adaptation'],
  silk: ['Advance the scarf and grapple by 120 ticks', 'horizontal distance'],
  glass: ['Load chamber VII and try each of the 49 tiles once', 'queued rays'],
  frost: ['Build two towers and simulate 600 ticks', 'raiders stopped'],
  cards: ['Deal and attempt each card for three rounds', 'opponent health'],
  radio: ['Tune three known channels for 48 steps each', 'bearings'],
  link: ['Pack, decode and account for 512 pulse echoes in memory', 'accepted frames'],
  wind: ['Initialise the channel, step five times and trace the flow', 'sample density'],
  loop: ['Schedule eleven requests on one shared wire', 'ticks of total shift'],
  rows: ['Apply two ranges and aggregate 1,048,576 rows', 'matches'],
  ink: ['Hatch a 600 × 600 test plate and reorder the strokes for pen-up travel', 'segments'],
  orbit: ['Reset 131,072 tracers and integrate five substeps on the CPU', 'sample x coordinate'],
  routes: [
    'Dispatch two couriers, then close the centre and north bridges after 12 minutes',
    'on-time stops',
  ],
  sound: ['Predict three filter notches across 341 bins', 'modelled dB reduction at 60 Hz'],
  stack: ['Register and blend eight shifted test frames at 720 × 405', 'RGB error'],
  attention: ['Compute weights and RGB values for an eight-token causal head', 'blue output'],
  draw: ['Train on 2,800 strokes and classify a fresh diamond', 'class index'],
  loom: ['Create the diamond repeat and make a four-way mirrored edit', 'longest float'],
}
