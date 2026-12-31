// Small drawings of the tires for the shelf of the garage: a wheel from the
// front, a little turned, with the tread that the model has.
const W = 30
const H = 46
// The tread between x 0..30 and y 0..46: paths in the light colour of the rubber.
const PATTERN = {
  road: 'M9 0v46M15 0v46M21 0v46',
  mud: 'M2 3l10 5M28 3l-10 5M2 14l10 5M28 14l-10 5M2 25l10 5M28 25l-10 5M2 36l10 5M28 36l-10 5',
  rain: 'M15 0v46M15 8L3 2M15 8l12-6M15 19L3 13M15 19l12-6M15 30L3 24M15 30l12-6M15 41L3 35M15 41l12-6',
  studs: '',
  cobble: 'M2 6h26M2 14h26M2 22h26M2 30h26M2 38h26M10 0v46M20 0v46',
  terrain:
    'M3 4h8M15 4h12M3 12h12M19 12h8M3 20h8M15 20h12M3 28h12M19 28h8M3 36h8M15 36h12M3 43h12M19 43h8',
  tracks: 'M0 3h30M0 9h30M0 15h30M0 21h30M0 27h30M0 33h30M0 39h30M0 45h30',
  winter:
    'M2 4l4 3 4-3 4 3 4-3 4 3 4-3M2 13l4 3 4-3 4 3 4-3 4 3 4-3M2 22l4 3 4-3 4 3 4-3 4 3 4-3M2 31l4 3 4-3 4 3 4-3 4 3 4-3M2 40l4 3 4-3 4 3 4-3 4 3 4-3',
  slick: '',
  balloon: 'M4 8q11 5 22 0M4 19q11 5 22 0M4 30q11 5 22 0M4 41q11 5 22 0',
  paddle: 'M1 8q14-9 28 0M1 23q14-9 28 0M1 38q14-9 28 0',
  spikes: '',
}
const THICK = {
  mud: 4.6,
  tracks: 3.6,
  paddle: 5,
  balloon: 2,
  terrain: 4.4,
  cobble: 1.6,
  winter: 1.7,
}
const dots = (r, colour) =>
  [6, 15, 24]
    .flatMap((x, i) => [5, 15, 25, 35, 43].map(y => [x, y + (i % 2) * 5]))
    .filter(([, y]) => y < 45)
    .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${colour}"/>`)
    .join('')

export function tread(id) {
  const wide = id === 'balloon' ? 1.22 : id === 'spikes' ? 0.72 : 1
  const w = W * wide
  const art =
    id === 'studs'
      ? dots(1.6, '#fffdf2')
      : id === 'winter'
        ? `<path d="${PATTERN.winter}" fill="none" stroke="#777c6f" stroke-width="1.7"/>${dots(1.7, '#fffdf2')}`
        : id === 'spikes'
          ? dots(2.1, '#ebff00')
          : `<path d="${PATTERN[id] ?? ''}" fill="none" stroke="#a9ad9f" stroke-width="${THICK[id] ?? 2}"/>`
  return `<svg class="tread" viewBox="-6 -2 46 50" aria-hidden="true"><g transform="translate(${(34 - w) / 2} 0) skewX(-7) scale(${wide} 1)"><rect width="30" height="46" rx="${id === 'balloon' ? 13 : id === 'tracks' ? 2 : 6}" fill="#23271f"/><clipPath id="tread-${id}"><rect width="30" height="46" rx="6"/></clipPath><g clip-path="url(#tread-${id})">${art}</g>${id === 'slick' ? '<path d="M7 6v34" stroke="#575d50" stroke-width="4" stroke-linecap="round"/>' : ''}</g></svg>`
}
