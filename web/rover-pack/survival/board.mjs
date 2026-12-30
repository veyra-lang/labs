// The race display of the survival rule: who is left, who is last, when the
// road closes, and what a rover sees that is out.
import { writer } from '../hud.mjs'
import { HZ } from '../race.mjs'
import { ALL } from './rule.mjs'

const SURE = 0.16 * HZ // online a guess may be wrong: say it when it has held for a moment
const WATCH = 2.9 * HZ // then the camera goes to the others
export const nth = n => n + (['', 'st', 'nd', 'rd'][n] ?? 'th')

export function board(host, race, pack, rule) {
  const root = host.ui.querySelector('.hud')
  if (!root) return null
  const n = race.players.length
  const self = race.me
  const name = i => (i === self && !race.watch ? 'You' : race.players[i].name)
  const wrap = document.createElement('div')
  wrap.className = 'survival'
  wrap.innerHTML = `
  <div class="pips" role="img" aria-label="Rovers left">${race.players.map((p, i) => `<i style="--paint:${host.paint[p.loadout.skin]}" class="${i === self && !race.watch ? 'own' : ''}"></i>`).join('')}</div>
  <b class="hindmost"></b>
  <span class="shutting"><i></i><em></em></span>`
  root.append(wrap)
  root.classList.add('survives')
  const over = document.createElement('div')
  over.className = 'survival-out'
  over.hidden = true
  over.innerHTML = `<b>Out</b><span></span>`
  root.append(over)
  const pips = [...wrap.querySelectorAll('.pips i')]
  const who = wrap.querySelector('.hindmost')
  const road = wrap.querySelector('.shutting')
  const when = road.querySelector('em')
  const { text } = writer()
  const outs = Array(n).fill(false)
  let left = n
  let danger = -2
  let closing = false
  let mode = '' // '', 'out', 'watch'
  let bar = null
  let chosen = self
  let next = 0
  let held = -1 // last now, and since when: two rovers side by side would make it flicker
  let heldAt = 0

  /** The name over the rover that is last gets a mark. */
  function mark(i) {
    if (i === danger) return
    root.querySelector(`[data-tag="${danger}"]`)?.classList.remove('last')
    danger = i
    root.querySelector(`[data-tag="${i}"]`)?.classList.add('last')
    wrap.classList.toggle('mine', i === self && !race.watch)
  }
  /** Who still drives, the leader first. */
  function driving(tick) {
    return race.race.cars
      .map((c, i) => ({ i, at: c.progress }))
      .filter(x => !outs[x.i] && !(rule.outAt(x.i) && rule.outAt(x.i) <= tick))
      .sort((a, b) => b.at - a.at)
      .map(x => x.i)
  }
  function follow(step) {
    const list = driving(race.race.tick)
    if (!list.length) return
    const at = list.indexOf(race.me)
    race.me = list[at < 0 ? 0 : (at + step + list.length) % list.length]
    label(race.me)
  }
  /** What comes next, from the moment the own rover is out: who one watches, and the way on. */
  function ahead() {
    bar = document.createElement('div')
    bar.className = 'spectate survival-watch next-up'
    bar.innerHTML = `<button data-act="survivor:-1" aria-label="Previous rover">${host.icon('back')}</button><p><small></small><b></b></p><button data-act="survivor:1" aria-label="Next rover">${host.icon('arrow')}</button>${
      race.net
        ? '<button class="go" data-act="leave">Leave</button>'
        : `<button class="go" data-act="survivor:0">${race.plan?.course ? 'Again' : 'Next race'}</button>`
    }`
    root.append(bar)
    chosen = driving(race.race.tick)[0] ?? self
    label(chosen)
  }
  function label(i) {
    if (!bar) return
    text(bar.querySelector('small'), mode === 'watch' ? 'Watching' : 'Up next: watch')
    text(bar.querySelector('b'), race.players[i].name)
  }
  function watch() {
    mode = 'watch'
    root.classList.add('watching')
    over.hidden = true
    bar.classList.remove('next-up')
    race.me = chosen
    if (rule.outAt(chosen)) follow(0)
    else label(chosen)
  }

  return {
    follow,
    get mode() {
      return mode
    },
    update(countdown) {
      const { tick, cars } = race.race
      if (mode !== 'watch' && !race.watch && rule.outAt(self)) {
        const since = tick - rule.outAt(self)
        if (mode === '' && since > SURE) {
          mode = 'out'
          race.self = self
          over.querySelector('span').textContent = `${nth(rule.placeOf(self))} of ${n}`
          over.hidden = false
          root.classList.add('is-out')
          pack.survival.down()
          // The last two: the race is over with it.
          if (!rule.end) ahead()
        } else if (mode === 'out' && since > WATCH && bar) watch()
      }
      if (mode === 'watch' && rule.outAt(race.me) && tick - rule.outAt(race.me) > WATCH) follow(0)
      if (tick < next && tick > next - 40) return
      next = tick + 14

      for (let i = 0; i < n; i++) {
        const at = rule.outAt(i)
        if (outs[i] || !at || tick - at < SURE) continue
        outs[i] = true
        left--
        pips[i].classList.add('out')
        if (left === 2) {
          pack.call?.('Final two', 'gold', tick / HZ)
          pack.survival.two()
        } else if (left === 1) {
          const best = driving(tick)[0]
          pack.call?.(
            best === self && !race.watch ? 'You win' : name(best) + ' wins',
            'gold',
            tick / HZ,
          )
        } else if (i !== self || race.watch) pack.call?.(name(i) + ' is out', '', tick / HZ)
      }
      wrap.classList.toggle('two', left === 2)
      // Who would be out if the lap ended now.
      let lead = 0
      let last = -1
      for (let i = 0; i < n; i++) {
        if (rule.outAt(i)) continue
        if (cars[i].progress > cars[lead].progress || rule.outAt(lead)) lead = i
        if (last < 0 || cars[i].progress < cars[last].progress) last = i
      }
      if (last !== held) {
        held = last
        heldAt = tick
      }
      if (danger >= 0 && !rule.outAt(danger) && tick - heldAt < 0.35 * HZ && tick >= heldAt)
        last = danger
      const lap = cars[lead].lap + 1
      const free = lap < rule.lap
      mark(rule.end || free || countdown > 0 ? -1 : last)
      text(
        who,
        rule.end
          ? ''
          : free
            ? `First one out on lap ${rule.lap}`
            : last === self && !race.watch
              ? 'You are last'
              : `Last: ${name(last)}`,
      )
      // The road closes when the leader starts the next lap.
      const k = rule.stepAt(tick)
      const since = k ? tick - rule.closedAt(k) : ALL + 1
      const rolls = since <= ALL
      const { length } = race.track
      const s = cars[lead].progress / length
      const rest = (1 - (s - Math.floor(s))) * length
      const soon = rest / Math.max(4, cars[lead].speed)
      const more = k < rule.plan.steps && !rule.end
      const near = !rolls && more && soon < 9.5 && tick > HZ * 4
      text(when, rolls ? 'Road closes' : near ? `Road closes in ${Math.ceil(soon)}` : '')
      if (rolls !== closing) road.classList.toggle('now', (closing = rolls))
      road.classList.toggle('near', near || rolls)
    },
  }
}
