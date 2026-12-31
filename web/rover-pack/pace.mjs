// Steady motion on every screen: how often to draw and how sharp.
//
// A picture that comes at 60, 41, 60, 38 looks worse than a steady 60, and a
// steady 60 looks better than 97 on a screen of 120. So the pacer keeps to a
// whole number of steps of the screen, and gives up sharpness before motion.
// No browser code here: it eats time stamps and can be tested in Node.

const median = list => list.slice().sort((a, b) => a - b)[list.length >> 1]
/** The usual screens. A measured step snaps to the nearest one. */
const SCREENS = [60, 72, 75, 90, 100, 120, 144, 165, 240]

export const FLOOR = 0.63
const WINDOW = 48

export function pacer({ scale = 1, every = 1, level = 1 } = {}) {
  let last = 0
  let called = 0
  let skipped = 0
  let resting = 0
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
    /** Longest gap of the last window, for the report of the lab. */
    get worst() {
      return worst
    },

    /** A stop, a load or a hidden tab: forget the gap that follows. */
    rest(now = last, ms = 700) {
      last = 0
      skipped = 0
      resting = 0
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
      called = now
      // The next step would still be in time: wait for it.
      if (++skipped < me.every && gap < me.step * (me.every - 0.5)) return false
      last = now
      skipped = 0
      if (now >= quietUntil) judge(gap, now, automatic)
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
    // Some frames are late, none is early: the fast half tells the screen.
    steps.sort((a, b) => a - b)
    const fast = median(steps.slice(0, 16))
    // 17 and 25 ms together: neither is the step, the screen makes 120.
    const between = steps.filter(g => Math.abs(((g / fast) % 1) - 0.5) < 0.1).length
    steps.length = 0
    const seen = between > 4 ? fast / 2 : fast
    const hz = SCREENS.reduce((a, b) =>
      Math.abs(b - 1000 / seen) < Math.abs(a - 1000 / seen) ? b : a,
    )
    if (Math.abs(1000 / seen / hz - 1) > 0.08) return
    // Only a faster screen is certain. A slower one may be a slow machine, so
    // it has to show the same step for a while.
    if (1000 / hz < me.step - 0.4) {
      if (me.known) me.every = Math.max(1, Math.round((me.every * me.step * hz) / 1000))
      me.step = 1000 / hz
      resting = 0
    } else if (1000 / hz > me.step + 0.4 && me.every === 1) {
      if (++resting >= 6) {
        me.step = 1000 / hz
        resting = 0
      }
    } else resting = 0
    me.known = true
  }

  function judge(gap, now, automatic) {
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
    if (!automatic) return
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
    // The work of the card grows with the area, so with the square of the scale.
    const to = me.scale * Math.min(0.96, 0.97 / Math.sqrt(1 + over))
    // Every second step at full sharpness wins over every step at much less,
    // as long as that still gives 60.
    if (slower < 17.6 && (scripts || to < 0.85)) {
      me.every++
      me.scale = ceiling = 1
    } else if (scripts) me.level = Math.max(0.5, me.level - 0.15)
    else if (me.scale > FLOOR) {
      ceiling = me.scale - 0.02
      ceilingUntil = now + patience
      patience = Math.min(18e4, patience * 1.8)
      me.scale = Math.max(FLOOR, to)
    } else if (me.level > 0.5) me.level = Math.max(0.5, me.level - 0.25)
    // Nothing is left to give. 40 even pictures look better than 50 uneven ones.
    else if (slower < 25.5) me.every++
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
