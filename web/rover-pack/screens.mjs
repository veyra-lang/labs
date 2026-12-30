// Looks of the rover, in the visual language of the game.
import { TRAILS, GLOWS, HORNS, unlocked } from './driver.mjs'

export function screens(host, pack) {
  const { h, icon } = host
  const me = () => pack.profile
  const head = (title, note = '') =>
    `<h1 class="title">${title}</h1>${note ? `<p class="note">${note}</p>` : ''}`
  const top = (to, label) => h.Xn(host.profile(), to, label)

  return {
    style() {
      const p = me()
      const row = (kind, title, list, art) =>
        `<h2 class="subhead">${title}</h2><div class="swatches">${list
          .map(x => {
            const open = unlocked(p, x)
            return `<button data-act="wear:${kind}:${x.id}" class="${p.looks[kind] === x.id ? 'on' : ''} ${open ? '' : 'shut'}" ${open ? '' : 'aria-disabled="true"'}>${art(x)}<b>${x.name}</b><small>${open ? '' : (x.from ?? 'Level ' + x.level)}</small></button>`
          })
          .join('')}</div>`
      return (
        top('garage', 'Garage') +
        `<div class="style-page scroll">${head('Style')}
        ${row('trail', 'Turbo trail', TRAILS, x => `<i class="ribbon" style="background:${x.colors ? `linear-gradient(90deg,${x.colors.concat('transparent').join(',')})` : 'repeating-linear-gradient(90deg,#fff5 0 6px,transparent 6px 12px)'}"></i>`)}
        ${row('glow', 'Underglow', GLOWS, x => `<i class="orb" style="--c:${x.color ?? '#444'}"></i>`)}
        ${row('horn', 'Horn', HORNS, () => `<i class="orb horn">${icon('audio')}</i>`)}</div>`
      )
    },
  }
}
