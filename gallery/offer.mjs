// A short choice between two moments of play: three cards, one pick.
// The game owns the offers. Keys 1 to 3 pick a card.
import { tones } from './tones.mjs'

const svg = path =>
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
  path +
  '"/></svg>'

export function offerSheet(id) {
  const sheet = document.createElement('dialog')
  sheet.className = 'offerSheet'
  sheet.id = id
  sheet.setAttribute('aria-labelledby', id + 'Title')
  document.body.append(sheet)
  sheet.addEventListener('cancel', ev => ev.preventDefault())
  sheet.addEventListener('keydown', ev => {
    ev.stopPropagation()
    if (/^Digit[123]$/.test(ev.code)) sheet.querySelectorAll('.offer')[ev.code.at(-1) - 1]?.click()
  })
  return {
    get open() {
      return sheet.open
    },
    close() {
      if (sheet.open) sheet.close()
    },
    // cards are [path, name, text]. pick(i) answers false to refuse a card.
    show({ label, title, cards, pick, extra }) {
      sheet.replaceChildren()
      const small = document.createElement('small'),
        head = document.createElement('h2'),
        row = document.createElement('div')
      small.textContent = label
      head.id = id + 'Title'
      head.textContent = title
      row.className = 'offers'
      cards.forEach(([path, name, text], i) => {
        const b = document.createElement('button')
        b.className = 'offer'
        b.innerHTML = svg(path) + '<b></b><span></span>'
        b.children[1].textContent = name
        b.children[2].textContent = text
        b.onclick = () => {
          if (pick(i) === false) return
          tones.play('coin')
          if (sheet.open) sheet.close()
        }
        row.append(b)
      })
      sheet.append(small, head, row)
      if (extra) {
        const more = document.createElement('button')
        more.className = 'offerExtra'
        more.textContent = extra.text
        more.disabled = !!extra.disabled
        more.onclick = extra.run
        sheet.append(more)
      }
      if (!sheet.open) sheet.showModal()
      row.firstChild?.focus({ preventScroll: true })
    },
  }
}
