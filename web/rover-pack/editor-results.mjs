// A community leaderboard owns its rows. No indices into the last open
// Time Attack, no invitation to chase a ghost on a different road.
import { driverRow } from './roster.mjs'
import { esc } from './hud.mjs'
import { watchButton } from './replay/record.mjs'

const safeTag = tag => typeof tag === 'string' && /^[A-Z2-9]{4,16}$/.test(tag)
const PAGE = 20
export function standings(host, pack, net, active) {
  const panel = () => host.ui.querySelector('#built-board')
  const at = (state, node) => node?.isConnected && host.screen() === 'built' && state === active()
  function row(driver, first) {
    const mine = driver.tag && driver.tag === net.me?.tag
    const name = esc(driver.name ?? 'Driver')
    const time = host.time(driver.time)
    const number = Number(driver.rank)
    const model = driver.kind && pack.kindName(driver.kind)
    const gap =
      first && number > 1
        ? driver.time - first < 0.0005
          ? 'Tied'
          : '+' + (driver.time - first).toFixed(3)
        : ''
    const detail = [mine ? 'You' : '', gap].filter(Boolean).join(' · ')
    const profile = safeTag(driver.tag)
      ? `data-act="card:${driver.tag}" data-name="${name}" data-skin="${Number(driver.skin) || 0}"`
      : 'disabled'
    return `<li class="posted-row${mine ? ' mine' : ''}">
      <button type="button" class="posted-driver" ${profile} aria-label="${name}, place ${number}, ${time}">
         <b>${number}</b>${driverRow(driver, '', model)}
         <time>${time}${detail ? `<span class="cm-record-diff">${esc(detail)}</span>` : ''}</time>
      </button>
      ${watchButton(driver.ghost, driver.name)}
    </li>`
  }
  const retry = `<button type="button" class="posted-more" data-act="posted-load">Retry</button>`
  function render(state, node) {
    const board = state.board
    if (!board) return
    const { rows, total, me } = board
    const first = rows[0]?.rank === 1 ? rows[0].time : 0
    const extra = me && !rows.some(driver => me.id === driver.id)
    const top = node.scrollTop || state.restoreScroll || 0
    node.innerHTML = rows.length
      ? `<ol>${rows.map(driver => row(driver, first)).join('')}${extra ? row(me, first) : ''}</ol>
       ${total > rows.length ? `<button type="button" class="posted-more" data-act="posted-load">More · ${total - rows.length}</button>` : ''}`
      : '<p>No times yet. Set the first record.</p>'
    node.scrollTop = top
    pack.roster?.mount(node)
    state.restoreScroll = 0
    const count = host.ui.querySelector('.posted-count')
    if (count) count.textContent = String(total)
  }
  async function load(state, id, more = false) {
    const node = panel()
    if (!node || state.loading) return
    if (!more)
      node.addEventListener(
        'scroll',
        () => {
          state.restoreScroll = node.scrollTop
        },
        { passive: true },
      )
    if (!more && state.board) {
      render(state, node)
      return
    }
    const previous = more ? state.board : null
    const busy = node.querySelector('.posted-more')
    if (busy) busy.disabled = true
    state.loading = true
    const result = await net.ask('board', null, {
      track: id,
      kind: 'lap',
      limit: PAGE,
      offset: previous?.rows.length ?? 0,
    })
    state.loading = false
    if (!at(state, node)) return
    if (!result || !Array.isArray(result.rows)) {
      if (!state.board) node.innerHTML = '<p>Reconnect to see lap times.</p>' + retry
      else if (busy) {
        busy.disabled = false
        busy.textContent = 'Retry'
      }
      return
    }
    if (previous) {
      // Keep a driver only once if a new time changed the page boundary.
      const rows = new Map(previous.rows.map(r => [r.id, r]))
      for (const r of result.rows) rows.set(r.id, r)
      result.rows = [...rows.values()].sort((a, b) => a.rank - b.rank)
    }
    state.board = result
    render(state, node)
  }
  function medals(show) {
    const node = panel()
    if (!node) return
    const sheet = host.ui.querySelector('#built-ladder')
    const toggle = host.ui.querySelector('[data-act=posted-medals]')
    const label = host.ui.querySelector('.posted-subhead')
    node.hidden = show
    sheet.hidden = !show
    toggle.textContent = show ? 'Lap times' : 'Medals'
    toggle.setAttribute('aria-pressed', String(show))
    label.querySelector('b').textContent = show ? 'Medals' : 'Lap times'
    label.querySelector('.posted-count').hidden = show
  }
  pack.acts['posted-load'] = () => {
    const state = active()
    if (state?.publicId) void load(state, state.publicId, true)
  }
  pack.acts['posted-medals'] = () => medals(!panel()?.hidden)
  return { load }
}
