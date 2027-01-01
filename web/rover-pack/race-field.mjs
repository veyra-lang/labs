// A long solo race keeps its original result indices and time precision.
// The finish highlights and the paged classification never clone the race.
import { avatar } from './avatar.mjs'
import { esc } from './hud.mjs'

export function highlights(results, me) {
  return results.filter(r => r.place <= 3 || r.index === me)
}

export function resultPage(total, capacity, selected) {
  const limit = Math.max(1, Math.floor(capacity))
  const pages = Math.max(1, Math.ceil(total / limit))
  // Spread spare rows across the pages, including the very last one.
  const last = pages - 1
  const page = Math.max(0, Math.min(last, Math.ceil(((selected + 1) * pages) / total) - 1))
  const start = Math.floor((page * total) / pages)
  const end = Math.floor(((page + 1) * total) / pages)
  return { start, end, page, size: end - start, last }
}

export function resultTime(row, leader, time, gaps) {
  if (row.out) return 'Out, lap ' + row.out
  if (row.pending) return 'Racing'
  if (!row.finished) return 'DNF'
  if (!gaps || !leader || row === leader) return time(row.finished)
  return '+' + time(Math.max(0, row.finished - leader.finished))
}

function rows(host, race, list, gaps, pack = null) {
  const first = race.results.find(r => r.finished)
  return list
    .map(r => {
      const p = race.players[r.index]
      const mine = r.index === race.me
      const plate = p.loadout.plate
      const extra = !pack
        ? ''
        : race.laps > 1
          ? r.bestLap
            ? host.time(r.bestLap)
            : '—'
          : esc(pack.kindName(pack.kindOf(p.loadout)))
      const name = `<strong>${avatar({ ...p, mine })}${esc(p.name)}</strong>`
      const time = resultTime(r, first, host.time, gaps)
      const notes = pack
        ? `<small>${plate ? '#' + esc(plate) : ''}</small>
         <span class="race-detail">${extra}</span>`
        : `<small>${mine ? 'You' : ''}</small>`
      return `<li class="${mine ? 'mine' : ''}" data-driver="${r.index}" value="${r.place}" style="--paint:${host.paint[p.loadout.skin] ?? '#eee'}">
      <b>${r.place}</b><i></i>${name}${notes}<em>${time}</em></li>`
    })
    .join('')
}

/** Show the entire field with a fixed number of rows that actually fit.
 * A slider jumps through the field. Resizing keeps the chosen driver in view. */
export function showResults(host, race, pack) {
  if (!race?.results || host.screen() !== 'award' || host.ui.querySelector('dialog[open]')) return
  const { results, me } = race
  const n = results.length
  const mine = results.findIndex(r => r.index === me)
  const own = results[mine]
  if (!own) return
  const dialog = document.createElement('dialog')
  dialog.className = 'race-sheet'
  dialog.setAttribute('aria-label', 'Race results')
  dialog.innerHTML = `<header>
    <h2>Results <small></small></h2>
    <button data-jump="first">${host.icon('flag')}Top</button>
    <button data-jump="mine">You <b>${own.place}</b></button>
    <button data-jump="close" aria-label="Close results"><svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M5 5L19 19M5 19L19 5" fill="none" stroke="currentColor" stroke-width="3"/></svg></button>
    </header>
    <div class="race-labels"><span>Pos</span><span>Driver</span>
      <span class="race-detail">${race.laps > 1 ? 'Best lap' : 'Rover'}</span>
      <button data-jump="time" aria-label="Switch between total time and gap to leader"><span>Time</span><i>⇄</i></button>
    </div>
    <div class="race-page"><ol class="finish"></ol></div>
    <footer>
      <button data-jump="prev" aria-label="Previous results">${host.icon('back')}</button>
      <input type="range" aria-label="Results page" min="0" step="1">
      <output aria-live="polite"></output>
      <button data-jump="next" aria-label="Next results">${host.icon('arrow')}</button>
    </footer>`
  const $ = query => dialog.querySelector(query)
  const control = key => $(`[data-jump="${key}"]`)
  const list = $('.finish'),
    stage = $('.race-page'),
    slider = $('input'),
    label = $('output')
  let focus = mine,
    size = 0,
    gaps = false,
    page
  let drawn
  const draw = () => {
    page = resultPage(n, size, focus)
    const block = results.slice(page.start, page.end)
    const key = [
      gaps,
      page.start,
      ...block.flatMap(r => [r.index, r.finished, r.pending, r.bestLap]),
    ].join('/')
    const waiting = race.replay?.pending
    $('h2 small').textContent = waiting ? waiting + ' racing' : n + ' rovers'
    if (key === drawn) return
    drawn = key
    const range = page.start + 1 + '–' + page.end
    label.textContent = range
    list.style.gridTemplateRows = 'repeat(' + page.size + ',minmax(0,1fr))'
    list.start = page.start + 1
    list.innerHTML = rows(host, race, block, gaps, pack)
    slider.max = page.last
    slider.value = page.page
    slider.setAttribute('aria-valuetext', range + ' of ' + n)
    control('prev').disabled = !page.page
    control('next').disabled = page.page === page.last
    control('first').setAttribute('aria-pressed', String(!page.page))
    control('mine').setAttribute('aria-pressed', String(mine >= page.start && mine < page.end))
    control('time').firstElementChild.textContent = gaps ? 'Gap' : 'Time'
  }
  const fit = () => {
    const height = stage.clientHeight
    const count = Math.min(14, Math.max(1, Math.floor(height / (height < 240 ? 32 : 42))))
    if (size === count) return
    size = count
    draw()
  }
  const move = at => {
    focus = Math.min(n - 1, Math.max(0, at))
    draw()
  }
  slider.oninput = () => move(Math.floor((Number(slider.value) * n) / (page.last + 1)))
  dialog.onclick = event => {
    event.stopPropagation()
    switch (event.target.closest('button')?.dataset.jump) {
      case 'first':
        return move(0)
      case 'mine':
        return move(mine)
      case 'prev':
        return move(page.start - 1)
      case 'next':
        return move(page.end)
      case 'time':
        gaps = !gaps
        return draw()
      case 'close':
        dialog.close()
    }
  }
  dialog.onkeydown = event => {
    event.stopPropagation()
    if (event.target === slider) return
    switch (event.key) {
      case 'Home':
        move(0)
        break
      case 'End':
        move(n - 1)
        break
      case 'PageUp':
      case 'ArrowLeft':
        move(page.start - 1)
        break
      case 'PageDown':
      case 'ArrowRight':
        move(page.end)
        break
      default:
        return
    }
    event.preventDefault()
  }
  const resize = new ResizeObserver(fit)
  const replay = race.replay
  const summary = replay?.onResults
  const update = () => {
    summary?.()
    if (dialog.open) draw()
  }
  if (replay?.pending) replay.onResults = update
  dialog.onclose = () => {
    if (replay?.onResults === update) replay.onResults = summary
    resize.disconnect()
    dialog.remove()
  }
  host.ui.append(dialog)
  dialog.showModal()
  fit()
  resize.observe(stage)
  control('close').focus({ preventScroll: true })
}

export function longFinish(host, race) {
  const list = highlights(race.results, race.me)
  if (race.replay?.pending) {
    race.replay.onResults = () => {
      if (host.race() !== race || host.screen() !== 'award') return
      const node = host.ui.querySelector('.race-open > span')
      if (node)
        node.textContent = race.replay.pending ? race.replay.pending + ' racing' : 'Standings'
      // The driver has finished, so only podium rovers still racing can change.
      if (!list.some(r => r.pending)) return
      const top = host.ui.querySelector('.race-highlights')
      if (top) top.innerHTML = rows(host, race, highlights(race.results, race.me), true)
    }
  }
  return `<button data-act="race-results" class="race-open" aria-haspopup="dialog">
    <span>${race.replay?.pending ? race.replay.pending + ' racing' : 'Standings'}</span><b>All ${race.results.length} ${host.icon('arrow')}</b>
    </button><ol class="finish race-highlights">${rows(host, race, list, true)}</ol>`
}
