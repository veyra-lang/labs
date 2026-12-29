const icons = {
  arrow: 'M9 5l7 7-7 7',
  back: 'M15 5l-7 7 7 7',
  close: 'M6 6l12 12M18 6 6 18',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  undo: 'M9 5 3 11l6 6M3 11h11a6 6 0 0 1 6 6v2',
  redo: 'M15 5l6 6-6 6M21 11H10a6 6 0 0 0-6 6v2',
  restart: 'M4 5v6h6M4 11a8 8 0 1 1 2.2 7.3',
  edit: 'M4 20l5-1 12-12-4-4L5 15zM13 7l4 4',
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20M4 20l1.5-1.5m13-13L20 4',
  moon: 'M19.7 14.5A8.8 8.8 0 0 1 9.5 4.3 8.3 8.3 0 1 0 19.7 14.5ZM17 3v5m-2.5-2.5h5',
  camera: 'M3 8h4l2-3h6l2 3h4v12H3zM16 14a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  walk: 'M15 4a1.6 1.6 0 1 0-3.2 0A1.6 1.6 0 1 0 15 4ZM5 13l1.8-3.5L12 8l3 5h4M12 8l-1.5 7 4 2.5L16 22M10 15l-2 4-4 2',
  move: 'M12 2v20M2 12h20M9 5l3-3 3 3M5 9l-3 3 3 3M9 19l3 3 3-3M19 9l3 3-3 3',
  rotate: 'M4 13a8 8 0 1 0 2-6M3 3v6h6',
  menu: 'M4 6h16M4 12h16M4 18h16',
  link: 'M10 14a4 4 0 0 1 0-6l4-4a4.2 4.2 0 0 1 6 6l-3 3M14 10a4 4 0 0 1 0 6l-4 4a4.2 4.2 0 0 1-6-6l3-3',
  save: 'M6 3h12v18l-6-4-6 4z',
  check: 'M4 13l5 5L20 6',
  trash: 'M4 6h16M8 6V3h8v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  jump: 'M12 20V4m-6 6 6-6 6 6M5 20h14',
  pet: 'M6 4Q4 5 6 9Q9 9 9 6Q8 3 6 4ZM16 4Q14 5 16 9Q19 9 19 6Q18 3 16 4ZM2 10Q1 13 4 14Q6 13 5 11Q4 9 2 10ZM22 10Q23 13 20 14Q18 13 19 11Q20 9 22 10ZM7 20C2 18 9 11 12 11S22 18 17 20Q15 21 12 20Q9 21 7 20Z',
  bell: 'M5 17h14c-2-2-2-4-2-7a5 5 0 0 0-10 0c0 3 0 5-2 7zM10 20q2 3 4 0M12 3V2',
  target: 'M12 2v5m0 10v5M2 12h5m10 0h5M19 12a7 7 0 1 1-14 0 7 7 0 1 1 14 0',
  expand: 'M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5',
  drag: 'M12 2v20M8 6l4-4 4 4M8 18l4 4 4-4',
  diagonal: 'M5 19 19 5M5 12v7h7M12 5h7v7',
  up: 'M6 13l6-6 6 6',
  download: 'M4 15v5h16v-5M12 3v12M7 10l5 5 5-5',
}
export const icon = name =>
  '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
  (icons[name] ?? icons.check) +
  '"/></svg>'
export const lemon =
  '<svg class="lemon" viewBox="0 0 40 40" aria-hidden="true"><path fill="#407748" d="M25 14Q25 2 39 5Q36 16 25 14Z"/><path fill="#89ad4e" d="M25 14Q12 11 16 1Q27 3 25 14Z"/><path fill="#ee9930" d="M3 36Q1 18 12 12C21 7 33 12 33 21Q32 37 10 37L6 39Z"/><path fill="#ffcc43" d="M3 35Q2 19 12 12C21 7 30 12 30 21Q30 34 8 35L5 37Z"/><path stroke="#fff299" stroke-width="3" stroke-linecap="round" d="M8 25Q9 19 15 16"/></svg>'
const art = {
  select:
    '<path fill="#167e80" d="M7 3q-2-1-2 2l4 24q.3 2 2 1l5-6 6 9 6-4-7-9 10-2q2-.3 0-2z"/><path fill="#65c7bb" d="M7 5l3 20 5-6z"/>',
  house:
    '<path fill="#cfaa78" d="M4 15h28v15H4z"/><path fill="#ffedbf" d="M5 13l11-8 11 8v17H5z"/><path fill="#a44832" d="M4 16h29l-5-9H11z"/><path fill="#e5723d" d="M3 14 11 5h15l6 9H3z"/><path fill="#286975" d="M9 19h6v11H9zM19 19h6v6h-6z"/><path fill="#ecb158" d="M7 28h10v3H7z"/>',
  path: '<path fill="#bea37a" d="m3 32 7-9 13 2 4 8zM13 20l3-7 14-1-3 9zM11 4l11-2 2 6-12 2z"/><path fill="#e6c997" d="m3 30 7-9 13 2 4 8zM13 18l3-7 14-1-3 9zM11 3l11-2 2 5-12 2z"/><path fill="#74a55d" d="M6 19q-5-2-3-7 4 2 4 6 1-7 5-7 0 8-6 8z"/>',
  river:
    '<path fill="#258fab" d="M9 3Q2 12 16 16q15 4-4 8L1 26l3 8 18-3Q44 21 22 12 13 8 19 3Z"/><path stroke="#9de9ed" stroke-width="2.3" fill="none" stroke-linecap="round" d="M11 7q-2 5 7 7m9 6q4 6-14 8"/>',
  bridge:
    '<path stroke="#3da3b4" stroke-width="4" fill="none" d="M2 28q4-3 8 0t8 0t8 0t8 0"/><path fill="#a45831" d="M2 18Q18 6 34 18v7Q18 12 2 25zM4 9h3v16H4zm11-4h3v15h-3zm13 4h3v16h-3z"/><path stroke="#efa854" fill="none" stroke-width="3" d="M2 12Q18 1 34 12"/>',
  flowers:
    '<path fill="#579556" d="M16 33Q4 32 4 21q9 0 13 10 2-9 13-9 0 10-14 11z"/><path fill="#ee6472" d="M18 2q6-1 6 6 12 0 5 9 2 10-10 5-11 5-11-3Q-2 11 11 8q1-6 7-6Z"/><circle cx="18" cy="14" r="5" fill="#ffdf68"/>',
  tree: '<path fill="#86523b" d="M16 16h4v17h-4z"/><circle fill="#45874d" cx="12" cy="17" r="10"/><circle fill="#6ba846" cx="23" cy="16" r="10"/><circle fill="#95be43" cx="17" cy="10" r="9"/><g fill="#ffda3c"><circle cx="10" cy="13" r="2.6"/><circle cx="22" cy="8" r="2.6"/><circle cx="25" cy="20" r="2.6"/></g>',
  erase:
    '<path fill="#50788b" d="M2 22 20 3l14 13-15 16h-7z"/><path fill="#f98671" d="M10 14 20 3l14 13-10 10z"/><path fill="#bfdada" d="M2 22 10 14l14 12-5 6h-7z"/><path fill="#305b71" d="M9 31h25v2H9z"/>',
}
export const paintIcon = name =>
  '<svg class="art" viewBox="0 0 36 36" aria-hidden="true">' + art[name] + '</svg>'
export function houseIcon(i) {
  const walls = ['#fff2cd', '#fff7e2', '#f1b266', '#e8a7a5'],
    roofs = ['#de7548', '#2789b7', '#b54e3c', '#82415d']
  return (
    '<svg class="art" viewBox="0 0 36 36" aria-hidden="true"><path fill="' +
    walls[i] +
    '" d="M4 13h28v19H4z"/><path fill="' +
    roofs[i] +
    '" d="' +
    (i === 1 ? 'M5 14Q6 2 18 2t13 12H5z' : 'M1 14 10 4h17l8 10z') +
    '"/><path fill="#326775" d="M9 19h7v13H9zM21 18h6v7h-6z"/></svg>'
  )
}
