import { cost } from './shop.mjs'
import { money } from './decals.mjs'
import { esc } from './hud.mjs'
import { MODULES, moduleOf, needsTurbo, progressOf } from './modules.mjs'

// An enamel icon on a replaceable, keyed cartridge. Keep the symbols legible
// in the tiny vertical list as well as on the large, selected part.
const paths = {
  launch:
    'M11 42L31 21M24 20L35 9L55 7L53 27L42 38L24 20ZM37 34L35 47L26 55L25 39M29 24L14 25L22 16L33 15M12 52L20 44M6 38L14 30M25 51L29 47M40 19L43 22',
  stretch: 'M11 12H26L39 32L26 52H11L24 32ZM36 12L50 12L62 32L50 52L36 52L49 32Z',
  rain: 'M31 5Q49 25 49 36A18 18 0 0 1 13 36Q13 25 31 5ZM22 36Q22 43 30 45M46 8L56 19M9 13L4 20',
  rally:
    'M12 5L6 58M52 5L58 58M17 30L29 17V8L17 19M47 30L35 17V8L47 19M16 54L29 41V32L17 44M48 54L35 41V32L47 44',
  slipstream:
    'M6 16H35C50 16 44 3 38 8M3 28H49C66 28 56 11 50 18M9 40H45C60 40 49 57 44 50M21 51H33',
  snow: 'M32 3V61M8 18L56 46M8 46L56 18M23 9L32 17L41 9M23 55L32 47L41 55M8 29L18 24L17 13M56 29L46 24L47 13M8 35L18 40L17 51M56 35L46 40L47 51',
  gold: 'M18 7L31 20L46 7M15 6L24 25M49 6L40 25M50 39A18 18 0 1 1 14 39A18 18 0 1 1 50 39ZM32 29L35 36L42 36L37 41L39 48L32 44L25 48L27 41L22 36H29Z',
  enduro:
    'M56 33A24 24 0 1 1 8 33A24 24 0 1 1 56 33ZM32 10V17M32 49V56M9 33H16M48 33H55M27 2H37M32 33L43 22',
  coil: 'M16 11L46 5M13 18L51 12L16 30L50 24L15 42L49 36L13 54L51 48M18 61L47 55',
  tour: 'M57 32A25 25 0 1 1 7 32A25 25 0 1 1 57 32ZM32 7C14 11 14 53 32 57C50 53 50 11 32 7ZM7 32H57M11 19Q32 24 53 19M11 45Q32 40 53 45',
}
export function chip(m) {
  const pins = Array.from(
    { length: 9 },
    (_, k) => `<path d="M${33 + 7 * k} 98v12" stroke-width="4" stroke="#ffcb76"/>`,
  ).join('')
  return `<svg class="module-chip" viewBox="0 0 122 115" style="--chip:${m.color}" aria-hidden="true">
 <path fill="#141b23" stroke="#8a939c" stroke-width="2" d="M14 6H94L108 20V92H99V104H23V92H14Z"/>
 <path fill="#525d68" d="M10 14H22V90H10ZM100 22H112V90H100Z"/>
 ${pins}
 <path fill="#2f3942" d="M16 8H92L106 22V89L94 101H16Z"/>
 <path d="M16 8H92L106 22V31L84 13H16Z" fill="#b6c6cf"/>
 <path fill="#151a22" d="M23 17H88L99 28V82L88 93H23Z"/>
 <path d="M23 17H88L99 28V82L88 93H23Z" stroke="var(--chip)" stroke-width="3" opacity=".88" fill="none"/>
 <path fill="var(--chip)" d="M23 61V17H74L32 22ZM99 52V82L88 93H48L86 87Z"/>
 <path transform="translate(29 22)" d="${paths[m.id]}" stroke="var(--chip)" fill="none" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>
 <path d="M19 40H9M19 48H9M19 56H9M19 64H9M19 72H9M103 40H113M103 48H113M103 56H113M103 64H113M103 72H113" stroke="#090d14" stroke-width="3"/>
 <path d="M31 103H91" stroke="#f8d083" stroke-width="2"/></svg>`
}

export function moduleShelf(host, pack) {
  const p = pack.profile
  const current = () => pack.garage.own.build
  const owns = m => (m.price ? pack.garage.own.modules[m.id] === true : p.modules[m.id] === true)
  const half = m =>
    m.price && !owns(m) && Object.values(pack.garage.fleet).some(g => g.modules[m.id] === true)
  const quote = m => cost(m.price, half(m))
  const left = () => host.profile().credits
  const equipped = () => moduleOf(current().module)
  const all = () => MODULES.filter(m => p.modules[m.id]).length
  let focus = MODULES[0]
  pack.acts.modules = () => {
    if (host.ui.querySelector('dialog[open]')) return
    const id = pack.garage.current
    const modal = document.createElement('dialog')
    modal.className = 'tuning'
    modal.setAttribute('aria-label', 'Modules')
    focus = equipped() ?? focus
    modal.innerHTML = `<header>
      <button aria-label="Back to garage" type="button" data-exit>${host.icon('back')} Garage</button>
      <strong data-balance></strong>
      </header>
      <div class="chip-title"><h2>Modules</h2><b data-total></b></div>
      <section class="module-layout">
        <div class="chip-rack scroll" aria-label="Module collection"></div>
        <div class="module-display">
          <div aria-live="polite" class="chip-spec"></div>
          <footer></footer>
        </div>
      </section>
      <aside>1 slot · Solo, Test run &amp; Own garage rooms</aside>`
    const $ = q => modal.querySelector(q)
    const card = m => {
      const { need, count } = progressOf(m, p, host.list.length)
      const fitted = m === equipped()
      return `<button data-module="${m.id}" data-state="${fitted ? 'on' : owns(m) ? 'owned' : m.price ? 'shop' : 'locked'}" type="button" aria-pressed="${m === focus}" style="--accent:${m.color}">
        ${chip(m)}<span>${m.name}</span>
        <small>${fitted ? host.icon('check') + ' Equipped' : owns(m) ? 'Owned' : m.price ? money(quote(m)) : host.icon('lock') + count + ' / ' + need}</small>
      </button>`
    }
    function draw(refresh = false) {
      const list = $('.chip-rack')
      if (refresh) {
        const y = list.scrollTop
        list.innerHTML = MODULES.map(card).join('')
        list.scrollTop = y
      }
      for (const key of list.children)
        key.setAttribute('aria-pressed', String(key.dataset.module === focus.id))
      const m = focus
      const { need, count } = progressOf(m, p, host.list.length)
      const own = owns(m),
        fitted = m === equipped(),
        missing = !own && !m.price
      const turbine = needsTurbo(m) && !current().turbine
      const short = quote(m) - left()
      $('[data-total]').textContent = all() + ' / ' + MODULES.length + ' collected'
      $('[data-balance]').innerHTML = money(left())
      const use = short > 0 && !own
      const piece = $('.chip-spec')
      piece.style.setProperty('--accent', m.color)
      const rarity = m.price ? 'Workshop' : 'Collector'
      piece.innerHTML = `<div class="chip-stand">${chip(m)}</div>
        <div class="chip-body">
          <small>${rarity} · ${esc(pack.garage.name)}</small>
          <h3>${m.name}</h3>
          <p>${m.plus}</p><p>${m.trade}</p>
          <div class="chip-goal">${missing ? `${m.goal}<div class="chip-progress"><progress value="${count}" max="${need}" aria-label="${m.goal}"></progress><b>${count} / ${need}</b></div>` : turbine ? 'Requires a turbine' : fitted ? 'Equipped' : half(m) ? 'Matching module · −50%' : equipped() ? `Replaces ${equipped().name}` : m.price ? '' : 'Unlocked for all rovers'}</div>
        </div>`
      piece.scrollTop = 0
      $('footer').innerHTML =
        `<button type="button" class="${missing ? 'tab' : 'action'}" data-fit ${missing ? 'disabled' : ''}>
        ${missing ? host.icon('lock') + ' Locked' : fitted ? 'Unequip' : turbine ? 'Choose turbine' : own ? 'Equip' : use ? `Earn ${money(short)} more` : `Buy &amp; Equip ${money(quote(m))}`}
      </button>`
      if (modal.open) keepSelected()
    }
    modal.onclick = e => {
      e.stopPropagation()
      const button = e.target.closest('button')
      if (button?.hasAttribute('data-exit') || e.target === modal) return modal.close()
      if (button?.dataset.module) {
        focus = moduleOf(button.dataset.module)
        return draw()
      }
      if (!button?.hasAttribute('data-fit') || id !== pack.garage.current) return
      const m = focus
      const remove = m === equipped()
      if (!remove && !owns(m) && !m.price) return
      if (!remove && needsTurbo(m) && !current().turbine) {
        modal.close()
        return pack.acts.upgrades()
      }
      const price = remove || owns(m) ? 0 : quote(m)
      if (left() < price) {
        modal.close()
        return pack.wallet({ ...m, price })
      }
      if (
        !pack.garage.change(
          () => {
            if (price) {
              host.profile().credits -= price
              pack.garage.own.modules[m.id] = true
              p.modules[m.id] = true
            }
            if (remove) delete current().module
            else current().module = m.id
          },
          false,
          price ? { type: 'module', id, key: m.id } : null,
        )
      ) {
        $('.chip-goal').textContent = 'Not saved. Check storage or reload.'
        return
      }
      if (price) host.jingle('unlock')
      draw(true)
      $('[data-fit]').focus({ preventScroll: true })
    }
    modal.onkeydown = e => e.stopPropagation()
    const keepSelected = () => {
      const rack = $('.chip-rack')
      const button = rack.querySelector('[aria-pressed=true]')
      if (!modal.open || !button) return
      const card = button.getBoundingClientRect()
      const box = rack.getBoundingClientRect()
      if (card.top < box.top) rack.scrollTop += card.top - box.top - 2
      else if (card.bottom > box.bottom) rack.scrollTop += card.bottom - box.bottom + 2
    }
    const resize = new ResizeObserver(keepSelected)
    resize.observe($('.chip-rack'))
    modal.onclose = () => {
      resize.disconnect()
      modal.remove()
    }
    host.ui.append(modal)
    draw(true)
    modal.showModal()
    keepSelected()
  }
}
