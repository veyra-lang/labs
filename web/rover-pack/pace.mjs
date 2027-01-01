// Steady motion on every screen: how often to draw and how sharp.
//
// A picture that comes at 60, 41, 60, 38 looks worse than a steady 60, and a
// steady 60 looks better than 97 on a screen of 120. So the pacer keeps to a
// whole number of steps of the screen, and gives up sharpness before motion.
// No browser code here: it eats time stamps and can be tested in Node.

/** The usual screens. A measured step snaps to the nearest one. */
const SCREENS = [60, 72, 75, 90, 100, 120, 144, 165, 240]

// Fit all intervals, including integer multiples from skipped callbacks. A
// 120 Hz ProMotion display can alternate short and long steps (e.g. 6.9 and
// 9.8 ms). Looking only at its fastest intervals mistakes it for a 144 Hz
// display and progressively reduces a perfectly steady 60 fps picture.
export function refreshHz(steps) {
  let result = 0
  let best = 0.052
  if (!steps.length) return result
  for (const hz of SCREENS) {
    let squared = 0,
      drift = 0,
      ticks = 0
    for (const gap of steps) {
      const elapsed = (gap * hz) / 1000
      const count = Math.max(1, Math.round(elapsed))
      const error = elapsed - count
      drift += error
      squared += error * error
      ticks += count
    }
    // A continuous run at 60 can also be represented as every other frame
    // at 120. Prefer the simpler answer until shorter intervals are observed.
    const score =
      (squared + 0.004 * (ticks - steps.length)) / steps.length + 2 * (drift / ticks) ** 2
    if (score < best) {
      result = hz
      best = score
    }
  }
  return result
}

export const FLOOR = 0.63
const WINDOW = 48

export function pacer({ scale = 1, every = 1, level = 1 } = {}) {
  let last = 0
  let called = 0
  let skipped = 0
  let resting = 0
  let candidate = 0
  let quietUntil = 0
  let slow = 0
  let good = 0
  let seen = 0
  let total = 0
  let doubt = 0
  let ceiling = 1
  let ceilingUntil = 0
  let patience = 15e3
  let worst = 0
  let script = 0
  let stalled = 0
  const steps = []

  const me = {
    /** Milliseconds between two steps of the screen, once it is known. */
    step: 1000 / 60,
    known: false,
    scale,
    every,
    level,
    // Large high-detail fields target a steady 60 before giving up resolution.
    crowded: false,
    highField: false,
    /** Longest gap of the last window, for the report of the lab. */
    get worst() {
      return worst
    },

    /** A new stage might be on a different screen, with a different scene cost. */
    restart() {
      me.rest(0, 0)
      me.scale = me.level = me.every = ceiling = 1
      me.step = 1000 / 60
      me.known = me.crowded = me.highField = false
      ceilingUntil = script = stalled = 0
      patience = 15e3
    },

    /** A stop, a load or a hidden tab: forget the gap that follows. */
    rest(now = last, ms = 700) {
      last = 0
      skipped = 0
      resting = candidate = 0
      steps.length = 0
      quietUntil = now + ms
      slow = good = seen = total = doubt = 0
    },

    /**
     * Call it on every step of the screen with its time stamp.
     * Returns false when this step should not draw.
     */
    tick(now, automatic = true, touch = false) {
      // At <15 fps the normal 48-frame window costs several seconds. A very
      // slow phone may even miss it entirely (the individual gaps look like
      // pauses). Require six consecutive misses, never a single load or resume.
      const interval = now - called
      stalled = touch && automatic && last && interval > 67 && interval < 1500 ? stalled + 1 : 0
      if (stalled === 6) {
        stalled = 0
        me.level = Math.max(0.5, me.level - 0.25)
        if (script < interval * 0.55) {
          me.scale = Math.max(FLOOR, me.scale * 0.8)
          ceiling = me.scale
          ceilingUntil = now + 5000
        }
        quietUntil = now + 250
        slow = good = seen = total = doubt = 0
      }
      if (!last || now - last > 400 || now < last) {
        if (last) me.rest(now)
        last = called = now
        return true
      }
      const gap = now - last
      learn(now - called)
      // At 120 Hz a handset would submit twice as many frames as at 60.
      // Use a whole number of display steps without reducing the simulation rate.
      if (touch || (me.crowded && automatic))
        me.every = Math.max(me.every, Math.round(1000 / me.step / 60))
      called = now
      // The next step would still be in time: wait for it.
      if (++skipped < me.every && gap < me.step * (me.every - 0.5)) return false
      last = now
      skipped = 0
      if (now >= quietUntil) judge(gap, now, automatic, touch)
      return true
    },

    /** How long the script of a frame took. */
    worked(ms) {
      script += (ms - script) * 0.06
    },
    get script() {
      return script
    },
  }

  function learn(gap) {
    if (gap > 70) return
    steps.push(gap)
    if (steps.length < 30) return
    const hz = refreshHz(steps)
    steps.length = 0
    if (!hz) return
    const step = 1000 / hz
    if (Math.abs(step - me.step) > 0.4) {
      resting = hz === candidate ? resting + 1 : 1
      candidate = hz
      // Stable cadence changes need evidence. A slower apparent rate can
      // also be a busy device, so allow it more time.
      if (me.known && resting < (step > me.step ? 6 : 2)) return
      if (me.known) me.every = Math.max(1, Math.round((me.every * me.step) / step))
      me.step = step
    }
    resting = candidate = 0
    me.known = true
  }

  function judge(gap, now, automatic, touch) {
    const want = me.step * me.every
    if (gap > want + me.step * 0.4) slow++
    if (gap < want + me.step * 0.15) good++
    total += Math.min(gap, want * 2.5)
    worst = seen ? Math.max(worst, gap) : gap
    if (++seen < WINDOW) return
    const over = total / WINDOW / want - 1
    const fine = good >= WINDOW * 0.94 && slow < 2
    const late = slow
    slow = good = seen = total = 0
    if (!automatic) {
      // A manual choice keeps its pixels and models. Cool a busy handset by
      // thinning secondary particles before it starts missing input frames.
      if (touch && late > WINDOW * 0.16) me.level = Math.max(0.5, me.level - 0.2)
      else if (touch && fine) me.level = Math.min(1, me.level + 0.05)
      return
    }
    // Avoid reallocating multisampled targets for a handful of late frames
    // during a crowded start, which itself causes a layout-sized hitch.
    if (me.crowded && over < 0.12 && !fine && late < WINDOW * 0.25) {
      doubt = 0
      return
    }
    // A few late frames may come from anywhere. Twice in a row they mean something.
    doubt = late > 2 ? doubt + 1 : 0
    if (late > WINDOW * 0.16 || doubt > 1) {
      doubt = 0
      lower(over, want, now)
      // The change itself costs a frame. Do not judge it.
      quietUntil = now + 250
    } else if (fine) raise(now)
  }

  function lower(over, want, now) {
    const slower = want + me.step
    const scripts = script > want * 0.8
    // A busy grid can be much slower than the open track. Try 82% and
    // thinner particles before sacrificing more pixels. If frames still
    // take over 24 ms at a 60 Hz target, keep the emergency floor.
    const busyStart = me.highField && (me.scale > 0.82 || me.level > 0.5 || over < 0.44)
    const floor = busyStart || (me.crowded && over < 0.25) ? 0.82 : FLOOR
    // The work of the card grows with the area, so with the square of the scale.
    const to = me.scale * Math.min(0.96, 0.97 / Math.sqrt(1 + over))
    // Every second step at full sharpness wins over every step at much less,
    // as long as that still gives 60.
    if (slower < 17.6 && (scripts || to < 0.85)) {
      me.every++
      me.scale = ceiling = 1
    } else if (scripts) me.level = Math.max(0.5, me.level - 0.15)
    else if (me.scale > floor) {
      ceiling = me.scale - 0.02
      ceilingUntil = now + patience
      patience = Math.min(18e4, patience * 1.8)
      me.scale = Math.max(floor, to)
    } else if (me.level > 0.5) me.level = Math.max(0.5, me.level - 0.25)
    // Nothing is left to give. 40 even pictures look better than 50 uneven ones.
    else if (slower < 25.5 && (!me.crowded || over > 0.32)) me.every++
  }

  function raise(now) {
    if (me.level < 1) me.level = Math.min(1, me.level + 0.05)
    else if (me.scale < 1) {
      if (now > ceilingUntil) ceiling = 1
      const to = Math.min(1, me.scale + 0.05)
      if (to > ceiling) return
      me.scale = to
      quietUntil = now + 250
    }
  }
  return me
}
