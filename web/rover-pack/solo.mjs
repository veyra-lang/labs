// A tap on Solo race always takes the player straight to a local grid.
// Setup edits the same race. It never waits on the server or changes a trial.
import { CLOSING, pick, skyFor } from './calendar.mjs'
import { FIRST_GP, maxLaps } from './course/catalog.mjs'
import { esc } from './hud.mjs'
import { money } from './decals.mjs'
import { balance } from './wallet.mjs'
import { soloRange } from './earnings.mjs'
import { DEFAULT_SOLO } from './driver.mjs'
import { gripSwitch } from './touch.mjs'
import { MAX_ROVERS } from './sim/rover.mjs'

const MODES = {
  classic: 'Classic',
  endless: 'Endless turbo',
  nobrake: 'No brakes',
  survival: 'Survival',
}
const valid = (n, low, high, usual) => (Number.isInteger(n) && n >= low && n <= high ? n : usual)
const range = (n, first = 1) => Array.from({ length: n }, (_, i) => i + first)
const number = n => String(n).padStart(2, '0')
const size = (n, unit) => n + ' ' + unit + (n === 1 ? '' : 's')

export function soloOptions(raw, list) {
  const track = valid(raw?.track, 0, list.length - 1, 0)
  const rule = Object.hasOwn(MODES, raw?.rule) ? raw.rule : 'classic'
  return {
    track,
    count: valid(raw?.count, 2, MAX_ROVERS, DEFAULT_SOLO),
    laps: Math.min(maxLaps(track), valid(raw?.laps, 0, 9, 0)),
    skill: valid(raw?.skill, 0, 3, 3),
    rule: rule === 'survival' && !CLOSING[track] ? 'classic' : rule,
  }
}

export function soloPlan(options, track, rivals, random = Math.random) {
  const last = options.rule === 'survival' && !!CLOSING[track.id]
  const rule = last
    ? 'survival'
    : ['endless', 'nobrake'].includes(options.rule)
      ? options.rule
      : null
  return {
    mode: 'bots',
    track: track.id,
    count: last ? 6 : options.count,
    laps: last
      ? CLOSING[track.id]
      : Math.min(
          maxLaps(track.id),
          options.laps || (track.id >= FIRST_GP ? track.laps : Math.max(2, track.laps)),
        ),
    rule,
    skill: options.skill === 3 ? Math.max(0, Math.min(2, Math.round(rivals))) : options.skill,
    seed: 1 + Math.floor(random() * 1e9),
    turbo: true,
    items: { cells: true, nuts: true },
    sky: track.id >= FIRST_GP ? null : skyFor(track.region, random),
    note: rule ? MODES[rule] : '',
  }
}

export function solo(host, pack, choose) {
  const { profile, acts, save } = pack
  const { list, ui, icon } = host
  const options = (profile.solo = soloOptions(profile.solo, list))
  const recent = []
  let current = null
  let next = null
  let setup = null
  const make = id => soloPlan(options, list[id], profile.rivals)
  const planned = () => (current ??= make(options.track))
  const remember = plan => {
    options.track = plan.track
    if (options.rule === 'survival' && !CLOSING[plan.track]) options.rule = 'classic'
    save()
  }
  async function race(plan) {
    if (host.screen() === 'loading') return
    if (plan.count > 6 && !pack.physics.ready) {
      const where = host.screen()
      await pack.fuel()
      if (host.screen() !== where) return
      if (!pack.physics.ready) {
        host.notice('Large races need the full game. Reconnect or choose up to 6 rovers.', 4500)
        return
      }
    }
    remember(plan)
    recent.unshift(plan.track)
    recent.splice(12)
    current = next = setup = null
    pack.plans.bots = () => plan
    await host.start('bots')
  }
  function following() {
    if (!next) {
      const tracks = options.rule === 'survival' ? list.filter(t => CLOSING[t.id]) : list
      const fresh = tracks.filter(t => !recent.includes(t.id))
      const other = tracks.filter(t => t.id !== options.track)
      next = make(pick(fresh.length ? fresh : other.length ? other : tracks, Math.random).id)
    }
    return next
  }

  function field(key, label, values, active, fixed = false) {
    return `<label class="solo-field"><span>${label}</span>
      <select aria-label="${label}" data-solo="${key}" ${fixed ? 'disabled' : ''}>
      ${values
        .map(
          ([id, name]) =>
            `<option value="${id}" ${id === active ? 'selected' : ''}>${name}</option>`,
        )
        .join('')}
      </select></label>`
  }

  function prize(plan) {
    const [minimum, win] = soloRange(plan)
    return `Finish ${money(minimum, 'gain')} · Win ${money(win, 'gain')}`
  }
  function draw() {
    const plan = setup.plan
    const { count, laps, rule } = plan
    const t = host.circuit(plan.track)
    const weather = pack.weather.of(plan, t)
    const counts = Array(host.surfaces.length).fill(0)
    for (const n of t.nodes) counts[n.surface] = (counts[n.surface] || 0) + 1
    const surface = counts
      .map((n, i) => ({ n, label: host.surfaces[i] }))
      .filter(o => o.label && o.n > t.nodes.length * 0.08)
      .sort((a, b) => b.n - a.n)
      .slice(0, 2)
      .map(o => o.label)
      .join(' / ')
    const fixed = rule === 'survival'
    const rules = Object.entries(MODES).filter(([id]) => id !== 'survival' || CLOSING[t.id])
    const keys = pack.touch.handheld && host.settings().touch
    const html = `<header class="top">
        <button class="return" data-act="home">${icon('back')}Home</button>
        ${balance(host.profile().credits)}
      </header>
      <main class="race-plan">
        <section class="course-poster clickable" aria-label="Circuit preview">
          <img src="${host.asset(host.shot(t.id))}" draggable="false" alt="">
          <div class="course-strip">
            <b>${number(t.id + 1)} <small>/ ${list.length}</small></b>
            <div class="circuit-buttons"><button type="button" data-act="solo-random">${icon('rematch')} Random</button><button type="button" data-act="solo-pick">All circuits</button></div>
          </div>
          <div class="road-picker">
            <button data-act="solo-step:-1" aria-label="Previous circuit">${icon('back')}</button>
            ${host.map(t, true)}
            <button data-act="solo-step:1" aria-label="Next circuit">${icon('arrow')}</button>
          </div>
          <div class="poster-caption" aria-live="polite">
            <span>${esc(host.islands[t.region])} · ${Math.round(t.length)} m${surface ? ' · ' + esc(surface) : ''}</span>
            <h1>${esc(t.name)}</h1>
          </div>
        </section>
        <section class="solo-grid scroll">
          <div class="solo-forecast">${pack.weather.icon(weather.main)}<span>${esc(weather.text)}</span></div>
          <div class="solo-field bot-count">
            <label for="solo-bot-total">Bots</label>
            <input type="range" data-bot-range min="1" max="${MAX_ROVERS - 1}" value="${count - 1}" aria-label="Bots" ${fixed ? 'disabled' : ''}>
            <input id="solo-bot-total" data-solo="count" type="number" inputmode="numeric" enterkeyhint="done" min="1" max="${MAX_ROVERS - 1}" value="${count - 1}" ${fixed ? 'disabled' : ''}>
            ${fixed ? '' : `<button data-act="bot-max" aria-label="Maximum, ${MAX_ROVERS - 1} bots">Max</button>`}
          </div>
          ${field('laps', 'Laps', fixed ? [[laps, laps]] : [[0, 'Auto · ' + plan.laps], ...range(maxLaps(t.id)).map(n => [n, n])], fixed ? laps : setup.laps, fixed)}
          ${field(
            'skill',
            'Difficulty',
            [
              [3, 'Auto'],
              [0, 'Easy'],
              [1, 'Normal'],
              [2, 'Hard'],
            ],
            setup.skill,
          )}
          ${field('rule', 'Race type', rules, rule || 'classic')}
          ${keys ? gripSwitch(profile.touch.stick) : ''}
          <div class="solo-prize">${icon('cup')} <span>${prize(plan)}</span></div>
        </section>
      </main>
      <footer class="solo-footer"><span><b class="setup-model">${esc(pack.garage.name)}</b><small data-race-size>${size(count, 'rover')} · ${size(laps, 'lap')}</small></span><button class="action" data-act="solo-go" data-first>Start race${icon('arrow')}</button></footer>`
    const old = ui.querySelector('.solo-grid')
    const scroll = old?.scrollTop ?? 0
    const focus = document.activeElement?.dataset
    const key = focus?.solo,
      act = focus?.act
    host.menu(html, 'solo', host.shot(t.id))
    const panel = ui.querySelector('.solo-grid')
    panel.scrollTop = scroll
    if (old && (key || act)) {
      const selector = key ? `[data-solo="${key}"]` : `[data-act="${act}"]`
      ui.querySelector(selector)?.focus({ preventScroll: true })
    }
    const input = panel.querySelector('#solo-bot-total')
    const slider = panel.querySelector('[data-bot-range]')
    const update = (v, commit, fromInput = false) => {
      if (fixed || !setup || !panel.isConnected) return
      const n = Math.min(MAX_ROVERS - 1, Math.max(1, Math.round(Number(v) || setup.count - 1)))
      if (commit || !fromInput) input.value = n
      slider.value = n
      slider.style.setProperty('--amount', ((n - 1) / (MAX_ROVERS - 2)) * 100 + '%')
      const button = panel.querySelector('[data-act="bot-max"]')
      if (button) button.setAttribute('aria-pressed', n === MAX_ROVERS - 1)
      if (!fromInput || v !== '') {
        setup.plan.count = setup.count = n + 1
        panel.querySelector('.solo-prize span').innerHTML = prize(setup.plan)
        ui.querySelector('[data-race-size]').textContent =
          size(n + 1, 'rover') + ' · ' + size(laps, 'lap')
      }
      if (commit) {
        options.count = setup.count
        profile.seen.botCount = true
        current = setup.plan
        next = null
        save()
      }
    }
    if (!fixed) {
      update(count - 1, false)
      slider.oninput = () => update(slider.value, false)
      slider.onchange = () => update(slider.value, true)
      input.oninput = () => update(input.value, false, true)
      input.onchange = () => update(input.value, true, true)
      input.onfocus = () => input.select()
      input.onkeydown = e => {
        if (e.key === 'Enter') {
          e.preventDefault()
          input.blur()
        }
      }
      acts['bot-max'] = () => update(MAX_ROVERS - 1, true)
    }
    panel.addEventListener('change', e => {
      const { solo: key } = e.target.dataset
      if (!['laps', 'rule', 'skill'].includes(key)) return
      setup[key] = key === 'rule' ? e.target.value : +e.target.value
      change(t.id)
    })
    const poster = ui.querySelector('.course-poster')
    let gesture
    poster.onpointerdown = e => {
      if (!e.isPrimary || e.button !== 0 || e.target.closest('button')) return
      poster.setPointerCapture(e.pointerId)
      gesture = { id: e.pointerId, x: e.clientX, y: e.clientY }
    }
    poster.onpointerup = e => {
      if (gesture?.id !== e.pointerId) return
      const dx = gesture.x - e.clientX
      const dy = gesture.y - e.clientY
      if (Math.abs(dx) > Math.max(36, Math.abs(dy) * 1.4)) step(Math.sign(dx))
    }
    poster.onlostpointercapture = () => {
      gesture = null
    }
  }
  function change(track) {
    const previous = setup.plan
    const settings = soloOptions({ ...setup, track }, list)
    const plan = soloPlan(settings, list[track], profile.rivals)
    if (previous.track === track) {
      plan.sky = previous.sky
      plan.seed = previous.seed
      if (previous.laps === plan.laps) plan.weather = previous.weather
    }
    setup = { ...settings, plan }
    // Home and the button in the wallet must start the circuit just chosen.
    Object.assign(options, settings)
    current = plan
    next = null
    save()
    draw()
  }
  function step(by) {
    const at = (setup.track + by + list.length) % list.length
    change(at)
    if (!host.settings().reduced)
      ui.querySelector('.road-picker .course').animate?.(
        [
          { transform: 'translateX(' + by * 24 + 'px)', opacity: 0.25 },
          { transform: 'none', opacity: 1 },
        ],
        { duration: 180, easing: 'ease-out' },
      )
  }
  const open = (plan = planned()) => {
    setup = { ...options, track: plan.track, plan }
    draw()
  }
  acts['race-setup'] = () => open()
  acts['solo-step'] = by => step(+by)
  acts['solo-random'] = () => {
    const tracks = list.filter(
      t => t.id !== setup.track && (setup.rule !== 'survival' || CLOSING[t.id]),
    )
    if (tracks.length) change(pick(tracks, Math.random).id)
  }
  acts['solo-pick'] = () =>
    choose.show({
      title: 'Choose circuit',
      label: 'Solo race',
      now: setup.track,
      pick: change,
      back: draw,
    })
  acts['solo-go'] = () => {
    if (!setup || host.screen() !== 'solo') return
    const { plan, ...settings } = setup
    Object.assign(options, settings)
    return race(plan)
  }
  acts['race-now'] = () => race(planned())
  acts['next-race'] = () => race(following())
  acts['next-pick'] = () => {
    host.leaveRace()
    open(following())
  }
  pack.exits.bots = () => pack.home()
  return {
    home() {
      const plan = planned()
      return { ...list[plan.track], count: plan.count, rule: plan.rule, note: plan.note }
    },
    open,
    following,
    against(id) {
      return race(list[id] ? make(id) : planned())
    },
  }
}
