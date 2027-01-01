// The page Style > Flag: shape, colour, light and beat of the pennant. It works like
// the page of the upgrades: lines on the left, what one can choose below, and the
// rover wears at once what is selected, also what is not bought yet.
import { BEATS, GLOWS, INKS, PARTS, SHAPES, colours, full, item, open, tidy } from '../flag.mjs'
import { money } from '../decals.mjs'
import { beat, portrait } from './art.mjs'

const LINES = [
  { id: 'shape', name: 'Shape', list: SHAPES },
  { id: 'ink', name: 'Colour', list: INKS },
  { id: 'glow', name: 'Light', list: GLOWS },
  { id: 'beat', name: 'Beat', list: BEATS },
]
const num = money

export function desk(host, pack, page) {
  const { icon } = host
  const { $, button, credits } = page
  let line = 'shape'
  let tried = null // what the rover shows while the page is open
  const skin = () => host.profile().kit.skin
  const worn = () => full(pack.garage.own.flag)
  const look = () => tried ?? worn()
  const won = id => !!pack.profile.stickers[id]
  const mine = (part, id) => open(part, id, pack.profile.flags, won) || worn()[part] === id

  const swatch = (part, x) => {
    if (part === 'shape') return portrait(x.id)
    if (part === 'beat') return beat(x.id)
    const now = look()
    const c = colours(part === 'ink' ? { ink: x.id } : { ink: now.ink, glow: x.id }, skin())
    return part === 'ink'
      ? `<i class="flag-ink" style="--a:${c.ink}"></i>`
      : `<i class="flag-glow" style="--a:${c.glow}"></i>`
  }
  function chip(x) {
    const has = mine(line, x.id)
    const on = worn()[line] === x.id
    const foot = on ? icon('check') : has ? '' : x.prize ? icon('lock') + 'Prize' : num(x.price)
    return button(
      `flag-pick:${line}:${x.id}`,
      `${swatch(line, x)}<b>${x.name}</b><small>${foot}</small>`,
      'gear ' + (on ? 'worn' : has ? 'owned' : x.prize ? 'first' : 'buy'),
      `data-key="${x.id}" aria-pressed="${look()[line] === x.id}"`,
    )
  }
  const lines = () =>
    LINES.map(l => {
      const now = item(l.id, look()[l.id])
      return button(
        'flag-line:' + l.id,
        `<b>${l.name}</b><small>${now.name}</small>`,
        'bench-line',
        `data-line="${l.id}" aria-pressed="${l.id === line}"`,
      )
    }).join('')

  /** What the button under the picture does with the selected thing. */
  function offer() {
    const x = item(line, look()[line])
    if (worn()[line] === x.id) return { x, act: 'worn' }
    if (mine(line, x.id)) return { x, act: 'wear' }
    if (x.prize) return { x, act: 'prize' }
    const short = x.price - credits()
    return short > 0 ? { x, act: 'short', short } : { x, act: 'buy' }
  }
  function action({ x, act, short }) {
    if (act === 'worn') return button('flag-do', icon('check') + 'Equipped', 'action is-worn')
    if (act === 'prize') return `<p class="locked">${icon('lock')}${x.from}</p>`
    if (act === 'short') return button('flag-do', `Need ${num(short)} more`, 'action is-short')
    return button('flag-do', act === 'buy' ? `Buy &amp; Equip ${num(x.price)}` : 'Equip', 'action')
  }
  const NOTES = {
    ink: x => (x.id === 'livery' ? 'It follows the paint of your rover.' : ''),
    glow: x =>
      x.id === 'same' ? 'The lamp has the colour of the flag.' : 'Only the lamp has this colour.',
  }
  function note({ x }) {
    if (line === 'glow' && look().beat === 'off')
      return 'The lamp is off. Choose another beat to see it.'
    if (line === 'glow' && look().beat === 'rainbow') return 'The rainbow has all colours already.'
    return x.text ?? NOTES[line]?.(x) ?? ''
  }

  const self = {
    draw(whole) {
      $('.bench').dataset.line = 'flag-' + line
      $('.bench-lines').innerHTML = lines()
      if (whole) $('.bench-steps').innerHTML = PARTS[line].map(chip).join('')
      else
        for (const n of page.all('.gear'))
          n.setAttribute('aria-pressed', String(n.dataset.key === look()[line]))
      const o = offer()
      const text = note(o)
      $('.bench-info').innerHTML =
        `<h1 class="title">${o.x.name}</h1>${text ? `<p class="note">${text}</p>` : ''}${action(o)}`
      if (tried) pack.flag.show(tried, skin())
    },
    /** Off with what was only tried on. */
    rest() {
      if (!tried) return
      tried = null
      pack.flag.show(worn(), skin())
    },
    /** The camera looks at the flag, wherever this kind of rover carries it. */
    view() {
      const { pennant, up = 0 } = pack.types.mounts({ kind: pack.garage.kind })
      const aim = pennant[1] + up + 0.42
      const side = self.left ? 24 : -16
      return { see: side, far: 1.72, high: aim + 0.12, aim }
    },
    /** On the picture its mast stands to the left of the rover. */
    get left() {
      return pack.types.mounts({ kind: pack.garage.kind }).pennant[0] > 0.05
    },
    acts: {
      'flag-line'(id) {
        if (id === line) return
        // A thing that is neither bought nor worn stays on its own line.
        if (tried && !mine(line, tried[line])) tried[line] = worn()[line]
        line = id
        page.draw(true)
      },
      'flag-pick'(value, whole) {
        const [, part, id] = whole.split(':')
        if (!item(part, id)) return
        if (look()[part] === id && !page.tapped()) return self.acts['flag-do']()
        tried = { ...look(), [part]: id }
        page.draw(false)
      },
      'flag-do'() {
        const o = offer()
        if (o.act === 'worn') return
        if (o.act === 'short' || o.act === 'prize') return page.deny()
        const paid = o.act === 'buy'
        const next = tidy({ ...worn(), [line]: o.x.id })
        if (
          !pack.garage.change(
            () => {
              if (paid) {
                pack.profile.flags[line + ':' + o.x.id] = 1
                host.profile().credits -= o.x.price
              }
              if (next) pack.garage.own.flag = next
              else delete pack.garage.own.flag
            },
            false,
            paid ? { type: 'flag', id: pack.garage.current, key: line + ':' + o.x.id } : null,
          )
        )
          return
        if (paid) page.paid(o.x.price)
        else host.jingle('fit')
        pack.pit.flash()
        page.draw(true)
      },
    },
  }
  return self
}
