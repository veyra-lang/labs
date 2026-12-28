// The same host subtree is used for the initial mount in all four renderers.
// The direct implementation then edits its retained native controls.
type Order = { seats: string; meal: boolean }
type Action = { input: (e: Event) => void; meal: () => void }
type Props = Record<string, unknown>
type Builder = (tag: string, props: Props | null, ...children: (Element | string)[]) => Element

export function totals({ seats, meal }: Order) {
  const n = Number(seats)
  const amount = Number.isSafeInteger(n) && n >= 1 && n <= 99 ? n : 0
  const subtotal = amount * 18
  const discount = amount >= 8 ? amount * 2 : 0
  const extra = meal ? amount * 4 : 0
  return { subtotal, discount, extra, total: subtotal - discount + extra }
}

export function reservation(h: Builder, order: Order, action: Action) {
  const amount = totals(order)
  return h(
    'section',
    { className: 'fare' },
    h('h3', null, 'Group fare'),
    h(
      'label',
      null,
      'Passengers',
      h('input', {
        type: 'text',
        inputMode: 'numeric',
        maxLength: 2,
        value: order.seats,
        onInput: action.input,
      }),
    ),
    h(
      'button',
      { type: 'button', 'aria-pressed': order.meal, onClick: action.meal },
      'Include meals',
    ),
    h(
      'dl',
      null,
      h('dt', null, 'Tickets'),
      h('dd', null, '$' + amount.subtotal),
      h('dt', null, 'Group saving'),
      h('dd', null, '$' + amount.discount),
      h('dt', null, 'Meals'),
      h('dd', null, '$' + amount.extra),
    ),
    h('output', { 'aria-label': 'Total fare' }, 'Total $' + amount.total),
  )
}

export function forecast(h: Builder, week: number, shift: () => void) {
  return h(
    'figure',
    null,
    h('figcaption', null, 'Seat availability · week ' + (week + 1)),
    h(
      'svg',
      { 'aria-hidden': 'true', viewBox: '0 0 280 60' },
      ...Array.from({ length: 14 }, (_, day) => {
        const n = 12 + ((day * 13 + week * 7) % 46)
        return h('rect', {
          key: day,
          x: day * 20 + 2,
          y: 60 - n,
          width: 16,
          height: n,
          fill: '#38627e',
        })
      }),
    ),
    h('button', { type: 'button', onClick: shift }, 'Next week'),
  )
}

function make(tag: string, props: Props | null, ...children: (Element | string)[]) {
  const element = ['rect', 'svg'].includes(tag)
    ? document.createElementNS('http://www.w3.org/2000/svg', tag)
    : document.createElement(tag)
  for (const [name, value] of Object.entries(props ?? {})) {
    if (name === 'key') continue
    if (name === 'onInput' || name === 'onClick')
      element.addEventListener(name.slice(2).toLowerCase(), value as EventListener)
    else element.setAttribute(name === 'className' ? 'class' : name, String(value))
  }
  element.append(...children)
  return element
}

export function directEditor(host: HTMLElement, done: () => void) {
  const order = { seats: '4', meal: false }
  let week = 0,
    chartRenders = 1
  const input = (event: Event) => {
    order.seats = (event.currentTarget as HTMLInputElement).value
    refresh()
  }
  const meal = () => {
    order.meal = !order.meal
    refresh()
  }
  const shift = () => {
    week++
    chartRenders++
    chart.querySelector('figcaption')!.textContent = 'Seat availability · week ' + (week + 1)
    chart.querySelectorAll('rect').forEach((el, day) => {
      const n = 12 + ((day * 13 + week * 7) % 46)
      el.setAttribute('y', String(60 - n))
      el.setAttribute('height', String(n))
    })
    done()
  }
  const form = reservation(make, order, { input, meal })
  const chart = forecast(make, week, shift)
  const [base, saving, add] = Array.from(form.querySelectorAll('dd'))
  const total = form.querySelector('output')!,
    button = form.querySelector('button')!
  const set = (el: Element, text: string) => {
    const node = el.firstChild!
    if (node.nodeValue !== text) node.nodeValue = text
  }
  function refresh() {
    const amount = totals(order)
    set(base, '$' + amount.subtotal)
    set(saving, '$' + amount.discount)
    set(add, '$' + amount.extra)
    set(total, 'Total $' + amount.total)
    if (button.getAttribute('aria-pressed') !== String(order.meal))
      button.setAttribute('aria-pressed', String(order.meal))
    done()
  }
  host.replaceChildren(make('article', null, form, chart))
  return {
    renders: () => chartRenders,
    unmount() {
      form.querySelector('input')!.removeEventListener('input', input)
      button.removeEventListener('click', meal)
      chart.querySelector('button')!.removeEventListener('click', shift)
      host.replaceChildren()
    },
  }
}
