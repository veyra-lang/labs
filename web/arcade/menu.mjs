import { maps, modes, cast, weapons, quests, levels, teamNames, bindings } from './i18n.mjs'
import { logo, ico } from './icons.mjs'
import { skins } from './cast.mjs'
import { flavors } from './blocks.mjs'
export const at = (state, a, b) => (state.ru ? b : a)
const hex = c => '#' + c.toString(16).padStart(6, '0')
const arrow = () => '<span class="arr">' + ico('next') + '</span>'
const badge = (name, i) => '<span class="badge c' + i + '">' + ico(name) + '</span>'
const square = (action, icon, label, cls = '') =>
  '<button class="square ' +
  cls +
  '" data-act="' +
  action +
  '" aria-label="' +
  label +
  '" title="' +
  label +
  '">' +
  ico(icon) +
  '</button>'
const mainBtn = (action, icon, label, klass = '') =>
  '<button class="btn ' +
  klass +
  '" data-act="' +
  action +
  '">' +
  (icon ? ico(icon) : '') +
  '<span>' +
  label +
  '</span></button>'
function face(i) {
  const [fur, cream, shadow, trim] = skins[i].map(hex)
  return (
    '<svg class="face" viewBox="0 0 16 16" aria-hidden="true"><path fill="' +
    shadow +
    '" d="M1 1h4v4H1zM11 1h4v4h-4z"/><path fill="' +
    fur +
    '" d="M2 3h12v2h2v8h-2v2H2v-2H0V5h2z"/><path fill="' +
    cream +
    '" d="M4 10h8v4H4z"/><path fill="#18152d" d="M3 7h2v3H3zM11 7h2v3h-2zM7 10h2v2H7z"/><path fill="' +
    (i === 0 ? '#29e6ef' : trim) +
    '" d="M2 4h12v2H2z"/></svg>'
  )
}
export function home(c) {
  const { o, vm } = c,
    L = +c.ru,
    t = (a, b) => (L ? b : a)
  const level = vm.e.tier(),
    xp = vm.a.progress[0]
  const mode = modes[o.mode],
    map = maps[o.map]
  const pick = (key, icon, label, value) =>
    '<button class="pick" data-act="' +
    key +
    '">' +
    badge(icon, key === 'mode' ? 0 : 1) +
    '<span><small>' +
    label +
    '</small><b>' +
    value +
    '</b></span>' +
    arrow() +
    '</button>'
  return (
    '<div class="home"><header><button class="profile" data-act="records">' +
    face(o.skin) +
    '<span><strong>' +
    t('LV', 'УР') +
    ' ' +
    level +
    '</strong><span class="xp"><i style="width:' +
    (xp % 210) / 2.1 +
    '%"></i></span></span>' +
    ico('cup') +
    '</button>' +
    '<div class="tools"><button class="square lang" data-act="language">' +
    t('RU', 'EN') +
    '</button>' +
    square('sound', o.sound ? 'sound' : 'mute', t('Sound', 'Звук')) +
    square('settings', 'gear', t('Settings', 'Настройки')) +
    square('full', 'full', t('Fullscreen', 'Во весь экран'), 'fs') +
    '</div></header>' +
    '<div class="main-col"><div class="word">' +
    logo() +
    '</div><div class="picks">' +
    pick('mode', mode[4], t('MODE', 'РЕЖИМ'), mode[L]) +
    pick('map', 'pin', t('MAP', 'КАРТА'), map[L]) +
    '</div>' +
    '<button data-act="play" class="btn play">' +
    ico('play') +
    '<span>' +
    t('PLAY', 'ИГРАТЬ') +
    '</span><small>' +
    t('VS BOTS', 'С БОТАМИ') +
    '</small></button>' +
    '<div class="duo">' +
    mainBtn('rooms', 'room', t('Friends', 'Друзья'), 'aqua') +
    mainBtn('heroes', 'gun', t('Loadout', 'Арсенал'), 'lilac') +
    '</div>' +
    '<div class="minor"><button data-act="how">' +
    t('How to play', 'Управление') +
    '</button><button data-act="records">' +
    t('Challenges', 'Испытания') +
    '</button></div></div>' +
    '<div class="hero-tabs">' +
    square('prevSkin', 'back', t('Previous hero', 'Предыдущий герой')) +
    '<button data-act="heroes">' +
    cast[o.skin][L] +
    '</button>' +
    square('nextSkin', 'next', t('Next hero', 'Следующий герой')) +
    '</div>' +
    '<button data-act="source" class="source" title="' +
    t('View Veyra source', 'Открыть код на Veyra') +
    '"><svg viewBox="-4 1 46 46" aria-hidden="true" fill="currentColor"><path d="M19 19Q20 4 38 3L31 19Z"/><path d="M19 19Q20 4 38 3L31 19Z" transform="rotate(120 24 24)"/><path d="M19 19Q20 4 38 3L31 19Z" transform="rotate(240 24 24)"/></svg>Veyra</button></div>'
  )
}
function optionsRow(action, label, items, current) {
  return (
    '<div class="choiceRow"><b>' +
    label +
    '</b><div class="chips">' +
    items
      .map(
        ([id, text]) =>
          '<button class="chip ' +
          (id === current ? 'selected' : '') +
          '" data-act="' +
          action +
          '-' +
          id +
          '" aria-pressed="' +
          (id === current) +
          '">' +
          text +
          '</button>',
      )
      .join('') +
    '</div></div>'
  )
}
export function standings(c, finish = false) {
  const { vm, me } = c,
    { a, s, e } = vm,
    p = a.player,
    L = +c.ru,
    t = (a, b) => (L ? b : a)
  const rows = Array.from({ length: s.population }, (_, i) => i).sort(
    (a, b) => e.rank(a) - e.rank(b),
  )
  const names = [
    t('Player', 'Игрок'),
    t('Pops', 'Победы'),
    t('Down', 'Падения'),
    t('Help', 'Помощь'),
    t('Score', 'Очки'),
  ]
  return (
    (e.together()
      ? '<div class="total"><b class="mint">' +
        teamNames[0][L] +
        ' ' +
        s.scoreA +
        '</b><b class="mango">' +
        s.scoreB +
        ' ' +
        teamNames[1][L] +
        '</b></div>'
      : '') +
    '<table class="stand"><thead><tr>' +
    names.map(n => '<th>' + n + '</th>').join('') +
    '</tr></thead><tbody>' +
    rows
      .map(
        i =>
          '<tr class="' +
          (i === me ? 'mine ' : '') +
          (e.together() ? (p.team[i] ? 'orange' : 'blue') : '') +
          '"><td><b>' +
          face(p.skin[i]) +
          ' ' +
          cast[p.skin[i]][L] +
          '</b> <small>' +
          (i === me ? t('YOU', 'ТЫ') : p.human[i] ? '#' + (i + 1) : t('BOT', 'БОТ')) +
          '</small></td><td>' +
          p.pops[i] +
          '</td><td>' +
          p.falls[i] +
          '</td><td>' +
          p.assists[i] +
          '</td><td>' +
          p.total[i] +
          '</td></tr>',
      )
      .join('') +
    '</tbody></table>' +
    (finish
      ? '<div class="prize">+' +
        s.reward +
        ' ' +
        t('XP', 'опыта') +
        ' · ' +
        t('Best streak', 'Лучшая серия') +
        ' ' +
        p.best[me] +
        ' · ' +
        t('Accuracy', 'Точность') +
        ' ' +
        Math.round((p.hits[me] * 100) / Math.max(1, p.shots[me])) +
        '%</div>'
      : '')
  )
}
function rooms(c, L, t) {
  const o = c.o,
    r = c.netInfo
  if (!r) {
    return (
      '<div class="stack">' +
      optionsRow(
        'transport',
        t('Room type', 'Тип комнаты'),
        [
          ['tabs', t('This browser', 'Вкладки')],
          ['lan', t('Server', 'Сервер')],
        ],
        o.transport,
      ) +
      '<p>' +
      (o.transport === 'tabs'
        ? t(
            'Open the same page in a second tab of this browser and enter the room code. Keep the host tab open.',
            'Открой эту же страницу во второй вкладке того же браузера и введи код комнаты. Оставь вкладку ведущего открытой.',
          )
        : t(
            'Everyone opens the page served by the same Fizz Riot host. The server comes with the game source.',
            'Все открывают страницу одного сервера Fizz Riot. Сервер входит в исходный код игры.',
          )) +
      '</p>' +
      optionsRow(
        'team',
        t('Team', 'Команда'),
        [
          [-1, t('Auto', 'Авто')],
          [0, teamNames[0][L]],
          [1, teamNames[1][L]],
        ],
        o.team,
      ) +
      '<div class="infoBox"><b>' +
      modes[o.mode][L] +
      ' · ' +
      maps[o.map][L] +
      '</b><small>' +
      t('Empty seats are filled by bots.', 'Свободные места займут боты.') +
      '</small></div>' +
      mainBtn('createRoom', 'room', t('Create room', 'Создать комнату'), 'play') +
      '<div class="join"><input id="roomInput" aria-label="' +
      t('Room code', 'Код комнаты') +
      '" maxlength="6" placeholder="' +
      t('CODE', 'КОД') +
      '" autocomplete="off" spellcheck="false">' +
      mainBtn('join', 'next', t('Join', 'Войти'), 'aqua') +
      '</div>' +
      (o.transport === 'lan'
        ? '<details><summary>' +
          t('How to host', 'Как запустить сервер') +
          '</summary><p>' +
          t(
            'From the Veyra checkout, after building the page, run',
            'Из папки Veyra после сборки страницы запусти',
          ) +
          '</p><code>node web/arcade/server.mjs</code><p>http://127.0.0.1:8188/arcade/</p></details>'
        : '') +
      '</div>'
    )
  }
  return (
    '<div class="stack"><button data-act="copy" class="code">' +
    c.code +
    '<small>' +
    t('Copy invite', 'Скопировать приглашение') +
    '</small></button>' +
    '<b>' +
    modes[r.config.mode][L] +
    ' · ' +
    maps[r.config.map][L] +
    '</b>' +
    r.players
      .map(
        p =>
          '<div class="guest">' +
          face(p.skin) +
          ' ' +
          cast[p.skin][L] +
          ' #' +
          (p.slot + 1) +
          (p.slot === r.me ? t(' · YOU', ' · ТЫ') : '') +
          '<span class="' +
          (p.team ? 'mango' : 'mint') +
          '">' +
          teamNames[p.team][L] +
          '</span></div>',
      )
      .join('') +
    (r.owner
      ? mainBtn('launch', 'play', t('Start match', 'Начать матч'), 'play')
      : '<p>' + t('Waiting for the host to start.', 'Ждём старта от ведущего.') + '</p>') +
    mainBtn('leave', 'back', t('Leave room', 'Покинуть комнату')) +
    '</div>'
  )
}
export function modal(c, name) {
  const { o, vm } = c,
    L = +c.ru,
    t = (a, b) => (L ? b : a)
  let title = '',
    content = '',
    size = 'normal'
  if (name === 'mode') {
    size = 'wide'
    title = t('Pick a mode', 'Выбери режим')
    content =
      '<div class="modes">' +
      modes
        .map(
          (m, i) =>
            '<button class="option ' +
            (o.mode === i ? 'selected' : '') +
            '" data-act="rule-' +
            i +
            '">' +
            badge(m[4], i) +
            '<span><b>' +
            m[L] +
            '</b><small>' +
            m[L + 2] +
            '</small></span></button>',
        )
        .join('') +
      '</div>' +
      optionsRow(
        'level',
        t('Bots', 'Боты'),
        levels.map((a, i) => [i, a[L]]),
        o.level,
      ) +
      optionsRow(
        'count',
        t('Players', 'Игроки'),
        [2, 4, 6, 8, 10, 12].map(i => [i, i]),
        o.count,
      ) +
      optionsRow(
        'seconds',
        t('Time limit', 'Время игры'),
        [
          [90, '1:30'],
          [150, '2:30'],
          [240, '4:00'],
        ],
        o.seconds,
      )
  } else if (name === 'map') {
    size = 'wide'
    title = t('Pick an arena', 'Выбери арену')
    content =
      '<div class="maps">' +
      [5, 4, 0, 1, 2, 3]
        .map(
          i =>
            '<button class="arena tile' +
            i +
            (o.map === i ? ' selected' : '') +
            '" data-act="area-' +
            i +
            '"><div class="image" data-img="' +
            i +
            '">' +
            (c.covers[i] ? '<img alt="" src="' + c.covers[i] + '">' : ico('pin')) +
            '</div><b>' +
            maps[i][L] +
            '</b><small>' +
            maps[i][L + 2] +
            '</small></button>',
        )
        .join('') +
      '</div>' +
      mainBtn('area-6', 'reload', maps[6][L], 'aqua')
  } else if (name === 'heroes') {
    size = 'wardrobe'
    title = t('Loadout', 'Арсенал')
    content =
      '<div class="selection"><h3>' +
      cast[o.skin][L] +
      '</h3><span>' +
      cast[o.skin][L + 2] +
      '</span></div>' +
      '<div class="faces">' +
      cast
        .map(
          (m, i) =>
            '<button title="' +
            m[L] +
            '" aria-label="' +
            m[L] +
            '" class="' +
            (o.skin === i ? 'selected ' : '') +
            (vm.e.openSkin(i) ? '' : 'locked') +
            '" data-act="skin-' +
            i +
            '">' +
            face(i) +
            (vm.e.openSkin(i) ? '' : '<small>' + t('LV ', 'УР ') + vm.e.required(i) + '</small>') +
            '</button>',
        )
        .join('') +
      '</div>' +
      '<div class="guns">' +
      weapons
        .map(
          (w, i) =>
            '<button class="gun ' +
            (o.gun === i ? 'selected' : '') +
            '" data-act="gun-' +
            i +
            '"><i style="color:' +
            hex(flavors[i]) +
            '">' +
            ico('gun') +
            '</i>' +
            w[L] +
            '</button>',
        )
        .join('') +
      '</div><p>' +
      weapons[o.gun][L + 2] +
      '</p>' +
      mainBtn('close', 'check', t('Ready', 'Готово'), 'play')
  } else if (name === 'records') {
    const p = vm.a.progress
    title = t('Challenges', 'Испытания')
    size = 'wide'
    content =
      '<div class="summary">' +
      [
        [p[1], t('Matches', 'Матчи')],
        [p[2], t('Wins', 'Победы')],
        [p[3], t('Pops', 'Хлопки')],
        [p[4], t('Assists', 'Помощь')],
        [vm.e.tier(), t('Level', 'Уровень')],
      ]
        .map(v => '<span><b>' + v[0] + '</b>' + v[1] + '</span>')
        .join('') +
      '</div>' +
      '<div class="tasks">' +
      quests
        .map((q, i) => {
          const done = vm.e.awarded(i),
            needed = vm.e.targetFor(i),
            current = Math.min(needed, vm.e.challenge(i))
          return (
            '<div class="task ' +
            (done ? 'done' : '') +
            '">' +
            ico(done ? 'check' : 'star') +
            '<span>' +
            q[L] +
            '</span><b>' +
            current +
            '/' +
            needed +
            '</b></div>'
          )
        })
        .join('') +
      '</div><p>' +
      t(
        'Each challenge adds 80 XP. Your progress stays on this device.',
        'За каждое испытание начисляется 80 очков опыта. Прогресс хранится на этом устройстве.',
      ) +
      '</p>' +
      '<details><summary>' +
      t('Personal bests by mode', 'Личные рекорды по режимам') +
      '</summary>' +
      modes
        .map((m, i) => '<div class="choiceRow">' + m[L] + '<b>' + p[11 + i] + '</b></div>')
        .join('') +
      '</details>'
  } else if (name === 'rooms') {
    title = t('Friends', 'Друзья')
    content = rooms(c, L, t)
  } else if (name === 'settings') {
    title = t('Settings', 'Настройки')
    const toggle = (key, label) =>
      optionsRow(
        key,
        label,
        [
          [0, t('Off', 'Выкл')],
          [1, t('On', 'Вкл')],
        ],
        +o[key],
      )
    content =
      optionsRow(
        'quality',
        t('Detail', 'Детализация'),
        [
          [0, t('Fast', 'Низкая')],
          [1, t('Pixel', 'Пиксели')],
          [2, t('Sharp', 'Чётко')],
        ],
        o.quality,
      ) +
      '<label class="choiceRow"><span>' +
      t('Sensitivity', 'Чувствительность') +
      '</span><input id="sensitivity" type="range" min="20" max="200" value="' +
      o.sensitivity +
      '"></label>' +
      toggle('sound', t('Effects', 'Звуки')) +
      toggle('touch', t('Touch controls', 'Сенсорное управление')) +
      (o.touch ? toggle('steady', t('Touch aim assist', 'Помощь при прицеливании')) : '') +
      toggle('reduced', t('Less motion', 'Меньше движения')) +
      optionsRow(
        'language',
        t('Language', 'Язык'),
        [
          [0, 'English'],
          [1, 'Русский'],
        ],
        L,
      ) +
      (c.phase === 'menu' ? mainBtn('source', 'list', t('Veyra source', 'Код на Veyra')) : '') +
      mainBtn('close', 'check', t('Done', 'Готово'), 'aqua')
  } else if (name === 'how') {
    title = t('Controls', 'Управление')
    content =
      '<p>' +
      t(
        'Click to capture the mouse. Drag to turn if the cursor stays visible. On a touchscreen use the left pad to move and swipe the right side to aim.',
        'Нажми на игру, чтобы захватить мышь. Если курсор остался на экране, веди мышью с зажатой кнопкой. На сенсорном экране двигайся левым стиком, целься касанием справа.',
      ) +
      '</p><div class="bindings">' +
      bindings
        .map(row => '<div><kbd>' + row[0] + '</kbd><span>' + row[L + 1] + '</span></div>')
        .join('') +
      '</div>' +
      '<p>' +
      t(
        'Walk into ladders to climb. Duck to crawl through vents. Jump pads launch you. Pick up hearts, shields and speed cans.',
        'Двигайся к лестнице, чтобы подняться. В вентиляции присядь. На трамплине взлетишь. Собирай сердечки, щиты и банки ускорения.',
      ) +
      '</p>'
  } else if (name === 'source') {
    title = 'Fizz Riot × Veyra'
    content =
      '<p>' +
      t(
        'The arenas, controls, bot decisions, movement, collisions, blasters and match rules run in the same Veyra module on each host.',
        'Арены, управление, решения ботов, движение, столкновения, бластеры и правила матча работают в одном модуле Veyra.',
      ) +
      '</p>' +
      mainBtn('download', 'down', t('Save the Veyra source', 'Сохранить код на Veyra'), 'aqua') +
      '<p>MITNC-1.0 · Manrope · Russo One · Press Start 2P · Three.js</p><details><summary>' +
      t('Licences', 'Лицензии') +
      '</summary><pre id="notices"></pre></details>'
  } else if (name === 'pause') {
    title = c.net ? t('Match in progress', 'Матч продолжается') : t('Paused', 'Пауза')
    content =
      '<div class="stack"><p>' +
      modes[vm.s.mode][L + 2] +
      '</p>' +
      mainBtn('resume', 'play', t('Resume', 'Вернуться'), 'play') +
      mainBtn('how', 'list', t('Controls', 'Управление')) +
      mainBtn('settings', 'gear', t('Settings', 'Настройки')) +
      (c.net
        ? mainBtn('copy', 'room', t('Copy invite', 'Скопировать приглашение'))
        : mainBtn('restart', 'reload', t('Restart', 'Заново'))) +
      mainBtn('leave', 'back', t('Back to lobby', 'В меню')) +
      '</div>'
  } else if (name === 'board' || name === 'result') {
    size = 'board'
    const finish = name === 'result'
    title = !finish
      ? t('Scoreboard', 'Таблица')
      : vm.s.result === -1
        ? t('Draw', 'Ничья')
        : vm.e.won(c.me)
          ? t('Victory!', 'Победа!')
          : t('Round over', 'Матч окончен')
    content =
      standings(c, finish) +
      (finish
        ? '<div class="duo">' +
          mainBtn('leave', 'back', t('Lobby', 'Меню')) +
          (c.net && !c.netInfo.owner
            ? '<small>' + t('Waiting for a rematch', 'Ждём реванша') + '</small>'
            : mainBtn(c.net ? 'launch' : 'restart', 'reload', t('Rematch', 'Реванш'), 'play')) +
          '</div>'
        : '')
  }
  return (
    '<div class="shade ' +
    size +
    '"><section role="dialog" aria-modal="true" aria-labelledby="modalHeading" class="panel"><div class="panelHeader"><h2 id="modalHeading">' +
    title +
    '</h2>' +
    (name === 'result' ? '' : square('close', 'close', t('Close', 'Закрыть'))) +
    '</div><div class="panelBody">' +
    content +
    '</div></section></div>'
  )
}
