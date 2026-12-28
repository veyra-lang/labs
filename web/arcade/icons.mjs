// Fixed 16-unit pixel icons. The title is hand-lettered rather than raster text.
const shape = {
  play: 'M4 1h2v1h2v2h2v1h2v2h2v2h-2v2h-2v1H8v2H6v1H4z',
  next: 'M4 1h3v2h2v2h2v2h2v2h-2v2H9v2H7v2H4v-3h2v-2h2V6H6V4H4z',
  back: 'M12 1H9v2H7v2H5v2H3v2h2v2h2v2h2v2h3v-3h-2v-2H8V6h2V4h2z',
  flag: 'M2 1h2v1h5v2h5v7H8V9H4v6H2z',
  team: 'M5 1h5v2h1v4h-1v1H5V7H4V3h1zM4 9h7v1h2v2h1v3H1v-3h1v-2h2zM12 3h2v1h1v4h-3z',
  heart: 'M2 2h4v1h1v1h2V3h1V2h4v2h2v5h-2v2h-2v2h-2v2H6v-2H4v-2H2V9H0V4h2z',
  star: 'M7 0h2v3h1v2h5v3h-2v2h-2v2h1v3h-2v-1H9v-1H7v1H6v1H4v-3h1v-2H3V8H1V5h5V3h1z',
  pin: 'M4 1h8v2h2v7h-2v2h-2v2H9v2H7v-2H6v-2H4v-2H2V3h2zM6 4v5h4V4z',
  can: 'M4 0h8v2H4zM3 3h10v10H3zM4 14h8v2H4zM8 4 5 9h2v3h1l3-5H9V4z',
  gun: 'M2 4h11v1h3v3h-6v2H7v3H3v-2h1V8H1V5h1zM7 8v1h2V8z',
  bolt: 'M8 0h5l-3 6h4L5 16l2-7H2z',
  room: 'M1 3h5V1h4v2h5v11H1zM3 5v7h3V5zM10 5v7h3V5z',
  cup: 'M4 1h8v2h4v5h-2v2h-4v2H9v1h3v2H4v-2h3v-1H6v-2H2V8H0V3h4zM2 5v2h2V5zM12 5v2h2V5z',
  sound: 'M0 6h3V5h1V4h2V2h2v12H6v-2H4v-1H3v-1H0zM10 5h2v6h-2zM13 3h2v2h1v6h-1v2h-2v-2h1V5h-1z',
  mute: 'M0 6h3V5h1V4h2V2h2v12H6v-2H4v-1H3v-1H0zM10 5h2v2h2V5h2v2h-2v2h2v2h-2V9h-2v2h-2V9h2V7h-2z',
  gear: 'M6 0h4v2h2V1h2v3h-1v2h3v4h-3v2h1v3h-2v-1h-2v2H6v-2H4v1H2v-3h1v-2H0V6h3V4H2V1h2v1h2zM6 5v1H5v4h1v1h4v-1h1V6h-1V5z',
  close: 'M2 1h2v2h2v2h4V3h2V1h2v3h-2v2h-2v4h2v2h2v3h-2v-2h-2v-2H6v2H4v2H2v-3h2v-2h2V6H4V4H2z',
  reload:
    'M4 1h8v2h2V1h2v6h-6V5h2V4H5v1H3v2H1V4h1V3h2zM0 9h6v2H4v1h7v-1h2V9h2v3h-1v1h-2v2H4v-2H2v2H0z',
  jump: 'M7 1h2v2h2v2h2v2h2v2h-4V8h-1v6H6V8H5v1H1V7h2V5h2V3h2z',
  down: 'M6 2h4v6h1V7h4v2h-2v2h-2v2H9v2H7v-2H5v-2H3V9H1V7h4v1h1z',
  aim: 'M7 0h2v3h3v1h1v3h3v2h-3v3h-1v1H9v3H7v-3H4v-1H3V9H0V7h3V4h1V3h3zM5 5v6h6V5zM7 7h2v2H7z',
  pause: 'M3 2h4v12H3zM9 2h4v12H9z',
  full: 'M1 1h6v2H3v4H1zM9 1h6v6h-2V3H9zM1 9h2v4h4v2H1zM13 9h2v6H9v-2h4z',
  shield: 'M2 2h4V1h4v1h4v8h-2v2h-2v2H9v1H7v-1H6v-2H4v-2H2z',
  list: 'M1 2h3v3H1zM6 2h9v3H6zM1 7h3v3H1zM6 7h9v3H6zM1 12h3v3H1zM6 12h9v3H6z',
  check: 'M0 8h2V7h2v2h2v1h1V8h2V6h2V4h2V2h3v3h-2v2h-2v2h-2v2H8v2H6v2H4v-2H2v-2H0z',
}
export const ico = name =>
  '<svg class="icon" aria-hidden="true" viewBox="0 0 16 16" fill="currentColor" fill-rule="evenodd"><path d="' +
  (shape[name] ?? shape.star) +
  '"/></svg>'
const letter = {
  F: ['111111', '111111', '110000', '111110', '111110', '110000', '110000', '110000'],
  I: ['1111', '1111', '0110', '0110', '0110', '0110', '1111', '1111'],
  Z: ['111111', '111111', '000111', '001110', '011100', '111000', '111111', '111111'],
  R: ['111110', '111111', '110011', '111111', '111110', '110111', '110011', '110011'],
  O: ['011110', '111111', '110011', '110011', '110011', '110011', '111111', '011110'],
  T: ['111111', '111111', '001100', '001100', '001100', '001100', '001100', '001100'],
}
export function logo() {
  const title = (txt, y, colors) => {
    let shape = '',
      at = 0
    for (const ch of txt) {
      const rows = letter[ch]
      for (const [v, line] of rows.entries())
        for (let x = 0; x < line.length; x++)
          if (line[x] === '1') shape += 'M' + (at + x * 8) + ' ' + (y + v * 8) + 'h8.09v8.09h-8.09z'
      at += (rows[0].length + 1) * 8
    }
    const name = txt.toLowerCase(),
      path = '<path id="' + name + '" d="' + shape + '"/>'
    const use = (color, width, offset) =>
      '<use href="#' +
      name +
      '" transform="translate(0 ' +
      offset +
      ')" stroke-linejoin="miter" stroke="' +
      color +
      '" stroke-width="' +
      width +
      '" fill="' +
      color +
      '"/>'
    return (
      '<defs>' +
      path +
      '<linearGradient id="t' +
      name +
      '" x2="0" y2="100%"><stop stop-color="' +
      colors[0] +
      '"/><stop offset=".68" stop-color="' +
      colors[0] +
      '"/><stop offset=".68" stop-color="' +
      colors[1] +
      '"/></linearGradient></defs>' +
      use('#15112c', 12, 9) +
      use('#15112c', 12, 0) +
      use(colors[2], 0.1, 6) +
      use('url(#t' + name + ')', 0.15, 0)
    )
  }
  return (
    '<svg class="logo" role="img" aria-label="Fizz Riot" viewBox="-20 -15 247 180" xmlns="http://www.w3.org/2000/svg"><g transform="skewX(-7)">' +
    title('FIZZ', 0, ['#fffde5', '#ffd990', '#f36940']) +
    title('RIOT', 74, ['#ffec53', '#ffb332', '#f64a3b']) +
    '</g><g fill="#fffab4"><path d="M206 14h4v8h8v4h-8v8h-4v-8h-8v-4h8zM196 0h6v6h-6zM205 102h6v10h10v6h-10v10h-6v-10h-10v-6h10z"/></g></svg>'
  )
}
