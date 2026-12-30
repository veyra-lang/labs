function paperTools() {
  const field = document.createElement('canvas')
  const n = 176
  field.width = field.height = n
  const ctx = field.getContext('2d')
  let seed = 217945
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const grain = ctx.createImageData(n, n)
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const j = 4 * (x + y * n)
      const light = rand() > 0.42
      grain.data[j] = light ? 255 : 105
      grain.data[j + 1] = light ? 251 : 48
      grain.data[j + 2] = light ? 217 : 21
      const weave = ((x - y) & 3) === 0 ? 0.35 : 0.0
      grain.data[j + 3] = Math.floor((rand() * rand() + weave) * (light ? 29 : 18))
    }
  }
  ctx.putImageData(grain, 0, 0)
  ctx.lineWidth = 0.6
  for (let k = 0; k < 1100; k++) {
    const x = rand() * n,
      y = rand() * n,
      a = rand() * Math.PI,
      l = rand() * 4
    ctx.strokeStyle = k % 3 === 0 ? '#69391116' : '#ffffe32b'
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l)
    ctx.stroke()
  }
  document.documentElement.style.setProperty('--grain', 'url(' + field.toDataURL() + ')')
}

function postalLogo() {
  return `<svg viewBox="99 16 322 244" class="logotype" aria-hidden="true">
 <defs>
 <linearGradient id="goldenHour" x2="0" y2="1"><stop stop-color="#fff161"/><stop offset=".43" stop-color="#ffad00"/><stop offset=".62" stop-color="#ff8d00"/><stop offset=".62" stop-color="#ff6000"/><stop offset="1" stop-color="#ff4525"/></linearGradient>
 <linearGradient id="streak" x2="1" y2="0"><stop stop-color="#df2311"/><stop offset=".58" stop-color="#ff7909"/><stop offset="1" stop-color="#ffec62"/></linearGradient>
 <g id="letters">
  <g transform="matrix(.96 -.205 -.412 .95 151 115)">
   <path d="M0 0h19v49l24-4-3 15L-3 67Z"/>
   <path fill-rule="evenodd" d="M55 0h21l9 54-17 1-1-8-16 1-3 9-16 2ZM61 15l-9 22 12-1Z"/>
   <path d="M125 0 119 14H99l-1 6 17 2 5 5-2 17-8 9-32 1 6-14h18l1-6-17-2-4-6 2-17L95 0Z"/>
   <path d="M126 0h41l-5 14h-11l-2 37-18 1 3-38h-13Z"/>
  </g>
  <g transform="matrix(.879 -.193 -.365 1 176 165)">
    <path d="M0 0h23l-1 54 28-4-7 18-48 7Z"/>
    <path d="M53 0H76L72 63l-22 2Z"/>
    <path d="M142-1l-9 19h-28l-3 27 15-1 1-8-10 1 3-14 30-1-4 39-48 1-9-9 4-41L97 0Z"/>
    <path d="M152 0h21l-2 22h15l2-22h22l-5 61-22 1 2-23h-16l-2 23h-22Z"/>
    <path d="M218 0h52l-9 17h-14l-2 44h-23l3-44h-15Z"/>
  </g>
 </g>
 </defs>
 <circle cx="281" cy="84" r="60.5" fill="url(#goldenHour)"/>
 <path d="M213 80Q282 68 351 76L215 86Z" fill="#ffb400"/>
 <path d="M112 190l41-78-30 6 84-47 20 10 38-23 45 18 2 22 79 9-75 21 91-11-34 75-244 62 28-77Z" fill="#32162f"/>
 <path d="M121 117 207 67l20 12 38-21 45 18-35-9-9 8-7-8-30 23 5-9-22 12 9-10-14-8-32 25 6-10Z" fill="#fff5d5"/>
 <path d="M231 88l34-29 33 18-21-3-7 4-11-8Z" fill="#fffbe7"/>
 <path d="M298 104Q348 82 398 99Q354 94 295 116ZM297 122Q358 97 405 106Q357 110 292 141Z" fill="url(#streak)"/>
 <path d="M305 115Q354 95 394 104Q349 103 300 123Z" fill="#fc8f04"/>
 <g transform="translate(-1 0)">
 <use href="#letters" fill="#391b34" stroke="#35172f" stroke-width="10" stroke-linejoin="round"/>
 <use href="#letters" fill="#fff2cb" stroke="#fffae7" stroke-width=".6"/>
 </g>
 <path d="M161 247Q267 212 379 198L307 215Q223 226 161 247Z" fill="url(#streak)"/>
 <path d="M241 238Q319 207 384 196L242 240Z" fill="#ffb300"/>
 </svg>`
}

function franking() {
  return `<svg viewBox="0 0 159 56" aria-hidden="true">
 <path fill="currentColor" fill-rule="evenodd" d="m0 43 33-27 12 6 12-10 12 6L100 0l56 37-27-5 12 12-24-9 5 11-27-3-21 2-18-2-26 5 9-11-21 5 9-11Z
 M7 39l26-19 10 5-10-1-3 6-6 1-6 5 2-5Z
 M35 33l23-17 15 6-14-1-5 5 3-4-12 8 3-5Z
 M60 36l41-31 42 27-27-12 4 5-19-15-7 9-8 1-14 10 5-9Z"/>
 <path d="m88 39 15-13 11 8-8-3-5 5-8 3ZM73 51l14-10-3 6 15-6-6 6 12 2Z" fill="currentColor"/>
 </svg>`
}

function leaflet() {
  return `<svg viewBox="0 0 104 70" aria-hidden="true">
 <path d="M8 16 31 4l29 10L86 2l9 50-28 11-31-9L5 65Z" fill="#ffd985" stroke="#3b1e36" stroke-width="4" stroke-linejoin="round"/>
 <path d="M10 17 31 7l4 44L8 60ZM59 17 84 6l8 44-25 10Z" fill="#ffebba"/>
 <path d="m34 7 3 44 26 8-6-43Z" fill="#ffdc90"/>
 <path d="m18 49 16-10 23 6 19-16" fill="none" stroke="#fff9db" stroke-width="6.8" stroke-linecap="round"/>
 <path d="m18 49 16-10 23 6 19-16" fill="none" stroke="#eb5b0d" stroke-width="3.6" stroke-dasharray="6 5" stroke-linecap="round"/>
 <path d="M75 5a12 12 0 0 1 12 12q0 7-12 19-12-12-12-19A12 12 0 0 1 75 5Z" fill="#cc3413" stroke="#fff5d2" stroke-width="2.4"/>
 <circle cx="75" cy="17" r="4.3" fill="#fff8d8"/>
 </svg>`
}

function postalDefinitions() {
  const glow = [0, 1, 2, 3, 4]
    .map(i => {
      const a = (2 * Math.PI * i) / 5
      const pt = (r, x = 0) =>
        `${(50 + r * Math.sin(a + x)).toFixed(2)} ${(50 - r * Math.cos(a + x)).toFixed(2)}`
      return `<path d="M50 50L${pt(47)}L${pt(24, -Math.PI / 5)}Z" fill="${['#fff36a', '#ffdf33', '#ffb816', '#fff557', '#ffbf26'][i]}"/>
 <path d="M50 50L${pt(47)}L${pt(24, Math.PI / 5)}Z" fill="${['#ffc51f', '#ffa109', '#ff8511', '#ffa309', '#fff593'][i]}"/>`
    })
    .join('')
  const star = Array.from({ length: 10 }, (_, i) => {
    const a = (Math.PI * i) / 5,
      r = i % 2 ? 24 : 47
    return `${(50 + r * Math.sin(a)).toFixed(2)} ${(50 - r * Math.cos(a)).toFixed(2)}`
  }).join('L')
  return `<svg class="post-symbols" width="0" height="0" aria-hidden="true"><defs>
 <linearGradient id="sealGold" x2="0" y2="1"><stop stop-color="#ffe56c"/><stop offset=".42" stop-color="#ef6a1a"/><stop offset="1" stop-color="#862715"/></linearGradient>
 <linearGradient id="lacquer" x2=".28" y2="1"><stop stop-color="#ff9348"/><stop offset=".22" stop-color="#de4520"/><stop offset=".42" stop-color="#b4210c"/><stop offset=".91" stop-color="#8f1709"/><stop offset="1" stop-color="#dc4820"/></linearGradient>
 <radialGradient id="sealPit"><stop stop-color="#da471e"/><stop offset=".78" stop-color="#b3260d"/><stop offset=".97" stop-color="#781400"/><stop offset="1" stop-color="#e15722"/></radialGradient>
 <g id="foil"><path d="M${star}Z" stroke="#9e3509" stroke-width="8" stroke-linejoin="round" fill="url(#sealGold)"/><path d="M${star}Z" stroke="#ffdd5b" stroke-width="2.6" stroke-linejoin="round"/>${glow}<path d="M${star}Z" fill="none" stroke="#ffe597" stroke-width="1"/></g>
 <g id="wax-button">
 <path id="wax-edge" d="M23 13C33 10 35 3 47 4S63 9 75 12S95 22 94 37Q100 55 91 64C88 85 77 84 64 92Q50 102 37 94C26 86 13 89 9 71Q-1 54 5 42C4 27 6 18 23 13Z" stroke="#7e1d09" stroke-width="2" fill="url(#lacquer)"/>
 <path d="M9 34Q8 21 25 18L41 9M65 13Q85 17 89 31M13 68Q22 88 34 85" fill="none" stroke="#ff9f54" stroke-width="3.6" stroke-linecap="round"/>
 <circle cx="50" cy="50" r="36" fill="url(#sealPit)" stroke="#fa5927" stroke-width="1.5"/>
 <use href="#foil" transform="translate(21 20) scale(.58)"/>
 </g>
 <g id="star-vacancy"><circle cx="50" cy="50" r="39" fill="#fae8c1" stroke="#b86937" stroke-width="3" stroke-dasharray="7 4"/><path d="M${star}Z" transform="translate(19 19) scale(.62)" fill="#d8b38a" stroke="#b37749" stroke-width="3"/></g>
 <g id="seal-leaf" fill="#ac5118">
 <path d="M7 3Q36 11 18 31Q6 21 7 3ZM1 23Q23 27 24 48Q3 43 1 23ZM0 44Q21 39 30 60Q9 63 0 44ZM4 65Q27 56 41 74Q23 82 4 65ZM16 83Q33 74 53 89Q34 100 16 83ZM35 97Q51 88 68 98Q55 111 35 97ZM30 51Q18 32 32 20Q44 35 30 51ZM42 72Q24 61 39 42Q49 57 42 72ZM60 87Q42 83 48 62Q64 68 60 87ZM78 97Q63 91 64 75Q78 77 78 97Z"/>
 <path d="M17 25Q29 88 91 102" fill="none" stroke="#b26722" stroke-width="3" stroke-linecap="round"/></g>
 </defs></svg>`
}

function stampShape(wax) {
  return `<svg viewBox="0 0 100 101" aria-hidden="true"><use href="#${wax ? 'wax-button' : 'foil'}" class="solid"/><use href="#star-vacancy" class="vacant"/></svg>`
}

export function stampRow(stamps, rank) {
  const n = Math.max(0, Math.min(3, rank))
  stamps.setAttribute('aria-label', `${n} of 3 stars`)
  stamps.querySelectorAll('svg').forEach((item, i) => item.classList.toggle('earned', i < n))
}

function arrivalWord() {
  return `<svg viewBox="0 0 329 116" class="word" aria-hidden="true">
 <g fill="#4a213c" stroke="#4a213c" stroke-linecap="round" stroke-linejoin="round" transform="translate(19 33) rotate(-8 0 0) skewX(-12)">
 <path d="M4 23Q38-5 76 9Q105 25 78 48Q51 71 8 71L23 62L34 20L47 18L37 60Q65 55 76 32Q84 7 25 21L6 35Z" stroke-width="1.6"/>
 <g fill="none" stroke-width="8">
  <path d="M84 55Q108 47 105 36Q96 29 85 45T92 65Q115 65 127 21Q128 4 119 15T113 55Q114 72 133 57L140 35L133 57Q130 69 151 56L158 37"/>
  <path d="M157 39Q151 66 158 66Q173 65 178 37Q170 49 187 45M184 55Q209 47 205 36Q194 30 185 50Q175 71 197 66Q214 61 216 39Q216 53 232 38L222 62Q219 73 237 57Q263 47 256 38T238 48Q225 73 250 65L262 58"/>
  <path d="M285 44Q280 33 268 44Q251 69 269 65Q294 52 302 12Q287 25 281 55Q275 78 304 56"/>
  <path d="M144 17l-2 4" stroke-width="10"/>
 </g>
 <path d="M31 92Q113 57 281 86Q104 77 31 92Z" stroke="none"/>
 </g></svg>`
}

export function illustratedCoat(index) {
  const [light, main, shade, edge, trim, fur] = [
    ['#ffb738', '#f15b14', '#a22c08', '#5f1c0c', '#f89f19', false],
    ['#99dbf0', '#287ea8', '#11537e', '#4c281e', '#f3ac4e', true],
    ['#ff828f', '#cd2a5a', '#7f173e', '#451024', '#fce0ac', true],
    ['#5d6395', '#272548', '#201732', '#241735', '#ffa327', false],
    ['#ff7850', '#cf1c15', '#800f0a', '#451714', '#ead8bb', false],
    ['#839366', '#3a5443', '#24362d', '#30291d', '#d5a159', false],
    ['#d787e5', '#8545aa', '#542677', '#3c234a', '#ff8eb6', false],
    ['#ffe474', '#efa024', '#a75b08', '#64300a', '#fff0c8', true],
  ][index]
  const id = 'coat-' + index
  const body = 'M37 18Q44 13 60 14Q76 13 83 18L91 79Q75 88 60 85Q44 88 29 79Z'
  const fleece = Array.from({ length: 15 }, (_, j) => {
    const t = -Math.PI * 0.98 + (j / 14) * Math.PI * 0.96
    const x = 60 + 25 * Math.cos(t),
      y = 27 + 16 * Math.sin(t)
    return `<circle cx="${x}" cy="${y}" r="${7 + (j % 3)}" fill="${j % 3 === 0 ? '#f8ce99' : '#ffe6b9'}"/><path d="M${x - 4} ${y - 3}q5-6 10-1" fill="none" stroke="#fff5de" stroke-width="3"/>`
  }).join('')
  const toggle = (x, y) =>
    `<g transform="translate(${x} ${y})"><path d="M-15-5h30v10H-15Z" fill="${edge}"/><rect x="-7" y="-5" width="14" height="10" rx="2" fill="#ffc15c" stroke="${edge}"/><rect x="-4" y="-2.5" width="8" height="5" rx="1" fill="#4a2d22"/></g>`
  const star = (x, y) =>
    `<g transform="translate(${x} ${y})" fill="${trim}"><path d="M-4 0h8M0-4v8M-3-3l6 6m0-6-6 6" fill="none" stroke="${trim}" stroke-width="1.7"/></g>`
  const top = [
    `<path d="M68 35h13v9H68Z" fill="#fff5d5" stroke="#7e230d"/><path d="M68 35l7 6 6-6" fill="none" stroke="#92391d"/>`,
    toggle(60, 40) + toggle(60, 59),
    star(44, 40) +
      star(75, 38) +
      star(72, 59) +
      `<path d="M47 48v8m26-8v8" stroke="#fff0cb" stroke-width="3"/>`,
    `<path d="M43 69 84 19" fill="none" stroke="#452515" stroke-width="12"/><path d="M43 69 84 19" fill="none" stroke="#ba7037" stroke-width="8"/><path d="M43 69 84 19" fill="none" stroke="#efb758" stroke-width="2"/><g transform="translate(66 41) rotate(37)"><rect x="-6" y="-8" width="12" height="15" rx="2" fill="none" stroke="#ffd574" stroke-width="3"/></g><path fill="#ffc653" d="M37 33h14v5H37Z"/>`,
    `<path d="M37 23 43 63M83 23 78 63M32 43H88" fill="none" stroke="#352635" stroke-width="6"/><path d="M36 21 41 36l-11 13-6-9zM83 20l-5 17 10 11 8-8z" fill="#2a2a3c" stroke="#180f19"/><path d="m33 60 55-1v9l-57 1Z" fill="#deb488" stroke="#673a1b" stroke-width="1.5"/><path d="M53 59h14v10H53z" fill="#ffdb9c" stroke="#ffedcd"/><path d="M57 62h6v5h-6Z" fill="#725038"/><rect x="69" y="46" width="13" height="16" rx="2.5" fill="#352635"/><path d="M79 45V31M71 52h7" stroke="#fef8e6" stroke-width="2.5"/>`,
    `<path d="M74 32 67 46h14zm-5 4-5 11h10Z" fill="#f3e7c8"/>` + toggle(60, 38) + toggle(60, 59),
    `<path d="M30 62l15-9 5 5M91 62 76 53l-5 5M44 76h32" fill="none" stroke="#ffbecc" stroke-width="4"/><path d="m43 68 2 3h7v3h-7" fill="#fff7d3"/>`,
    `<path d="M86 24l16 16-10 14-20-19z" fill="#202c4e" stroke="#e9b560" stroke-width="2.5"/><path d="m82 34 8 8 3-4" fill="none" stroke="#ffc658" stroke-width="2.5"/><rect x="52" y="31" width="16" height="16" rx="5" fill="#e39324" stroke="#fff5da" stroke-width="2"/><rect x="55" y="34" width="10" height="10" rx="3" fill="#1b927d" stroke="#7abdaf"/>`,
  ][index]
  const sleeve = `<path d="M44 21Q30 11 12 45L4 63Q1 73 12 79L26 82 45 45Z" fill="url(#${id}-arm)" stroke="${edge}" stroke-width="2.3"/>
 <path d="m21 33 11 5m-17 6 14 6M10 55l18 7" opacity=".52" stroke="${shade}" stroke-width="2.3"/>
 <path d="M4 62 29 72 24 83Q6 83 1 71Z" fill="${fur ? '#f5cda9' : index === 4 ? '#eee0cc' : '#302036'}" stroke="${edge}" stroke-width="1.5"/>
 ${fur ? '<path d="M5 67 25 76" stroke="#fff5d9" stroke-width="7" stroke-dasharray="2 2"/>' : ''}
 ${index === 4 ? '<path d="m18 39 15 7-5 10-15-7z" fill="#fff1df"/><path d="m21 43-4 4 8 3Z" fill="#cc291b"/>' : ''}
 ${index === 6 ? '<path d="m14 43 9 10 7-9" fill="none" stroke="#ffcdcf" stroke-width="4"/>' : ''}
 ${index === 2 ? star(22, 44) + star(18, 55) : ''}
 ${index === 3 ? '<path d="m25 33-5 7 11 6zm-8 12 10 6" fill="none" stroke="#ecad3e" stroke-width="2.5"/>' : ''}`
  return `<svg viewBox="-3 0 126 95" aria-hidden="true">
 <defs>
 <linearGradient id="${id}-dye" x2="1" y2=".2"><stop stop-color="${shade}"/><stop offset=".26" stop-color="${main}"/><stop offset=".45" stop-color="${light}"/><stop offset=".74" stop-color="${main}"/><stop offset="1" stop-color="${shade}"/></linearGradient>
 <linearGradient id="${id}-arm" x2="1" y2=".6"><stop stop-color="${light}"/><stop offset=".53" stop-color="${main}"/><stop offset="1" stop-color="${shade}"/></linearGradient>
 <clipPath id="${id}-body"><path d="${body}"/></clipPath>
 </defs>
 <ellipse cx="60" cy="85" rx="44" ry="5" fill="#723611" opacity=".18"/>
 <g stroke-linejoin="round" stroke-linecap="round">${sleeve}<g transform="translate(120 0) scale(-1 1)">${sleeve}</g>
 <path d="${body}" stroke="${edge}" stroke-width="3" fill="url(#${id}-dye)"/>
 <g clip-path="url(#${id}-body)" opacity=".55">
 ${Array.from({ length: 6 }, (_, i) => (index === 7 ? `<path d="M${-25 + i * 24} 12l60 80M${-25 + i * 24} 92l60-80" stroke="${shade}" stroke-width="1.5"/>` : `<path d="M28 ${24 + i * 11}q32 8 64 0" fill="none" stroke="${shade}" stroke-width="1.6"/><path d="M28 ${26 + i * 11}q32 8 64 0" fill="none" stroke="${light}"/>`)).join('')}
 </g>
 <path d="M31 76Q60 82 89 76L90 84Q60 91 30 84Z" fill="${fur ? '#f9d5a5' : rim()}" stroke="${edge}" stroke-width="1.7"/>
 ${fur ? '<path d="M31 80q29 5 58 0" stroke="#fff0ce" stroke-width="6" stroke-dasharray="3 2" fill="none"/>' : ''}
 <path d="M35 55l15-6v15l-16 5Zm50 0-15-6v15l16 5Z" fill="${shade}" opacity=".57"/>
 <path d="M35 55l15-6m35 6-15-6" fill="none" stroke="${trim}" stroke-width="4"/>
 <path d="M60 26v59" fill="none" stroke="${edge}" stroke-width="5"/><path d="M60 26v59" fill="none" stroke="${trim}" stroke-width="2.8"/>
 <path d="M35 23Q16 4 60 6q43-1 25 17L60 34Z" stroke="${edge}" stroke-width="2.5" fill="${main}"/>
 <path d="M35 12Q58 7 85 12L60 26Z" fill="${edge}"/>
 <path d="M34 14 60 27 86 13" fill="none" stroke="${trim}" stroke-width="5"/>
 ${fur ? fleece : ''}${top}
 </g></svg>`
  function rim() {
    return index === 4 ? '#352335' : main
  }
}

function collectionTools() {
  return {
    gear: `<svg viewBox="0 0 40 40"><path fill="currentColor" fill-rule="evenodd" d="M17 1h6l1 5 6 2 4-3 4 6-4 4 1 5 4 2-1 6-6 .4-3 4 1 4-6 3-3-4-5-1-3 4-6-4 1-5-3-4-4-1v-7l5-1 2-5-2-4 6-4 3 4 2-1ZM12 20a8 8 0 1 1 16 0 8 8 0 0 1-16 0Z"/></svg>`,
    coat: `<svg viewBox="0 0 40 40"><path fill="currentColor" d="m11 10 7 5v21H9l2-16-3 14-7-2 5-18zm18 0 5 4 5 18-7 2-3-14 2 16H22V15zM12 6q8-5 16 0l-2 5-6 2-7-3Z"/><path d="M18 18v4m9-3-1 4" stroke="#8f411c" stroke-width="2.5"/></svg>`,
    goggles: `<svg viewBox="0 0 42 40"><path d="M2 12Q20 5 40 12L37 27Q36 32 29 30L22 24h-2l-7 6Q6 32 5 26Z" fill="none" stroke="currentColor" stroke-width="4"/><path fill="currentColor" d="M8 16q9-4 19-2-13 1-15 9H9Z"/></svg>`,
    hat: `<svg viewBox="0 0 40 40"><path d="M14 8a6 6 0 1 1 12 0ZM4 26Q6 9 20 10q14 1 16 16ZM1 28h38v9H1Z" fill="currentColor"/><path d="M6 30v5m4-5v5m4-5v5m4-5v5m4-5v5m4-5v5m4-5v5m4-5v5" stroke="#905431" stroke-width="1.7"/></svg>`,
    flags: `<svg viewBox="0 0 70 50"><path d="M11 45 15 5M42 45l4-40" stroke="#35192f" stroke-width="4" stroke-linecap="round"/><path d="m17 5 23 8-24 10Zm31 0 21 8-23 10Z" fill="#ca270f"/></svg>`,
  }
}

function postMark() {
  return `<svg viewBox="0 0 112 112" aria-hidden="true">
  <path d="M6 6H106V106H6Z" fill="#fffbce" stroke="#fff3cd" stroke-width="10" stroke-dasharray="6 4"/>
  <rect x="7" y="7" width="98" height="98" fill="#e27508" stroke="#af6010" stroke-width="3"/>
  <rect x="12" y="12" width="88" height="88" fill="#ec7612" stroke="#ffda87" stroke-width="3"/>
  <circle cx="56" cy="53" r="27" fill="#ffbd13"/><path d="M14 65 34 47l19 13 28-17 17 16v39H14Z" fill="#ffd691"/>
  <path d="M14 72 46 53l18 13 22-13 12 10v35H14Z" fill="#622746"/><path d="M14 72 46 50l18 13 22-13 12 10v5L85 55 65 69 46 55 14 77Z" fill="#fff5d8"/>
 </svg>`
}

function stampFrame() {
  const leaves = side =>
    `<svg class="laurel ${side}" viewBox="0 0 92 108" aria-hidden="true"><use href="#seal-leaf"/></svg>`
  return `${leaves('lhs')}<span class="rank-stamps" role="img">${stampShape(true).repeat(3)}</span>${leaves('rhs')}`
}

export function mountStationArt() {
  document.body.insertAdjacentHTML('afterbegin', postalDefinitions())
  paperTools()
  const groups = collectionTools()
  const svg = {
    peaks: franking(),
    map: leaflet(),
    logo: postalLogo(),
    place: postMark(),
    sealed: stampFrame(),
    stars: stampShape(false).repeat(3),
    delivered: arrivalWord(),
    ...groups,
  }
  for (const leaf of document.querySelectorAll('.leaves'))
    leaf.innerHTML = '<svg aria-hidden="true" viewBox="0 0 92 108"><use href="#seal-leaf"/></svg>'
  for (const icon of document.querySelectorAll('[data-picture]'))
    icon.innerHTML = svg[icon.dataset.picture]
}
