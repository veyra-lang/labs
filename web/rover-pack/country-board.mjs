import { countryName, flag, flagButton } from './country.mjs'
import { esc } from './hud.mjs'

export function countryBoard({ rows, total }, scope, me, icon) {
  const community = scope === 'community'
  const records = n => (n === 1 ? '1 record' : n.toLocaleString() + ' records')
  const leading = rows[0]?.crowns || 1
  const choose = (key, text) => `<button type="button" class="rk-btn"
    data-act="table-maps:${key}" aria-pressed="${scope === key}">${text}</button>`
  const entries = rows
    .map(r => {
      const mine = r.country === me?.country
      const name = esc(countryName(r.country))
      const detail = r.wins < r.crowns ? ' · ' + records(r.wins) : ''
      return `<li class="${mine ? 'my-country' : ''}" data-country-rank="${r.rank}">
      <button type="button" class="rk-btn country-row" data-act="card:${esc(r.tag)}"
        data-name="${esc(r.name)}" aria-label="${name}, ${records(r.crowns)}. Top driver ${esc(r.name)}">
        <b class="country-place">${r.rank}</b>${flag(r.country)}
        <span class="country-who"><strong dir="auto">${name}</strong>
          <small><bdi>${esc(r.name)}</bdi>${detail}</small></span>
        <b class="country-count">${r.crowns}${icon('cup')}</b>
        <i aria-hidden="true" style="--share:${((100 * r.crowns) / leading).toFixed(3)}%"></i>
      </button></li>`
    })
    .join('')
  const empty = `<section class="country-empty">${icon('cup')}<h3>No flags on the board yet</h3>
    <p>Choose a flag, then set a world record.</p>
    ${community ? '' : '<button type="button" class="rk-btn rk-race" data-act="circuits">Time attack' + icon('arrow') + '</button>'}
  </section>`
  return `<div class="rk-stage country-board">
    <div class="rk-tools"><div class="rk-toggle" role="group" aria-label="Circuit type">
      ${choose('official', 'Official')}${choose('community', 'Community')}
    </div>${flagButton(me, true)}</div>
    <div class="rk-scroll scroll">
      <section class="country-intro">
        <div><h2>World records</h2>
        <p>One fastest lap per circuit. ${community ? 'At least two verified drivers per circuit.' : 'Each record keeps the flag it was set with.'}</p></div>
        <div class="country-volume">${icon('cup')}<b>${total}</b><span>${total === 1 ? 'record' : 'records'}</span></div>
      </section>
      ${rows.length ? `<div class="country-head"><span>#</span><span>Country · Top driver</span><span>Records</span></div><ol>${entries}</ol>` : empty}
    </div></div>`
}
