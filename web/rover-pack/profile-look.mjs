import { LINES, engine, tire } from './upgrades.mjs'
import { full, item } from './flag.mjs'
import { engineLabel } from './engine-label.mjs'
import { partPicture } from './part-pictures.mjs'
import { moduleOf } from './modules.mjs'
import { visibleKit, checkedWrap } from './public-rover.mjs'
import { esc } from './hud.mjs'

export function appearance(host, state) {
  const { row, who, self } = state
  const room = !!row?.driver
  const mine = !!(self || row?.mine)
  const source = mine
    ? host.profile().kit
    : room && row.loadout
      ? row.loadout
      : (who?.loadout ?? row?.loadout)
  const kit = visibleKit(source ?? { skin: row?.skin, kind: row?.kind })
  kit.kind ??= visibleKit(row).kind ?? 'courier'
  const origin = mine
    ? 'Your garage'
    : !kit.build
      ? 'Factory preview'
      : room
        ? 'In this room'
        : who?.showcase
          ? 'Active rover'
          : 'Last online rover'
  return { kit, origin, mine, room }
}

export async function driverPaint(host, pack, state) {
  const { mine, room } = appearance(host, state)
  if (mine) return host.paint3d?.worn?.() ?? null
  if (room) {
    const live = () =>
      pack.net.room?.players.find(
        p => p.id === state.row.driver && (!state.tag || p.tag === state.tag),
      )
    const sheet = live()?.sheet
    if (Number.isInteger(sheet)) {
      const data = await pack.net.paint(sheet)
      if (data && live()?.sheet === sheet) return pack.paint3d.receive(data)
    }
    return null
  }
  const who = state.who
  if (!who || who.tag !== state.tag) return null
  if (state.photo?.stamp === who.wrap && state.photo?.pending) return state.photo.pending
  const photo = { stamp: who.wrap }
  state.photo = photo
  photo.pending = loadPublic(host, pack, state, who, photo)
  return photo.pending
}
async function loadPublic(host, pack, state, who, photo) {
  const valid = () =>
    state.root?.isConnected && state.photo === photo && state.who?.wrap === who.wrap
  const art = who.stickers ? await pack.paint3d.receive({ code: who.stickers, pics: [] }) : null
  if (!valid() || !who.wrap || !pack.net.state.features.showcase) return art
  try {
    const result = await pack.net.publicWrap(state.tag, who.wrap)
    const src = checkedWrap(result?.image)
    if (!src || !valid()) return art
    const atlas = await host.paint3d.load(src)
    return valid() ? { ...art, atlas } : art
  } catch {
    return art
  }
}

export function equipment(host, kit, inspect = false) {
  const b = kit.build
  if (!b) return '<p class="pilot-note">No recorded build. The preview uses factory equipment.</p>'
  const e = engine(b.engine),
    flag = full(kit.flag)
  const part = (key, picture, name, value, extra = '') => {
    const interactive = inspect && key !== 'module'
    const tag = interactive ? 'button' : 'div'
    const symbol =
      key === 'wheels'
        ? '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="2"/>'
        : key === 'springs'
          ? '<path d="M12 1v4m0 14v4M6 5h12L6 9l12 2-12 3 12 2-12 3h12"/>'
          : ''
    const icon = symbol
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round">' +
        symbol +
        '</svg>'
      : null
    return (
      '<' +
      tag +
      ' class="show-part" ' +
      (interactive ? 'data-part="' + key + '" aria-pressed="false"' : '') +
      '>' +
      (picture
        ? partPicture(host, picture)
        : '<i class="part-picture badge">' +
          (icon ?? host.icon(key === 'flag' ? 'race' : 'star')) +
          '</i>') +
      '<span><small>' +
      esc(name) +
      '</small><b>' +
      esc(value) +
      '</b>' +
      (extra ? '<small>' + esc(extra) + '</small>' : '') +
      '</span></' +
      tag +
      '>'
    )
  }
  return (
    '<div class="show-parts">' +
    part(
      'engine',
      b.engine + ':' + b.stage,
      'Engine',
      engineLabel(e.name, b.stage),
      e.steps[b.stage].name,
    ) +
    part('tires', 'tires:' + b.tire, 'Tires', tire(b.tire).name) +
    (!b.springs ? part('springs', null, 'Suspension', 'Factory') : '') +
    (!b.wheels ? part('wheels', null, 'Wheels', 'Factory') : '') +
    LINES.filter(l => b[l.id])
      .map(l =>
        part(l.id, l.id + ':' + b[l.id], l.name, l.steps[b[l.id] - 1].name, 'Tier ' + b[l.id]),
      )
      .join('') +
    part(
      'flag',
      null,
      'Flag',
      item('shape', flag.shape).name,
      item('ink', flag.ink).name +
        ' · ' +
        item('beat', flag.beat).name +
        (flag.glow === 'same' ? '' : ' · ' + item('glow', flag.glow).name + ' light'),
    ) +
    (b.module
      ? part(
          'module',
          null,
          'Module',
          moduleOf(b.module).name,
          moduleOf(b.module).plus + ' · ' + moduleOf(b.module).trade,
        )
      : '') +
    '</div>'
  )
}
