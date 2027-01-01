// Compact SVGs use the actual centerline supplied by the server. No course
// builds, image uploads, or additional plan requests for the grid.
import { esc } from '../hud.mjs'
import { avatar } from '../avatar.mjs'
import { PLACES, SKIES } from '../editor-sketch.mjs'
import { coordinates } from './shape.mjs'
import { driverTag } from './meta.mjs'

const path = (d, fill = 'none') =>
  `<svg viewBox="0 0 24 24" fill="${fill}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`
export const glyph = {
  save: path('M12 2l3.1 6.2 6.9 1-5 4.9 1.2 7-6.2-3.3-6.2 3.3 1.2-7-5-4.9 6.9-1Z'),
  heart: path('M12 21C6 16 2 13 2 8a5 5 0 0 1 10-1 5 5 0 0 1 10 1c0 5-4 8-10 13Z'),
  flag: path('M5 22V4Q8 1 13 4t8 0v10q-3 3-8 0t-8 0'),
  tune: path('M3 7h6m4 0h8M3 17h10m4 0h4M9 4h4v6H9ZM13 14h4v6h-4Z'),
  folder: path('M3 5h7l2 3h9v12H3z'),
  race: path('M4 3v9l6 4-6 3v3m16-19v9l-6 4 6 3v3M2 3h4m12 0h4M2 21h4m12 0h4'),
  explore: path('M3 5l6-3 6 3 6-3v17l-6 3-6-3-6 3ZM9 2v17m6 3V5'),
  call: path('M2 18h4l5-12 3 12 3-6h5'),
  add: path('M12 3v18M3 12h18'),
  play: path('M7 4v16l13-8Z', 'currentColor'),
  share: path('M12 14V2m-5 5 5-5 5 5M5 11H3v10h18V11h-2'),
}

export const btn = (act, html, cls = '', attributes = '') =>
  `<button type="button" class="cm-btn ${cls}" data-act="${esc(act)}" ${attributes}>${html}</button>`
const number = n =>
  n >= 1e6
    ? (n / 1e6).toFixed(1) + 'm'
    : n >= 10000
      ? (n / 1000).toFixed(1) + 'k'
      : Number(n || 0).toLocaleString('en-US')

export function routeSVG(text) {
  const points = coordinates(text)
  if (points.length < 4) return ''
  const span = axis => Math.max(1, ...points.map(p => p[axis]))
  const rotate = span(1) > span(0) * 1.18
  const w = span(rotate ? 1 : 0),
    h = span(rotate ? 0 : 1)
  const zoom = Math.min(228 / w, 127 / h)
  const fit = (x, z) => [
    (136 + (x - w / 2) * zoom).toFixed(1),
    (87 + (z - h / 2) * zoom).toFixed(1),
  ]
  const rows = points.map(([x, z]) => (rotate ? fit(z, h - x) : fit(x, z)))
  const d = 'M' + rows.map(p => p.join(',')).join('L') + 'Z'
  const [x, y] = rows[0]
  const flag = Number(x) < 136 ? 1 : -1
  return `<svg class="cm-route" viewBox="0 0 272 164" aria-hidden="true">
    <path d="${d}" stroke="#090f16" stroke-width="18" opacity=".85"/>
    <path d="${d}" stroke="#72838e" stroke-width="11"/>
    <path d="${d}" stroke="currentColor" stroke-width="8"/>
    <g transform="translate(${x} ${y}) scale(${flag} 1)" stroke="#0b0f12" fill="#fffdf4" stroke-width="3">
      <circle r="7"/><path d="M0-4V-22h22v13H0"/><path d="M0-22h7v6H0Zm7 6h7v7H7Zm7-6h7v6h-7" fill="#0b0f12" stroke="none"/>
    </g>
  </svg>`
}

export function scene(host, row) {
  const place =
    PLACES.find(p => p.theme === row.theme) ??
    PLACES.find(p => p.region === row.region) ??
    PLACES[0]
  const weather = SKIES.find(s => s.id === row.weather)
  const caption = [
    Math.round(row.length) + ' m',
    place.name,
    weather && weather.id !== 'clear' ? weather.name : null,
  ]
    .filter(Boolean)
    .join(' · ')
  return {
    caption,
    picture: `<img loading="lazy" decoding="async" alt="" class="cm-photo" src="${esc(host.asset(host.shot(place.shot)))}">`,
    path: routeSVG(row.route),
  }
}

export function favoriteButton(id, name, saved) {
  return btn(
    'map-star:' + id,
    glyph.save,
    'cm-star',
    `aria-label="Favorite ${esc(name)}" aria-pressed="${!!saved}"`,
  )
}

export function mapCard(host, row, { local = false, editable = false, saving = true } = {}) {
  const { time } = host
  const { picture, caption, path: course } = scene(host, row)
  const author = row.by?.name
  const tag = driverTag(row.by?.tag)
  const name = esc(row.name)
  const line = author ? avatar(row.by) + `<span>${esc(author)}</span>` : ''
  const by = tag
    ? btn(
        'card:' + tag,
        line,
        'cm-author',
        `data-name="${esc(author)}" data-skin="0" aria-label="View ${esc(author)}"`,
      )
    : line
      ? `<span class="cm-author">${line}</span>`
      : ''
  const action = local ? 'built:' + row.key : 'world:' + row.id
  const times = local
    ? `<span><small>Personal best</small><b>${row.time ? time(row.time) : 'No lap yet'}</b></span>`
    : `<span><small>World best</small><b>${row.best ? time(row.best.time) : '—'}</b></span>
      <span class="cm-personal"><small>Your best</small><b>${row.time ? time(row.time) : '—'}</b></span>`
  const banner = row.call
    ? `<div class="cm-alert">${glyph.call}<span>${esc(row.call.name)} ${row.call.crown ? 'took your record' : 'passed you'}</span><b>${time(row.call.time)}</b></div>`
    : ''
  const counts = local
    ? `<span class="cm-counts">${row.savedCopy ? 'Saved copy' : row.posted ? 'Published' : 'Draft'}</span>`
    : `<span class="cm-counts"><span aria-label="${row.drives} finishes">${glyph.flag}${number(row.drives)}</span><span aria-label="${row.likes} likes" class="${row.liked ? 'cm-liked' : ''}">${glyph.heart}${number(row.likes)}</span></span>`
  const play = local ? (editable ? 'map-edit:' + row.key : action) : 'map-play:' + row.id
  const cta = editable ? 'Edit' : local ? 'Open' : row.call ? 'Race' : 'Play'
  return `<article class="cm-card" ${local ? '' : `data-map-card="${row.id}"`}>
   ${banner}
   <div class="cm-art">
    ${btn(
      action,
      `${picture}${course}
      <span class="cm-info"><b>${name}</b><span>${esc(caption)}</span></span>
      ${counts}`,
      'cm-main',
      `aria-label="Open ${name}"`,
    )}
    ${by}
    ${!local && saving ? favoriteButton(row.id, row.name, row.saved) : ''}
   </div>
   ${row.description ? `<p>${esc(row.description)}</p>` : ''}
   <div class="cm-times">${times}
     ${btn(play, cta + glyph.play, 'cm-play', `aria-label="${cta} ${name}"`)}
   </div>
  </article>`
}
