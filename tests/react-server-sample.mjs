// The same application runs through both public APIs. There is deliberately
// no closure over a request's values. Server and client each build a fresh tree.
export const profile = { label: 'Mina & Sol', name: 'Kay', members: ['A', 'B', 'C', 'D', 'E'] }
export function application(jsx, log) {
  const {
    createElement: h,
    createContext,
    useContext,
    useId,
    useRef,
    useState,
    useEffect,
    useLayoutEffect,
  } = jsx
  const Group = createContext('Guest')

  function Station({ code }) {
    const owner = useContext(Group)
    const [n, set] = useState(0)
    return h(
      'li',
      { 'data-code': code },
      h(
        'button',
        {
          type: 'button',
          title: owner,
          onClick: () => set(v => v + 1),
        },
        code,
        ' · ',
        n,
      ),
    )
  }
  function Board({ data }) {
    log.calls++
    const [keys, order] = useState(data.members)
    const [name, set] = useState(data.name)
    const [wrap, change] = useState(false)
    const box = useRef(null)
    const id = useId()
    useLayoutEffect(() => {
      log.layouts++
      if (box.current.value !== data.name) set(box.current.value)
      return () => {
        log.unlayouts++
      }
    }, [])
    useEffect(() => {
      log.effects++
      return () => {
        log.disposals++
      }
    }, [])
    return h(
      'section',
      { 'aria-labelledby': id + '-heading' },
      h('h2', { id: id + '-heading' }, 'Stations for ', data.label),
      h('a', { href: '#stations' }, 'Find a station'),
      h(
        'svg',
        { role: 'img', 'aria-label': 'Line chart', width: 80, height: 20, viewBox: '0 0 80 20' },
        h('title', null, 'Stations'),
        h('path', { d: 'M0 10L32 2L79 18', stroke: 'currentColor', strokeWidth: 2, fill: 'none' }),
      ),
      h(
        'form',
        { 'aria-label': 'Trip', onSubmit: e => e.preventDefault() },
        h('label', { htmlFor: id }, 'Passenger'),
        h('input', {
          id,
          name: 'who',
          type: 'text',
          autoComplete: 'off',
          ref: box,
          value: name,
          onInput: e => set(e.currentTarget.value),
          onChange: e => set(e.currentTarget.value),
        }),
        h(
          'label',
          null,
          'Notes',
          h('textarea', { name: 'notes', defaultValue: '\nOne\nTwo', rows: 2 }),
        ),
        h(
          'label',
          null,
          h('input', { type: 'checkbox', name: 'pass', defaultChecked: true }),
          'Priority',
        ),
        h(
          'label',
          null,
          'Zone',
          h(
            'select',
            { name: 'zone', defaultValue: 'south' },
            h('option', { value: 'north' }, 'North'),
            h('option', { value: 'south' }, 'South'),
          ),
        ),
        h(
          'label',
          null,
          'Seats',
          h(
            'select',
            { name: 'seats', multiple: true, defaultValue: ['A', 'C'] },
            ['A', 'B', 'C'].map(v => h('option', { key: v, value: v }, v)),
          ),
        ),
        h(
          'fieldset',
          null,
          h('legend', null, 'Ticket'),
          ['single', 'return'].map((type, i) =>
            h(
              'label',
              { key: type },
              h('input', { type: 'radio', name: 'ticket', value: type, defaultChecked: !i }),
              type,
            ),
          ),
        ),
        h(
          'output',
          { 'data-receipt': true, style: { fontWeight: 600, marginTop: 8 } },
          'For ',
          name,
          ' · ',
          keys.length,
          ' stops',
        ),
      ),
      h(
        Group.Provider,
        { value: data.label },
        h(
          'ol',
          { id: 'stations' },
          keys.map(code => h(Station, { key: code, code })),
        ),
      ),
      h(
        'button',
        { type: 'button', id: 'rotate', onClick: () => order(([a, ...rest]) => [...rest, a]) },
        'Rotate',
      ),
      h(
        'button',
        { type: 'button', id: 'wrapper', onClick: () => change(!wrap) },
        'Replace status',
      ),
      h(wrap ? 'b' : 'i', { 'data-part': 'end' }, wrap ? 'Done' : 'Waiting'),
    )
  }
  return Board
}
export function activity() {
  return { calls: 0, layouts: 0, effects: 0, unlayouts: 0, disposals: 0 }
}

// A client-only portal. Track both the physical DOM ancestry and the logical
// application parent so the event models can be compared explicitly.
export function notices(runtime, portal, log) {
  const { createContext, createElement: h, useContext, useLayoutEffect, useState } = runtime
  const Text = createContext('fallback')
  function Toast() {
    const label = useContext(Text)
    const [n, set] = useState(0)
    useLayoutEffect(() => {
      log.layouts++
      return () => {
        log.unlayouts++
      }
    }, [])
    return h('button', { type: 'button', onClick: () => set(v => v + 1) }, label + ' ' + n)
  }
  function Panel({ target }) {
    const [active, show] = useState(false)
    const [label, set] = useState('Ready')
    useLayoutEffect(() => {
      show(true)
    }, [])
    return h(
      Text.Provider,
      { value: label },
      h(
        'article',
        {
          onClick: () => {
            log.parentEvents++
          },
        },
        h(
          'button',
          { type: 'button', id: 'change-label', onClick: () => set('Open') },
          'Change notice',
        ),
        active ? portal(h(Toast), target) : null,
      ),
    )
  }
  return Panel
}
