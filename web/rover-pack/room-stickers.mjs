// Small die-cut racing comics. All paths are local, the same art is used for
// the sticker sheet and the actual message. No server-provided SVG.
import { EMOTES, emoteName } from './emotes.mjs'
const ink = '#10121f',
  paper = '#fffdec',
  lime = '#e3ff18',
  teal = '#45ffdc',
  pink = '#ff5f92',
  gold = '#ffc82d',
  blue = '#55cdff',
  red = '#ff4d29'
const path = (d, c, edge = 'none', w = 3) =>
  `<path d="${d}" fill="${c}" stroke="${edge}" stroke-width="${w}"/>`
const line = (d, c = ink, w = 4) => path(d, 'none', c, w)
const dot = (x, y, r, c, edge = 'none', w = 3) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" stroke="${edge}" stroke-width="${w}"/>`
const g = (transform, body) => `<g transform="${transform}">${body}</g>`
const shift = (x, y, k, body, a = 0) => g(`translate(${x} ${y}) rotate(${a}) scale(${k})`, body)
const spark = (x, y, k, c = paper) =>
  shift(x, y, k, path('M0-15L4-4 13 0 4 3 0 15 -4 3 -13 0 -4-4Z', c))
const heart = (x, y, k, a = 0) =>
  shift(x, y, k, path('M0 10Q-15-1-9-7Q-4-11 0-6Q4-11 9-7Q15-1 0 10Z', pink), a)
const tire = (x, y, k, a = 0) =>
  shift(
    x,
    y,
    k,
    dot(0, 0, 14, ink, paper, 2) +
      dot(0, 0, 9, '#3e4257') +
      dot(0, 0, 5, '#9bacc2') +
      line('M-6-10L-3-11M4 11L7 9', paper, 1.6) +
      dot(0, 0, 2.5, ink),
    a,
  )
const burn =
  path(
    'M-15 0C-33-13-6-23-13-42Q-1-37-1-24C6-35 13-37 9-54Q24-42 19-27Q26-32 26-38C36-22 30-6 17 3Z',
    red,
    paper,
    3,
  ) +
  path('M-8-1Q-16-10-6-22Q-4-14 0-14C7-17 11-26 10-34Q23-20 15-12Q20-12 23-19Q24-7 12-2Z', gold) +
  path('M1 1Q-5-5 5-16Q4-7 11-9Q13-1 8 1Z', paper)
const puff =
  path(
    'M-11 2Q-29-16-13-24Q-18-43 0-37Q8-54 19-39Q34-40 28-27Q39-17 22-12L21 2Z',
    '#bdc7d6',
    paper,
    3,
  ) + line('M-8-25Q-1-34 7-26M9-19Q17-26 23-20', '#7a7e9a', 3)
const crown =
  path('M43 30L28 6L51 15L61 1L72 14L95 4L83 30Z', gold, ink, 3) +
  line('M42 18L46 24H81', paper, 3) +
  dot(61, 17, 4, red)
const clock =
  dot(0, 0, 18, paper, ink, 3.5) + dot(0, 0, 14, '#ffc438') + line('M0-9V0L8 4') + dot(0, 0, 3, ink)
const sweat = path('M13 0Q8 15 0 12C-6 6 4-1 13 0Z', blue, paper, 2)
const scenes = {
  send: [
    lime,
    -13,
    'angry',
    shift(106, 68, 1.17, burn, 81) + line('M11 55L36 50M14 63L40 58M21 71L37 69', paper, 3),
    spark(115, 31, 0.7),
  ],
  bonk: [
    gold,
    17,
    'cross',
    path(
      'M12 75L24 54L4 37L31 39L30 9L53 30L75 3L81 34L122 21L110 56L136 74L96 91Z',
      red,
      paper,
      4,
    ) + path('M24 70L16 45L44 53L38 23L59 44L72 18L88 57L117 40L105 84Z', gold),
    tire(113, 26, 0.95, 30) + spark(17, 57, 0.7),
  ],
  gg: [
    teal,
    -7,
    'joy',
    spark(122, 48, 1, gold) + spark(27, 29, 0.8) + spark(9, 67, 0.6, teal),
    spark(107, 65, 0.62) + spark(30, 88, 0.4, teal),
  ],
  fire: [
    gold,
    0,
    'flat',
    shift(24, 78, 1.14, burn, -16) + shift(96, 69, 1.2, burn, 16),
    shift(111, 98, 0.82, burn, 12) + shift(15, 103, 0.73, burn, -22),
  ],
  sus: [
    pink,
    6,
    'sus',
    line('M15 23L23 33M4 39L17 43M37 16L36 25', gold),
    shift(111, 50, 1.3, sweat),
  ],
  win: [
    gold,
    -5,
    'shades',
    spark(117, 30, 0.9) + spark(18, 70, 0.65, gold),
    crown + spark(98, 80, 0.55, gold),
  ],
  lag: [
    blue,
    7,
    'dizzy',
    line('M10 36h49M17 24h9M86 81h41M10 74h24', red, 5) +
      line('M14 43h105M72 25h42M6 78h37', teal, 5),
    line('M4 51H40M82 72H129M5 88H34', teal, 3) + line('M14 57H26M77 77H124M75 68H87', pink, 3),
  ],
  love: [
    pink,
    -10,
    'love',
    heart(119, 30, 1.45, 12) + heart(21, 36, 0.94, -21),
    spark(106, 73, 0.75) + heart(28, 80, 1, -16),
  ],
  pit: [
    gold,
    -5,
    'wink',
    shift(87, 35, 0.74, puff, 15),
    g(
      'translate(109 70) rotate(38)',
      path('M-4-6Q-17-12-8-23L-4-14H4L8-23Q17-12 4-6L6 23Q0 32-6 23Z', '#bccad8', ink, 3) +
        dot(0, 21, 2.3, ink),
    ),
  ],
  tears: [
    blue,
    3,
    'sad',
    shift(109, 35, 1.35, sweat) + shift(11, 39, 0.85, sweat, -60),
    path('M41 60Q34 86 20 89L41 95L46 62M73 62L72 94L87 93Q78 81 78 62', '#64cfff') +
      line('M41 75L36 85M76 78L78 88', paper, 2),
  ],
  wait: [
    gold,
    7,
    'panic',
    shift(40, 24, 1, sweat, 180),
    shift(113, 66, 1.13, clock, 18) + line('M119 34L123 24M130 39L136 36', red),
  ],
  again: [
    lime,
    -4,
    'joy',
    line('M11 73C-4-18 149-1 121 68', lime, 7) + path('M105 50L119 80L138 51Z', lime),
    spark(33, 72, 0.53),
  ],
  close: [
    red,
    -2,
    'panic',
    path('M8 25H129V59H8Z', paper) +
      Array.from({ length: 16 }, (_, i) =>
        path(`M${8 + i * 7.5} ${25 + (i % 2) * 17}h7.5v17h-7.5Z`, ink),
      ).join(''),
    shift(24, 68, 0.88, clock, -19),
  ],
  lost: [
    blue,
    13,
    'unsure',
    line('M20 37Q9 18 24 18Q36 18 30 26L26 30', paper, 5) + dot(24, 40, 2.7, paper),
    line('M106 25Q107 11 119 17Q130 24 118 31L111 34', gold, 6) + dot(108, 44, 3.3, gold),
  ],
  mud: [
    gold,
    -8,
    'flat',
    path(
      'M25 97Q-4 77 27 72Q-4 44 18 41Q37 38 47 70Q128 8 126 49Q125 63 112 75Q151 64 124 95Z',
      '#be7342',
      paper,
      3,
    ) + dot(13, 26, 5, '#eca461'),
    path('M24 70Q29 60 42 71Q70 80 97 66Q111 58 121 76L114 99H20Z', '#915738') +
      dot(25, 68, 6, '#b26d40') +
      dot(41, 74, 5, '#d38d56') +
      dot(83, 50, 5, '#814b37') +
      dot(91, 48, 2, '#a16742') +
      dot(111, 58, 5, '#bf703e'),
  ],
  cooked: [
    red,
    13,
    'cross',
    shift(65, 47, 0.87, puff, -22) + shift(107, 68, 0.86, burn, 25),
    shift(15, 85, 0.65, burn, -30) + spark(109, 32, 0.64, gold),
  ],
  drift: [
    teal,
    -20,
    'panic',
    shift(89, 88, 0.9, puff, 45) + line('M77 84H135M77 90H121', paper, 3),
    tire(118, 49, 0.85, 35) + shift(8, 37, 1, sweat),
  ],
  nap: [
    '#bf9cff',
    8,
    'sleep',
    line('M17 37h12L19 48H31M86 11h20L90 28H109M112 35h12L112 45h12', paper, 4),
    dot(83, 73, 11, '#a4e5ff', paper, 2.5) + dot(86, 69, 3, paper),
  ],
}
const eyes = {
  joy:
    line('M36 59Q43 42 49 59M66 59Q73 42 80 59', paper, 4.5) + path('M50 65H66Q59 80 50 65Z', pink),
  love: heart(43, 55, 1) + heart(73, 55, 1) + line('M51 66Q57 75 65 66', paper, 3),
  cross:
    line('M37 49L48 60M48 49L37 60M67 49L78 60M78 49L67 60', paper) +
    line('M52 68L55 65L59 69L62 65L66 68', pink, 2),
  sleep: line('M35 57Q42 66 49 57M66 57Q73 66 80 57', paper, 3) + dot(58, 67, 3, pink),
  sus:
    line('M34 50L50 54M65 54L80 50', paper, 3) +
    dot(46, 58, 3, paper) +
    dot(76, 56, 3, paper) +
    line('M53 69l11-4', paper, 2),
  wink: line('M37 52L46 55L37 59M73 49V60', paper, 4.5) + line('M52 67Q60 75 69 65', pink, 3),
  sad: line('M35 53L46 48M67 48L80 53M37 60H46M69 60H78M52 69Q58 62 65 69', paper, 3.5),
  flat: dot(43, 54, 3, paper) + dot(73, 54, 3, paper) + line('M52 66H64', paper, 2.7),
  unsure: line('M37 51H48M72 48V60M52 68Q57 63 64 66', paper, 4),
  angry: line('M36 49L49 56M79 49L66 56', gold, 5) + path('M50 65L67 61Q57 76 50 65Z', paper),
  dizzy: line(
    'M41 55q4-8 8 0q-1 8-11 5q-8-9 4-13M70 55q4-8 8 0q-1 8-11 5q-8-9 4-13M55 67h6',
    paper,
    3,
  ),
  panic:
    dot(42, 54, 7, paper) +
    dot(74, 54, 7, paper) +
    dot(40, 53, 2.6, ink) +
    dot(72, 53, 2.6, ink) +
    dot(58, 66, 5, red),
  shades:
    path('M27 46L90 44L85 60H68L58 52L49 60H32Z', ink, paper, 2) +
    line('M36 55l5-5M42 55l5-5M72 55l5-6', teal, 2) +
    line('M52 68Q60 73 68 65', paper, 2.5),
}
export function stickerArt(id) {
  const word = emoteName(id)
  if (!word) return ''
  const [c, a, face, behind, top] = scenes[id]
  const hull = 'M31 33L82 30L104 37Q112 40 111 50L106 75L88 84L31 79Q21 79 21 68L22 43Q22 34 31 33Z'
  const rover = g(
    `rotate(${a} 67 60)`,
    line('M93 40L99 13', ink, 5) +
      path('M99 13l20 9-22 4Z', red, ink, 2) +
      tire(39, 81, 0.81) +
      tire(97, 76, 0.83) +
      tire(82, 81, 0.84) +
      path(hull, paper, paper, 8) +
      path(hull, paper, ink, 3.5) +
      path('M90 37L108 44L104 73L89 80Z', c) +
      line('M95 67L100 48M101 67L106 48', ink, 3) +
      path(
        'M29 34L81 33Q91 34 91 45L87 69Q86 78 77 78L32 76Q24 76 24 67L24 43Q24 35 29 34Z',
        '#383949',
        ink,
        3,
      ) +
      path('M37 40H77Q85 40 84 48L82 67Q81 72 76 72L34 71Q29 70 30 64V47Q30 40 37 40Z', ink) +
      line('M41 80H72', c, 4) +
      path('M49 33V26Q50 21 60 22Q70 22 70 26V32Z', '#374252', ink, 3) +
      line('M53 26L64 26', paper, 1.8) +
      eyes[face],
  )
  return `<svg class="pit-emote" viewBox="0 0 140 123" role="img" aria-label="${word}" stroke-linecap="round" stroke-linejoin="round">${behind}${rover}${top}
    <g transform="rotate(-4 70 99)">
      ${path('M13 88L136 86L125 114L3 115Z', ink, paper, 4)}
      <text x="70" y="110" fill="${c}" text-anchor="middle" textLength="${Math.min(word.length * 14, 105)}" lengthAdjust="spacingAndGlyphs" font-size="26">${word}</text>
    </g></svg>`
}
export const picker = () =>
  Object.keys(EMOTES)
    .map(
      id =>
        `<button type="button" data-emote="${id}" aria-label="Send ${EMOTES[id]}">${stickerArt(id)}</button>`,
    )
    .join('')
export const stickerIcon = `<svg viewBox="0 0 24 24" width="25" height="25" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M21 13V8Q21 3 16 3H8Q3 3 3 8V16Q3 21 8 21H13L21 13ZM13 21V17Q13 13 17 13H21M8 9V10M15 9V10M8 14Q9 15 10 15"/></svg>`
