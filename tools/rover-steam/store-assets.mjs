#!/usr/bin/env node
// Generate the artwork and the literal Steam rich-presence tokens used
// by friends.cjs. Files are local and contain no partner information.
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Resvg } from '@resvg/resvg-js'
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const states = ['menu', 'garage', 'room', 'racing', 'ranked', 'results', 'editor']
const status = {
  english: [
    'Main menu',
    'In the garage',
    'In a race lobby',
    'Racing',
    'Ranked matchmaking',
    'Reviewing the finish',
    'Building a circuit',
  ],
  spanish: [
    'Menú principal',
    'En el garaje',
    'En una sala',
    'En carrera',
    'Partida clasificatoria',
    'Viendo los resultados',
    'Creando un circuito',
  ],
  brazilian: [
    'Menu principal',
    'Na garagem',
    'Na sala da corrida',
    'Em corrida',
    'Corrida ranqueada',
    'Vendo resultados',
    'Criando um circuito',
  ],
  german: [
    'Hauptmenü',
    'In der Garage',
    'In der Rennlobby',
    'Im Rennen',
    'Ranglistenrennen',
    'Ergebnisse ansehen',
    'Baut eine Strecke',
  ],
  french: [
    'Menu principal',
    'Dans le garage',
    'Dans le salon',
    'En course',
    'Course classée',
    'Résultats',
    'Crée un circuit',
  ],
  italian: [
    'Menu principale',
    'In garage',
    'Nella sala di gara',
    'In gara',
    'Gara classificata',
    'Risultati',
    'Crea un circuito',
  ],
  turkish: [
    'Ana menü',
    'Garajda',
    'Yarış lobisinde',
    'Yarışta',
    'Dereceli yarış',
    'Sonuçlara bakıyor',
    'Pist tasarlıyor',
  ],
  schinese: ['主菜单', '在车库中', '在比赛房间中', '比赛中', '排位赛', '查看成绩', '设计赛道'],
  japanese: [
    'メインメニュー',
    'ガレージ',
    'レースロビー',
    'レース中',
    'ランク戦',
    '結果を確認中',
    'コースを作成中',
  ],
  russian: [
    'Главное меню',
    'В гараже',
    'В лобби',
    'На трассе',
    'Рейтинговая гонка',
    'Смотрит результаты',
    'Строит трассу',
  ],
}
const table = [
  [
    'FIRST_FINISH',
    'Signed for',
    'Finish a race or a timed lap.',
    'Доставлено',
    'Заверши гонку или круг на время.',
    '#e6ff00',
  ],
  [
    'FIRST_WIN',
    'Special delivery',
    'Win a race against other rovers.',
    'Срочная доставка',
    'Победи в гонке с соперниками.',
    '#ffd049',
  ],
  [
    'FIRST_MEDAL',
    'On the clock',
    'Earn a time trial or daily medal.',
    'По секундомеру',
    'Получи медаль за заезд на время или испытание дня.',
    '#ff965e',
  ],
  [
    'FIRST_PUBLISH',
    'Open road',
    'Publish a circuit in Community Maps.',
    'Дорога открыта',
    'Опубликуй трассу в Community Maps.',
    '#50e3d1',
  ],
  [
    'FIRST_RANKED',
    'On the board',
    'Complete a rated race.',
    'В таблице',
    'Заверши гонку с расчётом рейтинга.',
    '#7cb3ff',
  ],
  [
    'LEVEL_10',
    'Regular route',
    'Reach driver level 10.',
    'Знакомый маршрут',
    'Достигни 10-го уровня гонщика.',
    '#ff80b5',
  ],
]
function emblem(index, color, locked) {
  const ink = '#121b23',
    paper = locked ? '#75838b' : '#fffdf1'
  const c = locked ? '#49575d' : color
  const outline = (points, width = 10, fill = 'none', stroke = paper) =>
    `<path fill="${fill}" stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round" d="${points}"/>`
  const square = (x, y, size, fill) =>
    `<rect x="${x}" y="${y}" width="${size}" height="${size}" fill="${fill}"/>`
  const flag = Array.from({ length: 24 }, (_, i) =>
    square(
      83 + (i % 6) * 17,
      66 + Math.floor(i / 6) * 17,
      17.1,
      (i + Math.floor(i / 6)) % 2 ? ink : paper,
    ),
  ).join('')
  const marks = [
    `<g transform="matrix(.99 .015 -.19 1 22 -2)">${outline('M74 184V57', 12, c, c)}${flag}${outline('M35 89h22m-30 33h27m-14 33h13', 7, 'none', c)}${outline('M112 163l17 17 42-37', 10, 'none', c)}</g>`,
    `${outline('M86 82H59q0 50 43 50M170 82h27q0 50-43 50', 9)}${outline('M128 136v36M104 179h48', 13, 'none', paper)}${outline('M84 62h88v28c0 79-88 79-88 0Z', 6, c, c)}${outline('M125 83l-10 8 1 8 9-4-2 25h13l4-41h-11Z', 0, ink)}`,
    `${outline('M119 48h24m-12 0v14m45 17 13-14', 10)}<circle cx="128" cy="129" r="57" fill="${ink}" stroke="${c}" stroke-width="13"/>${outline('M128 95v35l26-26', 9)}<circle cx="128" cy="130" r="8" fill="${paper}"/>${outline('M40 105h14m-21 24h14m-6 24h13', 7, 'none', c)}`,
    `${outline('M67 162C33 97 105 63 143 65Q172 65 152 92L121 113C95 141 141 146 169 119C194 97 210 126 187 156Q133 198 67 162Z', 16, 'none', c)}${outline('M107 165l-2 17', 6, 'none', paper)}<circle cx="72" cy="94" r="15" fill="${paper}" stroke="${ink}" stroke-width="6"/>`,
    `${outline('M128 53l63 27-9 62-54 49-54-49-9-62Z', 9, ink, c)}${outline('M94 117l34-27 34 27m-62 26 28-23 28 23', 12, 'none', paper)}`,
    `<g transform="translate(16) skewX(-8)">${outline('M61 106l25-22h12v80', 20)}${outline('M130 108q0-25 24-25h8q24 0 24 25v33q0 26-24 26h-8q-24 0-24-26Z', 18, 'none', c)}${outline('M73 60h106M73 190h106', 6, 'none', c)}</g>`,
  ][index]
  const edges = Array.from(
    { length: 12 },
    (_, k) =>
      `<path transform="rotate(${k * 30} 128 127)" d="M128 28v10" stroke="${c}" stroke-width="3" opacity=".45"/>`,
  ).join('')
  const plate = `<path d="M128 13 228 57 217 164 128 240 39 164 28 57Z"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256"><defs><linearGradient id="g" x2=".25" y2="1"><stop stop-color="#36414b"/><stop offset="1" stop-color="#090e15"/></linearGradient><pattern id="lines" patternUnits="userSpaceOnUse" width="14" height="14" patternTransform="rotate(33)"><rect width="4" height="14" fill="#fff" opacity=".036"/></pattern></defs>
<rect width="256" height="256" fill="#0e141b"/><rect width="256" height="256" fill="url(#lines)"/><g transform="translate(0,6)" fill="#000" opacity=".65">${plate}</g>
<g fill="url(#g)" stroke="${c}" stroke-width="6" stroke-linejoin="round">${plate}</g>
<path fill="${c}" opacity=".10" d="M32 60 128 17 224 60 222 84 39 155Z"/>
<g transform="translate(128 122)scale(.91)translate(-128 -122)">${edges}${marks}</g>
<path fill="${c}" d="M109 209h12l-4 7h-12zm15 0h12l-4 7h-12zm15 0h12l-4 7h-12z"/>
</svg>`
}

export async function storeFiles(dir) {
  await mkdir(path.join(dir, 'achievements'), { recursive: true })
  await mkdir(path.join(dir, 'presence'), { recursive: true })
  let list = [
    'API Name\tName (EN)\tDescription (EN)\tНазвание (RU)\tОписание (RU)\tUnlocked\tLocked',
  ]
  for (const [i, entry] of table.entries()) {
    const id = entry[0]
    for (const locked of [false, true]) {
      const file = id + (locked ? '-locked' : '') + '.png'
      const png = new Resvg(emblem(i, entry.at(-1), locked)).render().asPng()
      await writeFile(path.join(dir, 'achievements', file), png)
    }
    list.push([...entry.slice(0, 5), id + '.png', id + '-locked.png'].join('\t'))
  }
  await writeFile(path.join(dir, 'achievements.tsv'), '\ufeff' + list.join('\n') + '\n')
  for (const [lang, row] of Object.entries(status)) {
    if (row.length !== states.length) throw Error('Missing ' + lang)
    const pairs = states.map((k, i) => '    "#Rover_' + k + '"    "' + row[i] + '"')
    const content = [
      '"lang"',
      '{',
      '  "Language" "' + lang + '"',
      '  "Tokens"',
      '  {',
      ...pairs,
      '  }',
      '}',
      '',
    ].join('\n')
    await writeFile(path.join(dir, 'presence', 'richpresence_' + lang + '.txt'), content)
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = path.resolve(process.argv[2] || path.join(root, '.tmp/rover-steam/partner'))
  await storeFiles(dir)
  console.log('6 achievements and 10 Steam overlay languages in ' + dir)
}
