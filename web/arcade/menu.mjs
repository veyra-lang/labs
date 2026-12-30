import { maps, modes, cast, weapons, quests, levels, teamNames, bindings, encore } from './i18n.mjs'
import { logo, ico } from './icons.mjs'
import { skins } from './cast.mjs'
import { flavors } from './blocks.mjs'
import { bill, shiftNote, tickets, orderSteps } from './order-menu.mjs'
import { syrupPanel, nightPanel, readBest } from './dusk.mjs'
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
  const { o, vm } = c
  const level = vm.e.tier(),
    xp = vm.a.progress[0]
  const mode = o.boss ? encore : modes[o.mode],
    map = o.boss ? { title: encore.arena } : maps[o.map]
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
    'LV' +
    ' ' +
    level +
    '</strong><span class="xp"><i style="width:' +
    (xp % 210) / 2.1 +
    '%"></i></span></span>' +
    ico('cup') +
    '</button>' +
    '<div class="tools">' +
    square('sound', o.sound ? 'sound' : 'mute', 'Sound') +
    square('settings', 'gear', 'Settings') +
    square('full', 'full', 'Fullscreen', 'fs') +
    '</div></header>' +
    '<div class="main-col"><div class="word">' +
    logo() +
    '</div><div class="picks">' +
    pick('mode', mode.icon, o.boss ? 'BOSS' : 'MODE', mode.title) +
    pick('map', 'pin', 'MAP', map.title) +
    '</div>' +
    '<button data-act="play" class="btn play">' +
    ico('play') +
    '<span>' +
    'PLAY' +
    '</span><small>' +
    (o.boss ? 'BOSS · ' : 'BOTS · ') +
    levels[o.level].toUpperCase() +
    '</small></button>' +
    '<div class="duskRow"><button class="btn dusk" data-act="night">' +
    ico('bolt') +
    '<span>After dark</span><small>' +
    (readBest().wave ? 'BEST · WAVE ' + readBest().wave : 'NEW') +
    '</small></button><button class="btn duskDay" data-act="nightly" title="One street a day. The same for everyone.">Daily</button></div>' +
    '<div class="duo">' +
    mainBtn('rooms', 'room', 'Friends', 'aqua') +
    mainBtn('heroes', 'gun', 'Loadout', 'lilac') +
    '</div>' +
    '<div class="minor"><button class="rushEntry" data-act="orders">Campaign · 50</button><button data-act="how">' +
    'How to play' +
    '</button><button data-act="records">' +
    'Challenges' +
    '</button></div></div>' +
    '<div class="hero-tabs">' +
    square('prevSkin', 'back', 'Previous hero') +
    '<button data-act="heroes">' +
    cast[o.skin].title +
    '</button>' +
    square('nextSkin', 'next', 'Next hero') +
    '</div>' +
    '<button data-act="source" class="source" title="' +
    'View Veyra source' +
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
    p = a.player
  const rows = Array.from({ length: s.population }, (_, i) => i).sort(
    (a, b) => e.rank(a) - e.rank(b),
  )
  const bonus = e.bottler()
  const names = bonus
    ? ['Player', 'Damage', 'Down', 'Vents', 'Score']
    : ['Player', 'Pops', 'Down', 'Help', 'Score']
  return (
    (bonus
      ? '<div class="total"><b class="mint">Seals ' +
        s.scoreA +
        '/3</b><b class="mango">' +
        (e.sealTime() / 60).toFixed(2) +
        ' s</b></div>'
      : e.together()
        ? '<div class="total"><b class="mint">' +
          teamNames[0] +
          ' ' +
          s.scoreA +
          '</b><b class="mango">' +
          s.scoreB +
          ' ' +
          teamNames[1] +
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
          cast[p.skin[i]].title +
          '</b> <small>' +
          (i === me ? 'YOU' : p.human[i] ? '#' + (i + 1) : 'BOT') +
          '</small></td><td>' +
          (bonus ? p.damage[i] : p.pops[i]) +
          '</td><td>' +
          p.falls[i] +
          '</td><td>' +
          (bonus ? p.bonus[i] : p.assists[i]) +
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
        'XP' +
        ' · ' +
        (bonus
          ? 'Team best ' + (a.progress[20] ? (a.progress[20] / 60).toFixed(2) + ' s' : '—')
          : 'Best streak ' + p.best[me]) +
        ' · ' +
        'Accuracy' +
        ' ' +
        Math.round((p.hits[me] * 100) / Math.max(1, p.shots[me])) +
        '%</div>'
      : '')
  )
}
function rooms(c) {
  const o = c.o,
    r = c.netInfo
  if (!r) {
    return (
      '<div class="stack">' +
      optionsRow(
        'transport',
        'Room type',
        [
          ['tabs', 'This browser'],
          ['lan', 'Server'],
        ],
        o.transport,
      ) +
      '<p>' +
      (o.transport === 'tabs'
        ? 'Open the same page in a second tab of this browser and enter the room code. Keep the host tab open.'
        : 'Everyone opens the page served by the same Fizz Riot host. The server comes with the game source.') +
      '</p>' +
      (o.boss
        ? '<p>Two seats. A bot takes the other role until your friend joins.</p>'
        : optionsRow(
            'team',
            'Team',
            [
              [-1, 'Auto'],
              [0, teamNames[0]],
              [1, teamNames[1]],
            ],
            o.team,
          )) +
      '<div class="infoBox"><b>' +
      (o.boss ? encore.title : modes[o.mode].title) +
      ' · ' +
      (o.boss ? encore.arena : maps[o.map].title) +
      '</b><small>' +
      (o.boss ? 'Break three seals together.' : 'Empty seats are filled by bots.') +
      '</small></div>' +
      mainBtn('createRoom', 'room', 'Create room', 'play') +
      '<div class="join"><input id="roomInput" aria-label="' +
      'Room code' +
      '" maxlength="6" placeholder="' +
      'CODE' +
      '" autocomplete="off" spellcheck="false">' +
      mainBtn('join', 'next', 'Join', 'aqua') +
      '</div>' +
      (o.transport === 'lan'
        ? '<details><summary>' +
          'How to host' +
          '</summary><p>' +
          'From the Veyra checkout, after building the page, run' +
          '</p><code>node web/arcade/server.mjs</code><p>http://127.0.0.1:8188/arcade/</p></details>'
        : '') +
      '</div>'
    )
  }
  return (
    '<div class="stack"><button data-act="copy" class="code">' +
    c.code +
    '<small>' +
    'Copy invite' +
    '</small></button>' +
    '<b>' +
    (r.config.boss ? encore.title : modes[r.config.mode].title) +
    ' · ' +
    (r.config.boss ? encore.arena : maps[r.config.map].title) +
    '</b>' +
    r.players
      .map(
        p =>
          '<div class="guest">' +
          face(p.skin) +
          ' ' +
          cast[p.skin].title +
          ' #' +
          (p.slot + 1) +
          (p.slot === r.me ? ' · YOU' : '') +
          '<span class="' +
          (p.team ? 'mango' : 'mint') +
          '">' +
          teamNames[p.team] +
          '</span></div>',
      )
      .join('') +
    (r.owner
      ? mainBtn('launch', 'play', 'Start match', 'play')
      : '<p>' + 'Waiting for the host to start.' + '</p>') +
    mainBtn('leave', 'back', 'Leave room') +
    '</div>'
  )
}
export function modal(c, name) {
  const { o, vm } = c
  let title = '',
    content = '',
    size = 'normal'
  if (name === 'syrup') {
    title = 'Wave ' + vm.s.night + ' cleared'
    size = 'syrupPick'
    content = syrupPanel(vm)
  } else if (c.night && name === 'result') {
    title = c.night.result.won ? 'Morning!' : 'Lights out'
    size = 'board'
    content = nightPanel(c, mainBtn)
  } else if (name === 'orders') {
    title = 'Counter Run'
    size = 'orderPanel'
    content = tickets(c, mainBtn)
  } else if (c.session && name === 'board') {
    title = 'Your stops'
    content = orderSteps(c)
  } else if (c.session && name === 'result') {
    title =
      vm.s.result === 0
        ? c.session.card.id === 50
          ? 'All shifts done!'
          : 'Order up!'
        : 'Shift over'
    content = bill(c, mainBtn)
  } else if (name === 'mode') {
    size = 'wide'
    title = 'Pick a mode'
    content =
      '<button class="option encore' +
      (o.boss ? ' selected' : '') +
      '" data-act="bottler">' +
      badge('bolt', 4) +
      '<span><b>Last Call · Co-op boss</b><small>Work the vent and fire at the gold valve. Swap roles after each seal.</small></span></button>' +
      '<div class="modes">' +
      modes
        .map(
          (m, i) =>
            '<button class="option ' +
            (!o.boss && o.mode === i ? 'selected' : '') +
            '" data-act="rule-' +
            i +
            '">' +
            badge(m.icon, i) +
            '<span><b>' +
            m.title +
            '</b><small>' +
            m.hint +
            '</small></span></button>',
        )
        .join('') +
      '</div>' +
      optionsRow(
        'level',
        o.boss ? 'Difficulty' : 'Bots',
        levels.map((a, i) => [i, a]),
        o.level,
      ) +
      (o.boss
        ? '<p>Two players, or one player with a bot.</p>'
        : optionsRow(
            'count',
            'Players',
            [2, 4, 6, 8, 10, 12].map(i => [i, i]),
            o.count,
          )) +
      optionsRow(
        'seconds',
        'Time limit',
        [
          [90, '1:30'],
          [150, '2:30'],
          [240, '4:00'],
        ],
        o.seconds,
      )
  } else if (name === 'map') {
    size = 'wide'
    title = o.boss ? 'Leave Last Call for an arena?' : 'Pick an arena'
    content =
      '<div class="maps">' +
      [5, 4, 0, 1, 2, 3]
        .map(
          i =>
            '<button class="arena tile' +
            i +
            (!o.boss && o.map === i ? ' selected' : '') +
            '" data-act="area-' +
            i +
            '"><div class="image" data-img="' +
            i +
            '">' +
            (c.covers[i] ? '<img alt="" src="' + c.covers[i] + '">' : ico('pin')) +
            '</div><b>' +
            maps[i].title +
            '</b><small>' +
            maps[i].hint +
            '</small></button>',
        )
        .join('') +
      '</div>' +
      mainBtn('area-6', 'reload', maps[6].title, 'aqua')
  } else if (name === 'heroes') {
    size = 'wardrobe'
    title = 'Loadout'
    content =
      '<div class="selection"><h3>' +
      cast[o.skin].title +
      '</h3><span>' +
      cast[o.skin].hint +
      '</span></div>' +
      '<div class="faces">' +
      cast
        .map(
          (m, i) =>
            '<button title="' +
            m.title +
            '" aria-label="' +
            m.title +
            '" class="' +
            (o.skin === i ? 'selected ' : '') +
            (vm.e.openSkin(i) ? '' : 'locked') +
            '" data-act="skin-' +
            i +
            '">' +
            face(i) +
            (vm.e.openSkin(i) ? '' : '<small>' + 'LV ' + vm.e.required(i) + '</small>') +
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
            w.title +
            '</button>',
        )
        .join('') +
      '</div><p>' +
      weapons[o.gun].hint +
      '</p>' +
      mainBtn('close', 'check', 'Ready', 'play')
  } else if (name === 'records') {
    const p = vm.a.progress
    title = 'Challenges'
    size = 'wide'
    content =
      '<div class="summary">' +
      [
        [p[1], 'Matches'],
        [p[2], 'Wins'],
        [p[3], 'Pops'],
        [p[4], 'Assists'],
        [vm.e.tier(), 'Level'],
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
            q +
            '</span><b>' +
            current +
            '/' +
            needed +
            '</b></div>'
          )
        })
        .join('') +
      '</div><p>' +
      'Each challenge adds 80 XP. Your progress stays on this device.' +
      '</p>' +
      (p[19]
        ? '<div class="choiceRow">Last Call · ' +
          p[19] +
          ' wins<b>' +
          (p[20] / 60).toFixed(2) +
          ' s</b></div>'
        : '') +
      '<details><summary>' +
      'Personal bests by mode' +
      '</summary>' +
      modes
        .map((m, i) => '<div class="choiceRow">' + m.title + '<b>' + p[11 + i] + '</b></div>')
        .join('') +
      '</details>'
  } else if (name === 'rooms') {
    title = 'Friends'
    content = rooms(c)
  } else if (name === 'settings') {
    title = 'Settings'
    const toggle = (key, label) =>
      optionsRow(
        key,
        label,
        [
          [0, 'Off'],
          [1, 'On'],
        ],
        +o[key],
      )
    content =
      optionsRow(
        'level',
        o.boss || vm.e.bottler() ? 'Difficulty' : 'Bots',
        levels.map((a, i) => [i, a]),
        o.level,
      ) +
      optionsRow(
        'quality',
        'Graphics',
        [
          [0, 'Fast'],
          [1, 'Auto'],
          [2, 'Sharp'],
        ],
        o.quality,
      ) +
      '<div class="renderSize"><span>' +
      'Rendered frame' +
      '</span><b id="renderSize">' +
      c.view.dimensions.join(' × ') +
      '</b></div>' +
      '<label class="choiceRow"><span>' +
      'Sensitivity' +
      '</span><input id="sensitivity" type="range" min="20" max="200" value="' +
      o.sensitivity +
      '"></label>' +
      toggle('sound', 'Effects') +
      toggle('touch', 'Touch controls') +
      (o.touch ? toggle('steady', 'Touch aim assist') : '') +
      toggle('reduced', 'Less motion') +
      (c.phase === 'menu' ? mainBtn('source', 'list', 'Veyra source') : '') +
      mainBtn('close', 'check', 'Done', 'aqua')
  } else if (name === 'how') {
    title = 'Controls'
    content =
      '<p>' +
      'Click to capture the mouse. Drag to turn if the cursor stays visible. On a touchscreen use the left pad to move and swipe the right side to aim.' +
      '</p><div class="bindings">' +
      bindings
        .map(row => '<div><kbd>' + row[0] + '</kbd><span>' + row[1] + '</span></div>')
        .join('') +
      '</div>' +
      '<p>' +
      'Walk into ladders to climb. Duck to crawl through vents. Jump pads launch you. Pick up hearts, shields and speed cans.' +
      '</p>'
  } else if (name === 'source') {
    title = o.boss ? 'Hold the vent' : 'Spawn protection'
    content =
      '<p>' +
      (o.boss
        ? 'Stand on the blue grate. Hold E or the gear button without firing. Keep it pressed to give your partner twice as long to hit the valve.'
        : 'On Easy you get 3.5 seconds to look around. Your first shot or throw ends it. The game runs at 60 steps per second.') +
      '</p><pre class="sourceSample" id="sample"></pre>' +
      mainBtn('download', 'down', 'Save the Veyra source', 'aqua') +
      (__RIOT_INSPECT__ || document.body.hasAttribute('data-kit')
        ? ''
        : '<a class="sourceKit" href="fizz-riot.zip" download="fizz-riot.zip">Full project · ZIP</a>') +
      '<p>Veyra Engine · MITNC-1.0 · Manrope · Russo One · Press Start 2P · fflate</p><details><summary>' +
      'Licences' +
      '</summary><pre id="notices"></pre></details>'
  } else if (name === 'pause') {
    title = c.net ? 'Match in progress' : 'Paused'
    content =
      '<div class="stack"><p>' +
      (c.session
        ? shiftNote(vm, c.session.card)
        : c.night
          ? 'Stand by a sign to light it. Each lit sign multiplies your coins. A popped fizzler bursts and can pop the next one.'
          : vm.e.bottler()
            ? encore.hint + ' Jump the low orange wave and crouch under the high purple one.'
            : modes[vm.s.mode].hint) +
      '</p>' +
      mainBtn('resume', 'play', 'Resume', 'play') +
      (c.session ? mainBtn('orders', 'list', 'Campaign · Tickets', 'aqua') : '') +
      mainBtn('how', 'list', 'Controls') +
      mainBtn('settings', 'gear', 'Settings') +
      (c.net ? mainBtn('copy', 'room', 'Copy invite') : mainBtn('restart', 'reload', 'Restart')) +
      mainBtn('leave', 'back', 'Back to lobby') +
      '</div>'
  } else if (name === 'board' || name === 'result') {
    size = 'board'
    const finish = name === 'result'
    title = !finish
      ? 'Scoreboard'
      : vm.s.result === -1
        ? 'Draw'
        : vm.e.won(c.me)
          ? vm.e.bottler()
            ? 'Bottler popped!'
            : 'Victory!'
          : 'Round over'
    content =
      standings(c, finish) +
      (finish &&
      vm.s.mode === 5 &&
      vm.s.result === 0 &&
      !vm.e.bottler() &&
      (!c.net || c.netInfo.owner)
        ? mainBtn('encore', 'bolt', 'Last Call · Face the boss', 'aqua encoreGo')
        : '') +
      (finish
        ? '<div class="duo">' +
          mainBtn('leave', 'back', 'Lobby') +
          (c.net && !c.netInfo.owner
            ? '<small>' + 'Waiting for a rematch' + '</small>'
            : mainBtn(c.net ? 'launch' : 'restart', 'reload', 'Rematch', 'play')) +
          '</div>'
        : '')
  }
  return (
    '<div class="shade ' +
    size +
    '"><section role="dialog" aria-modal="true" aria-labelledby="modalHeading" class="panel"><div class="panelHeader"><h2 id="modalHeading">' +
    title +
    '</h2>' +
    (name === 'result' || name === 'syrup' ? '' : square('close', 'close', 'Close')) +
    '</div><div class="panelBody">' +
    content +
    '</div></section></div>'
  )
}
