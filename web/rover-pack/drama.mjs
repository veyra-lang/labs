// The close moments: a pass on the last metres and a photo finish, shown again in slow motion.
// Called once, after the hooks in pack.mjs exist. It may add hooks and wrap old ones.
import { money } from './decals.mjs'
import { avatar } from './avatar.mjs'
import { HZ } from './race.mjs'

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';')
const smooth = t => ((t = clamp(t)), t * t * (3 - 2 * t))

export const CLOSE = {
  back: 3, // seconds before the line in which a pass counts as the last moment
  photo: 0.12, // seconds between two rovers for a photo finish
  pass: 60, // credits for a pass on the last metres
  won: 30, // more when it was for the win, or for a win by a photo finish
  lead: 1.5, // seconds shown before the line
  slow: 0.1, // slowest speed of the picture
}

/** What happened on the last metres, or null: { kind, rival, gap, at, credits, title }. */
export function moment({ results, replay, me }) {
  const mine = results?.find(r => r.index === me)
  if (!mine?.finished || results.length < 2 || !(replay?.seek || replay?.progressAt)) return null
  const end = mine.finished * HZ
  const from = Math.max(0, Math.ceil(end) - CLOSE.back * HZ)
  // Who was in front, a few seconds before the line, and when that changed.
  const ahead = new Map()
  const last = new Map()
  for (let t = from; ; t = Math.min(t + 6, Math.floor(end))) {
    const progress = replay.progressAt?.(t)
    if (!progress && !replay.seek) return null
    const cars = progress ? null : replay.seek(t).cars
    for (const r of results) {
      if (r.index === me) continue
      const front = progress
        ? progress[r.index] > progress[me]
        : cars[r.index].progress > cars[me].progress
      if (ahead.has(r.index) && ahead.get(r.index) !== front) last.set(r.index, t)
      ahead.set(r.index, front)
      if (t === from) last.delete(r.index)
    }
    if (t >= Math.floor(end)) break
  }
  const gap = r => (r.finished ? Math.abs(r.finished - mine.finished) : Infinity)
  const rivals = results.filter(r => r.index !== me)
  const passed = rivals
    .filter(r => r.place > mine.place && last.has(r.index) && gap(r) < 1.5)
    .sort((a, b) => gap(a) - gap(b))[0]
  if (passed)
    return {
      kind: 'pass',
      rival: passed.index,
      gap: gap(passed),
      at: last.get(passed.index),
      credits: CLOSE.pass + (mine.place === 1 ? CLOSE.won : 0),
      title: mine.place === 1 ? 'Won on the last metres' : 'Passed on the last metres',
    }
  const near = rivals.sort((a, b) => gap(a) - gap(b))[0]
  if (gap(near) > CLOSE.photo) return null
  const ok = near.place > mine.place
  return {
    kind: 'photo',
    rival: near.index,
    gap: gap(near),
    at: Math.floor(end),
    credits: ok && mine.place === 1 ? CLOSE.won : 0,
    title: ok ? 'Photo finish' : 'Beaten at the line',
  }
}

/** The cut: where it starts and ends, and how fast the picture runs at each tick. */
export function cut(close, mine, rival, length) {
  const line = mine.finished * HZ
  const other = rival.finished && close.gap < 0.6 ? rival.finished * HZ : line
  const first = Math.min(line, other)
  const second = Math.max(line, other)
  const from = Math.max(0, Math.min(first - CLOSE.lead * HZ, Math.max(close.at - 40, first - 320)))
  const to = Math.min(length, second + 34)
  const speed = t => {
    const away = t < first ? (first - t) / 60 : t > second ? (t - second) / 60 : 0
    // Between two rovers that are far apart the picture runs a little faster.
    const slow = CLOSE.slow + clamp((second - first) / HZ) * 0.35
    return slow + (0.95 - slow) * smooth(away * 1.15 - 0.12)
  }
  return { from, to, speed, line: first }
}

export function drama(host, pack) {
  let reel = null

  const reward = pack.reward
  const paid = new WeakSet()
  pack.reward = (race, car, base) => {
    const result = reward(race, car, base)
    // The menus look first, because achievements count it.
    const close = race.close === undefined ? moment(race) : race.close
    race.close = close
    if (close?.credits && !paid.has(race.results) && !result.notice && !race.watch) {
      paid.add(race.results)
      result.credits += close.credits
      result.payout?.push({
        name: close.kind === 'pass' ? 'Late pass' : 'Photo finish',
        credits: close.credits,
      })
      host.credit(close.credits)
    }
    return result
  }

  const leave = () => {
    if (!reel) return
    const { race, next, done } = reel
    clearTimeout(done)
    reel = null
    removeEventListener('keydown', skip, true)
    removeEventListener('pointerdown', skip, true)
    document.documentElement.classList.remove('closing', 'crossed')
    race.cam = 0
    race.rate = 1
    host.finale.reset()
    next()
  }
  const skip = event => {
    if (event.type === 'keydown' && (event.repeat || event.metaKey || event.ctrlKey)) return
    event.preventDefault()
    event.stopPropagation()
    // The hand that braked at the line must not close the picture.
    if (!reel || performance.now() - reel.since <= 500) return
    // On touch, replacing the film at pointerdown can send its synthetic
    // click to the results below (including Leave or Next race). Discard
    // only this tap. A fresh press cancels the guard immediately.
    if (event.type === 'pointerdown') {
      // WebKit can retarget the tap to a newly visible control and report
      // zero click detail. Start the grace period at lift, even if the first
      // results frame is slow. Fresh pointer and keyboard input always wins.
      let timer
      const release = () => {
        removeEventListener('click', swallow, true)
        removeEventListener('pointerdown', release, true)
        removeEventListener('pointerup', lift, true)
        removeEventListener('pointercancel', release, true)
        removeEventListener('keydown', release, true)
        clearTimeout(timer)
      }
      const lift = up => {
        if (up.pointerId !== event.pointerId) return
        clearTimeout(timer)
        timer = setTimeout(release, 800)
      }
      const swallow = click => {
        if (
          event.pointerType !== 'touch' &&
          (!click.detail ||
            Math.hypot(click.clientX - event.clientX, click.clientY - event.clientY) > 12)
        )
          return
        click.preventDefault()
        click.stopImmediatePropagation()
        release()
      }
      timer = setTimeout(release, 4000)
      addEventListener('click', swallow, true)
      addEventListener('pointerdown', release, true)
      addEventListener('pointerup', lift, true)
      addEventListener('pointercancel', release, true)
      addEventListener('keydown', release, true)
    }
    leave()
  }

  /** The race is over: show the last metres again, then go on to the results. */
  pack.finale = (race, next) => {
    const close = race.close
    if (!close || race.watch || host.settings().reduced) {
      host.finale.cue('finish')
      return next()
    }
    const mine = race.results.find(r => r.index === race.me)
    const rival = race.results.find(r => r.index === close.rival)
    const part = cut(close, mine, rival, race.replay.tick)
    reel = { race, next, close, ...part, since: performance.now(), rung: false }
    Object.assign(race, { from: part.from, to: part.to, at: part.from, playing: true, cam: 7 })
    race.rate = part.speed(part.from)
    const opponent = race.players[close.rival]
    const name = avatar(opponent) + esc(opponent.name)
    host.finale.show(
      'replay',
      `<div class="closing-bars" aria-hidden="true"></div>
<div class="closing-title" role="status"><b>${close.title}</b><span>${close.gap < 9 ? `${close.gap.toFixed(3)} s ${mine.place < rival.place ? 'ahead of' : 'behind'} ${name}` : `Ahead of ${name}`}</span>${close.credits ? `<em>${money(close.credits, 'gain')}</em>` : ''}</div>
<div class="closing-skip">${pack.touch?.handheld ? 'Tap to skip' : 'Any key to skip'}</div>
<div hidden><button data-act="toggle-play"></button><input id="seek"><output id="stamp"></output></div>`,
    )
    document.documentElement.classList.add('closing')
    addEventListener('keydown', skip, true)
    addEventListener('pointerdown', skip, true)
    host.finale.reset()
    host.finale.step(0, true)
  }

  pack.drama = {
    /** Called with every picture while the cut runs; tells the camera whom to look at. */
    frame() {
      if (!reel) return null
      const { race } = reel
      race.rate = reel.speed(race.at)
      if (!reel.rung && race.at >= reel.line - 1) {
        reel.rung = true
        host.finale.cue('finish')
        document.documentElement.classList.add('crossed')
      }
      if (race.at >= race.to && !reel.over) {
        reel.over = true
        reel.done = setTimeout(leave, 420)
      }
      return { rival: reel.close.rival, t: (race.at - reel.from) / (reel.to - reel.from) }
    },
    get running() {
      return !!reel
    },
  }
}
