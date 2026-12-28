import {
  createElement as h,
  renderToString,
  hydrateRoot,
  useState,
  useId,
  useRef,
  useLayoutEffect,
} from '../../../packages/react/dom.mjs'

const order = ['A', 'B', 'C', 'D', 'E']
const controls = [
  ['Rotate keys', 'rotate'],
  ['Reverse keys', 'reverse'],
  ['Sort keys', 'sort'],
]
const initial = 'North loop'

function Counter({ label, ready }) {
  const [count, change] = useState(0)
  return h(
    'li',
    null,
    h(
      'button',
      {
        className: 'tag',
        type: 'button',
        disabled: !ready,
        'data-station': label,
        'data-used': count > 0,
        onClick: () => change(n => n + 1),
      },
      h('span', null, label),
      h('span', { className: 'tag-dot' }, ' · '),
      h('b', null, count),
    ),
  )
}
function Rack({ items, onMove }) {
  const [ready, set] = useState(false)
  useLayoutEffect(() => {
    set(true)
  }, [])
  return h(
    'div',
    null,
    h(
      'ol',
      { className: 'tags', 'aria-label': 'Counter order' },
      items.map(label => h(Counter, { label, key: label, ready })),
    ),
    h(
      'div',
      { className: 'key-actions' },
      controls.map(([text, mode]) =>
        h(
          'button',
          {
            className: mode === 'rotate' ? 'btn' : 'key-action',
            disabled: !ready,
            type: 'button',
            key: mode,
            id: mode === 'rotate' ? 'shift' : undefined,
            onClick: () => onMove(mode),
          },
          text,
        ),
      ),
    ),
  )
}
function Ticket() {
  const id = useId()
  const input = useRef(null)
  const [name, set] = useState(initial)
  // Adopt any edit that happened before JS connected the controlled field.
  useLayoutEffect(() => {
    set(input.current.value)
  }, [])
  return h(
    'div',
    { className: 'ticket-layout' },
    h(
      'label',
      { htmlFor: id },
      'Route name',
      h('input', {
        id,
        ref: input,
        value: name,
        maxLength: 42,
        autoComplete: 'off',
        spellCheck: false,
        onInput: e => set(e.currentTarget.value),
      }),
    ),
    h(
      'div',
      { className: 'ticket-preview' },
      h('span', null, 'Boarding pass'),
      h('output', { htmlFor: id }, name.trim() || 'Unnamed route'),
    ),
  )
}
const fieldOptions = { identifierPrefix: 'route-' }
export function queueHTML() {
  const keys = renderToString(h(Rack, { items: order }))
  const field = renderToString(h(Ticket), fieldOptions)
  return `<div class="queue-tools">
  <section class="queue-demo">
    <h2>Move the counters</h2>
    <p>Select A, then rotate. Its count follows the letter.</p>
    <div id="rack">${keys}</div>
    <output id="key-result">The server sent five counters. JavaScript connects the buttons.</output>
  </section>
  <section class="ticket-demo">
    <h2>Keep an early edit</h2>
    <p>Edit the route, connect the field, then type again.</p>
    <div id="ticket">${field}</div>
    <template id="fresh-ticket">${field}</template>
    <div class="ticket-actions">
      <button id="connect-ticket" type="button" class="btn" disabled>Connect field</button>
      <span id="ticket-note" role="status">Plain HTML. Enter also connects.</span>
    </div>
  </section>
  </div>`
}
export function attachQueue(container) {
  const get = id => container.querySelector('#' + id)
  const result = get('key-result')
  let items = order
  function move(mode) {
    items = items.slice()
    if (mode === 'rotate') items.unshift(items.pop())
    else if (mode === 'reverse') items.reverse()
    else items.sort()
    // Let the browser identify which nodes physically moved. The numeric
    // plan is already computed by Veyra as part of this render.
    const list = get('rack').querySelector('.tags')
    const observer = new MutationObserver(() => {})
    observer.observe(list, { childList: true })
    let update, records
    try {
      update = rack.render(view())
      records = observer.takeRecords()
    } finally {
      observer.disconnect()
    }
    const moved = new Set(records.flatMap(record => Array.from(record.addedNodes)))
    const { moves, created } = update
    const labels = []
    for (const item of list.children) {
      item.toggleAttribute('data-moved', moved.has(item))
      if (moved.has(item)) labels.push(item.firstChild.dataset.station)
    }
    result.textContent =
      moves +
      ' DOM ' +
      (moves === 1 ? 'move' : 'moves') +
      (labels.length ? ' (' + labels.join(', ') + ')' : '') +
      ' · ' +
      created +
      ' new ' +
      (created === 1 ? 'element' : 'elements')
  }
  const view = () => h(Rack, { items, onMove: move })
  const rack = hydrateRoot(get('rack'), view())
  result.textContent = rack.hydration.reused + ' server elements reused'

  const host = get('ticket')
  const note = get('ticket-note')
  const button = get('connect-ticket')
  let ticket
  function reset() {
    ticket.unmount()
    ticket = null
    host.replaceChildren(get('fresh-ticket').content.cloneNode(true))
    button.textContent = 'Connect field'
    note.textContent = 'Plain HTML. Enter also connects.'
    host.removeAttribute('data-live')
  }
  function connect() {
    const before = host.querySelector('input')
    ticket = hydrateRoot(host, h(Ticket), fieldOptions)
    const field = host.querySelector('input')
    const report = ticket.hydration
    host.setAttribute('data-live', '')
    note.textContent =
      field !== before
        ? 'The field was replaced.'
        : report.preserved
          ? 'The same field kept your edit. Type again to update the pass.'
          : 'The original field is live. Type to update the pass.'
    button.textContent = 'Reset field'
  }
  const act = () => (ticket ? reset() : connect())
  const key = e => {
    if (!ticket && e.key === 'Enter' && !e.isComposing) {
      e.preventDefault()
      connect()
    }
  }
  button.addEventListener('click', act)
  host.addEventListener('keydown', key)
  button.disabled = false
  return () => {
    button.removeEventListener('click', act)
    host.removeEventListener('keydown', key)
    button.disabled = true
    rack.unmount()
    ticket?.unmount()
  }
}
