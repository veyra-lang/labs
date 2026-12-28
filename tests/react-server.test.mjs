import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createElement as h,
  Fragment,
  renderToString as render,
  serializeData,
  createContext,
  useContext,
  useId,
  useState,
  useReducer,
  useMemo,
  useCallback,
  useLayoutEffect,
  useEffect,
  useRef,
} from '../packages/react/dom.mjs'

test('HTML labels, data and JSON preserve text without producing active markup', () => {
  const text = 'S<4 & "north" > \'east\''
  const encoded = 'S&lt;4 &amp; &quot;north&quot; &gt; &#39;east&#39;'
  const tree = h(
    'section',
    { className: 'card', 'aria-pressed': false, 'data-x': true },
    h('a', { href: 'https://example.test/x?a=1&b=2', title: text, onClick: () => {} }, text),
    h('p', { style: { fontWeight: 600, marginTop: 8, '--gap': '6px' } }, 20n, ' m'),
  )
  assert.equal(
    render(tree),
    '<section class="card" aria-pressed="false" data-x="true">' +
      '<a href="https://example.test/x?a=1&amp;b=2" title="' +
      encoded +
      '">' +
      encoded +
      '</a>' +
      '<p style="font-weight:600;margin-top:8px;--gap:6px">20 m</p></section>',
  )
  const data = { label: '</script><em>' + text + '\u2028\u2029', rows: [true, null, 0, 42] }
  const json = serializeData(data)
  assert.doesNotMatch(json, /[<>&\u2028\u2029]/)
  assert.deepEqual(JSON.parse(json), data)
  const cycle = {}
  cycle.cycle = cycle
  for (const bad of [cycle, () => {}, 22n, { x: undefined }, [NaN], Infinity])
    assert.throws(() => serializeData(bad), /JSON/)
})

test('links and host properties are validated in their destination context', () => {
  for (const href of [
    '#part',
    '/browse',
    '../catalog',
    '?q=red',
    'https://example.test/a',
    'tel:+123',
    'mailto:user@example.test',
  ])
    assert.ok(render(h('a', { href }, 'Read')).includes('href='))
  for (const tree of [
    ...[
      'script',
      'style',
      'iframe',
      'object',
      'embed',
      'template',
      'noscript',
      'meta',
      'base',
      'xmp',
      'plaintext',
      'div extra',
      'unknown-widget',
    ].map(t => h(t)),
    ...[
      'javascript:void(0)',
      ' \tJavaScript:void(0)',
      'java\nscript:void(0)',
      'file:///tmp',
      'vbscript:',
      'data:,demo',
      '//example.test/x',
      '\\\\example.test',
    ].map(href => h('a', { href })),
    h('form', { action: 'data:,example' }),
    h('button', { formAction: 'javascript:void(0)' }),
    h('video', { poster: 'data:,example' }),
    h('img', { src: 'mailto:user@example.test' }),
    h('img', { srcSet: '/photo 1x' }),
    h('svg', null, h('foreignObject')),
    h('svg', null, h('use', { xlinkHref: 'https://example.test/icon.svg#x' })),
    h('svg', null, h('rect', { fill: 'url(https://example.test/a)' })),
    h('div', { onClick: 'bad' }),
    h('span', { OnMouseOver: 'bad' }),
    h('a', { 'x y': 'bad' }),
    h('div', { innerHTML: 'bad' }),
    h('div', { srcDoc: 'bad' }),
    h('p', { dangerouslySetInnerHTML: { __html: 'bad' } }),
    h('div', { STYLE: 'bad' }),
    h('p', { style: { cssText: 'bad' } }),
    h('p', { style: { color: 'red;display:none' } }),
    h('p', { style: { backgroundImage: 'url(https://example.test/a)' } }),
    h('p', { style: { background: 'image-set("banner" 1x)' } }),
    h('p', { style: { background: '\\75rl(#x)' } }),
    h('p', { class: 'x', className: 'y' }),
    h('input', { type: 'file', value: 'private' }),
    h('input', { type: 'PASSWORD', value: 'private' }),
    h('p', null, h('section')),
    h('form', null, h('form')),
    h('table', null, h('tr')),
    h('a', null, h('p', null, h('a'))),
    h('br', null, 'text'),
  ])
    assert.throws(() => render(tree), TypeError, String(tree.type))
  assert.throws(() => render('a\0b'), TypeError)
  assert.throws(() => render(h('span'), { identifierPrefix: 'bad name' }), TypeError)
})

test('form values match HTML defaults, selected options and textarea parsing rules', () => {
  const fields = h(
    'form',
    null,
    h('input', { name: 'q', defaultValue: 'Tea & bread' }),
    h('input', { type: 'checkbox', defaultChecked: true }),
    h('textarea', { value: '\nfirst\n<last>' }),
    h(
      'select',
      { defaultValue: '2' },
      h('option', { value: '1' }, 'A'),
      h('optgroup', { label: 'B' }, h('option', { value: '2' }, 'B')),
    ),
    h(
      'select',
      { multiple: true, value: ['A', 'B'] },
      h('option', null, 'A'),
      h('option', null, 'B'),
      h('option', null, 'C'),
    ),
    h('pre', null, '\ncode'),
  )
  assert.equal(
    render(fields),
    '<form><input name="q" value="Tea &amp; bread">' +
      '<input type="checkbox" checked=""><textarea>\n\nfirst\n&lt;last&gt;</textarea>' +
      '<select><option value="1">A</option><optgroup label="B"><option value="2" selected="">B</option></optgroup></select>' +
      '<select multiple=""><option selected="">A</option><option selected="">B</option><option>C</option></select>' +
      '<pre>\n\ncode</pre></form>',
  )
  assert.throws(() => render(h('input', { value: 'x', defaultValue: 'y' })), /Choose/)
  assert.throws(() => render(h('textarea', { value: 'x' }, 'y')), /textarea/)
  assert.throws(() => render(h('select', { multiple: true, value: 'x' })), /array/)
})

test('synchronous nesting and interleaved requests keep independent IDs, hooks and contexts', async () => {
  const Channel = createContext('fallback')
  let effects = 0,
    refs = 0,
    calls = 0
  const retained = []
  function Child({ n, nest = false }) {
    calls++
    const id = useId()
    const [count, set] = useState(() => n)
    retained.push(set)
    const [twice] = useReducer(
      (x, y) => x + y,
      count,
      x => x * 2,
    )
    const ref = useRef(twice)
    const label = useMemo(() => useful(ref.current), [twice])
    function useful(value) {
      return 'n' + value
    }
    const value = useContext(Channel)
    useEffect(() => {
      effects++
    }, [])
    useLayoutEffect(() => {
      effects++
    }, [])
    if (nest) assert.equal(render(h(Child, { n: 0 })), '<p id="vy-0">fallback n0 vy-1</p>')
    const next = useId()
    const join = useCallback(() => [value, label, next].join(' '), [value, label, next])
    return h(
      'p',
      {
        id,
        ref: () => {
          refs++
        },
      },
      join(),
    )
  }
  await Promise.all(
    Array.from({ length: 48 }, async (_, index) => {
      await Promise.resolve()
      const prefix = 'r' + index + '-'
      const channel = 'C' + index
      const app = h(Channel.Provider, { value: channel }, h(Child, { n: index, nest: true }))
      assert.equal(
        render(app, { identifierPrefix: prefix }),
        '<p id="' + prefix + 'vy-0">' + channel + ' n' + index * 2 + ' ' + prefix + 'vy-1</p>',
      )
    }),
  )
  assert.equal(calls, 96)
  assert.equal(refs, 0)
  assert.equal(effects, 0)
  for (const set of retained)
    set(() => {
      throw Error('disposed setter ran')
    })
  assert.throws(() => useId(), /inside/)
})

test('a failed server component cannot leak its provider or its state into the next request', () => {
  const Theme = createContext('plain')
  function Bad() {
    const [, set] = useState(0)
    set(1)
  }
  assert.throws(() => render(h(Theme, { value: 'private' }, h(Bad))), /server render/)
  function Read() {
    return h('b', null, useContext(Theme), useId())
  }
  assert.equal(render(h(Read)), '<b>plainvy-0</b>')
  assert.equal(
    render(h(Theme, { value: 'outer' }, h(Theme.Provider, { value: 'in' }, h(Read)))),
    '<b>invy-0</b>',
  )
  assert.throws(() => render(h(() => [h('p'), h('p')])), /one root/)
})

test('key scopes and the numerical planner reject duplicates before committing HTML', () => {
  const rows = Array.from({ length: 4099 }, (_, i) => h('li', { key: 4099 - i }, String(i)))
  const list = h('ol', null, rows)
  const html = render(list)
  assert.equal(html.match(/<li>/g).length, rows.length)
  rows[2048] = h('li', { key: rows[1].key }, 'again')
  assert.throws(() => render(list), /Duplicate key/)
  assert.equal(
    render([
      h(Fragment, { key: 'left' }, h('b', { key: 1 }, 'a')),
      h(Fragment, { key: 'right' }, h('b', { key: 1 }, 'b')),
    ]),
    '<b>a</b><b>b</b>',
  )
})
