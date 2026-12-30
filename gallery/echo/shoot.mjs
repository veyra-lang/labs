// The night shoot and the daily rushes. Every frame that leaves the camera
// counts, also the frames of a take that is thrown away.
import { instantiate } from '../../src/index.mjs'
import { rehearse } from './director.mjs'
import { runFrame, runMode } from '../run.mjs'
import { passport } from '../passport.mjs'
import { tones } from '../tones.mjs'

export const dailyScenes = [2, 4, 6]
export const shootMarks = [3, 6, 10]
export const openingFilm = 12 * 60
export const sceneSeed = (seed, i) => ((seed ^ ((i + 1) * 104729)) & 0x3fffffff) >>> 0
export const sceneHard = i => Math.min(8, 1 + Math.floor(i * 0.8))
// New film for a scene, from the frames the rehearsal used.
export const stockFor = (par, i) => Math.round(par * (0.8 + 0.9 * 0.86 ** i) + 30)
export const rushesMarks = par => [2.3, 1.65, 1.3].map(k => Math.ceil((par * k) / 60))

export function nightShoot(app) {
  const mode = runMode()
  if (!mode) return null
  const { e, get } = app,
    daily = mode === 'daily'
  const run = runFrame(app, {
    mode,
    low: daily,
    words: n =>
      daily ? n + ' seconds of film' : n + (n === 1 ? ' scene' : ' scenes') + ' printed',
    mark: n => (daily ? n + ' s' : n + ' scenes'),
    marks: shootMarks,
    retry: () => shoot.start(),
  })
  const stage = instantiate(app.vm.module)
  const par = i =>
    rehearse(stage, () =>
      stage.exports.castScene(sceneSeed(run.seed, i), daily ? dailyScenes[i] : sceneHard(i)),
    )
  if (daily) run.marks = rushesMarks(dailyScenes.reduce((n, _, i) => n + par(i), 0))
  const box = document.createElement('div')
  box.id = 'stock'
  box.innerHTML = '<small></small><b></b><i><s></s></i><em></em>'
  app.extra.append(box)
  const [label, number, bar, gain] = box.children
  let index = 0,
    used = 0,
    film = 0,
    full = 1,
    over = false,
    wait = 0,
    warned = 0
  const show = n => (n / 60).toFixed(1)
  function flash(text) {
    gain.textContent = text
    gain.classList.remove('go')
    void gain.offsetWidth
    gain.classList.add('go')
  }
  const shoot = {
    daily,
    run,
    open: () => {},
    get over() {
      return over
    },
    get between() {
      return wait > 0
    },
    get heading() {
      return daily ? 'Scene ' + (index + 1) + ' of ' + dailyScenes.length : 'Scene ' + (index + 1)
    },
    cast: () =>
      e.castScene(sceneSeed(run.seed, index), daily ? dailyScenes[index] : sceneHard(index)),
    start() {
      run.cancel()
      index = used = wait = warned = 0
      over = false
      film = openingFilm + stockFor(par(0), 0)
      full = film
      gain.classList.remove('go')
      shoot.open()
    },
    // One frame has run through the camera.
    frame() {
      if (over) return
      used++
      if (daily) return
      film--
      if (film < 600 && Math.ceil(film / 60) !== warned) {
        warned = Math.ceil(film / 60)
        tones.note(760, { dur: 0.05, gain: 0.08, wet: 0.2 })
      }
      if (film > 0) return
      over = true
      tones.noise({ dur: 0.8, gain: 0.2, from: 3000, to: 200, q: 0.4 })
      run.finish(index, { wait: 900, note: 'The last reel ran out.' })
    },
    printed() {
      tones.chain(index + 2, { root: 60, after: 0.2 })
      if (index === 3) passport.report('echo', 'feat', { id: 'fourscenes' })
      if (daily && index === dailyScenes.length - 1) {
        over = true
        run.finish(Math.ceil(used / 60), {
          wait: 1700,
          note: 'The rehearsal used ' + Math.round(run.marks[2] / 1.3) + ' s.',
        })
        return
      }
      wait = 1.5
    },
    next() {
      if (over) {
        run.reopen()
        return
      }
      wait = 0
      index++
      if (!daily) {
        const more = stockFor(par(index), index)
        film += more
        full = Math.max(full, film)
        flash('+' + show(more) + ' s')
      }
      shoot.open()
    },
    tick(dt) {
      if (wait > 0 && (wait -= dt) <= 0) shoot.next()
      label.textContent = daily ? 'Film used' : 'Film left'
      const text = show(daily ? used : Math.max(0, film)) + ' s'
      if (number.textContent !== text) {
        number.textContent = text
        const part = daily ? used / (run.marks[0] * 60) : film / full
        bar.firstElementChild.style.transform = 'scaleX(' + Math.max(0, Math.min(1, part)) + ')'
        box.classList.toggle('low', !daily && film < 600)
      }
    },
  }
  return shoot
}
