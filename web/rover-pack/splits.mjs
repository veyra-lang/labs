// The display of Time attack: the target, split times against the ghost, one key to restart.
import { HZ } from './race.mjs'
import { caller, esc, tank, writer } from './hud.mjs'
import { MEDALS, MEDAL_NAMES, medals, side, signed, watch } from './attack.mjs'
import { medalArt } from './decals.mjs'
import { avatar } from './avatar.mjs'
import { translated } from './i18n/runtime.mjs'

const SHOW = 1.6 // seconds that a split time stays on the screen

/**
 * Take split times on every tick of the simulation, not on every frame.
 * They belong to the race: a pause builds the display again but loses no time.
 */
export function timed(race, marks) {
  const { actual } = race.local
  const passed = watch(marks, HZ)
  const step = actual.step
  actual.step = inputs => {
    const result = step(inputs)
    passed.step(actual.cars[0].progress, actual.tick)
    return result
  }
  race.splits = passed.times
  race.gaps = []
}

export function clock(host, race, pack) {
  const { time, icon, ui } = host
  const root = ui.querySelector('.hud')
  if (!root) return null
  const actual = race.local.actual
  const { reference, marks } = race.plan
  const chase = race.chase
  const at = medals(reference)
  root.classList.add('attack')
  const wrap = document.createElement('div')
  wrap.className = 'pack-hud'
  wrap.innerHTML = `
  <div class="aim"><span class="next"><i></i><b></b></span>${chase?.time ? `<span class="rival"><small>${chase.tag || chase.id === 'friend' ? avatar(chase) : ''}${esc(chase.name)}</small><b>${time(chase.time)}</b></span>` : ''}${race.laps > 1 ? '<span class="lap-now"></span>' : ''}</div>
  <div class="split" hidden aria-live="off"><b></b><small></small></div>
  <button class="again-now" data-act="restart" aria-label="Restart">${icon('rematch')}<kbd>R</kbd></button>
  <button class="stuck" data-act="restart" hidden>${icon('rematch')}Restart</button>
  <div class="call" hidden></div>
  <div class="flash"></div>`
  root.append(wrap)
  pack.language?.scan(wrap)
  const turbo = race.plan.turbo ? tank(host, race, root, wrap) : null
  // Marks of the split times on the small map.
  const map = root.querySelector('.chase-map .course')
  const spot = host.spot(race.track)
  const dots = marks.map(at => {
    const [x, y] = spot(race.track.sample(at, 0))
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="8" fill="#151718" stroke="#fffdf2" stroke-width="3"/>`
  })
  map?.querySelector('rect')?.insertAdjacentHTML('beforebegin', dots.join(''))
  const $ = s => wrap.querySelector(s)
  const next = $('.next')
  const target = { art: $('.next i'), time: $('.next b') }
  const split = $('.split')
  const big = $('.split b')
  const small = $('.split small')
  const stuck = $('.stuck')
  const lap = $('.lap-now')
  const { text } = writer()
  const word = caller($('.call'))
  let until = -1
  const limits = MEDALS.map(m => at[m])
  let aim = -1
  let round = -9

  function show(gap, own, now) {
    split.hidden = false
    split.className = 'split ' + (gap === null ? '' : side(gap))
    big.textContent = gap === null ? time(own) : signed(gap)
    small.textContent = gap === null ? '' : time(own)
    split.style.animation = 'none'
    void split.offsetWidth
    split.style.animation = ''
    until = now + SHOW
  }

  return {
    call: word.call,
    update(countdown) {
      const now = actual.tick / HZ
      const car = race.race.cars[0]
      wrap.classList.toggle('waiting', countdown > 3.02)
      root.classList.toggle('flying', countdown > 3.02)
      turbo?.()
      while (race.gaps.length < race.splits.length) {
        const own = race.splits[race.gaps.length]
        const other = chase?.splits?.[race.gaps.length]
        const gap = other ? own - other : null
        race.gaps.push(gap ?? NaN)
        show(gap, own, now)
        pack.cue((gap !== null && side(gap)) || 'split')
      }
      if (!split.hidden && now > until) split.hidden = true
      // The best medal that this lap can still reach.
      if (lap && car.lap !== round) {
        round = car.lap
        lap.textContent = translated(
          `Lap ${Math.max(1, Math.min(race.laps, round + 1))} / ${race.laps}`,
        )
      }
      let k = 0
      while (k < 4 && now > limits[k]) k++
      if (k !== aim) {
        const best = MEDALS[k] ?? 'none'
        aim = k
        target.art.innerHTML = medalArt(best)
        next.classList.toggle('lost', best === 'none')
        text(target.time, best === 'none' ? translated('No medal') : time(at[best]))
        next.setAttribute('aria-label', translated(MEDAL_NAMES[best] ?? 'No medal'))
      }
      const help = now > 2 && !car.finished && (car.tipped || car.stuck > 1.6)
      if (stuck.hidden === help) stuck.hidden = !help
      word.tick(now)
    },
  }
}
