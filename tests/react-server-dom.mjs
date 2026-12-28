// Sent to each isolated browser after the cross-renderer comparison.
export async function additional() {
  const {
    createElement: h,
    createContext,
    createPortal,
    createRoot,
    hydrateRoot,
    renderToString,
    useContext,
    useLayoutEffect,
    useRef,
    useState,
    Fragment,
  } = window.harness.runtime
  const host = document.querySelector('#sample')
  const target = document.createElement('aside'),
    second = document.createElement('aside')
  document.body.append(target, second)
  target.innerHTML = '<i>Earlier content</i>'
  second.innerHTML = '<i>Unrelated</i>'
  let checks = 0
  function ok(value, why) {
    if (!value) throw Error(why)
    checks++
  }
  function refuses(run, reason) {
    let caught
    try {
      run()
    } catch (error) {
      caught = error
    }
    ok(caught && reason.test(caught.message), 'expected ' + reason + ' got ' + caught?.message)
  }
  const inline = ({ message }) => message
  const words = n =>
    h(
      'p',
      null,
      'start ',
      h(inline, { message: n }),
      null,
      '!',
      h(() => null),
      ' End',
    )
  host.innerHTML = renderToString(words('🌱'))
  const first = host.firstChild.firstChild
  let root = hydrateRoot(host, words('🌱'))
  ok(
    root.hydration.mismatches === 0 && host.firstChild.firstChild === first,
    'coalesced text identity',
  )
  ok(host.innerHTML === '<p>start 🌱! End</p>', 'coalesced text result')
  root.render(words(9))
  ok(host.textContent === 'start 9! End', 'text sibling update')
  root.unmount()

  host.innerHTML =
    '<form class="old"><small>extra</small><input type="text" name="r"><p>Old</p><s>other</s></form>'
  const field = host.querySelector('input'),
    paragraph = host.querySelector('p')
  field.value = 'local-only'
  field.focus()
  field.setSelectionRange(1, 4)
  const messages = []
  root = hydrateRoot(
    host,
    h(
      'form',
      { className: 'new' },
      h('label', { htmlFor: 'r' }, 'R'),
      h('input', { type: 'text', name: 'r', defaultValue: 'initial' }),
      h('p', null, 'New'),
    ),
    { onRecoverableError: (err, info) => messages.push([err.message, info]) },
  )
  ok(
    root.hydration.mismatches > 0 && root.hydration.issues.length === messages.length,
    'recovery report',
  )
  ok(root.hydration.created === 1 && root.hydration.removed === 2, 'repair only the wrong elements')
  ok(!JSON.stringify(messages).includes('local-only'), 'private field absent in diagnostics')
  ok(
    document.activeElement === field && field.selectionStart === 1 && field.selectionEnd === 4,
    'repair focus',
  )
  ok(
    field.value === 'local-only' && field.defaultValue === 'initial',
    'preserve pre-hydration text',
  )
  ok(
    host.querySelector('p') === paragraph && paragraph.textContent === 'New',
    'repair text in place',
  )
  ok(host.querySelector('form').className === 'new', 'repair class')
  root.unmount()

  host.innerHTML = '<input name="from"><input name="via"><input name="to">'
  const [from, via, to] = host.children
  from.value = 'Start'
  to.value = 'End'
  to.focus()
  root = hydrateRoot(
    host,
    ['to', 'via', 'from'].map(name => h('input', { name })),
  )
  ok(
    host.children[0] === to && host.children[1] === via && host.children[2] === from,
    'reorder named fields',
  )
  ok(
    from.value === 'Start' && to.value === 'End' && document.activeElement === to,
    'move edited fields intact',
  )
  ok(root.hydration.moved === 2 && root.hydration.removed === 0, 'minimal field repair')
  root.unmount()

  host.innerHTML = '<input name="owner">'
  host.firstChild.value = 'private draft'
  root = hydrateRoot(host, h('input', { name: 'guest', defaultValue: 'empty' }))
  ok(
    host.firstChild.value === 'empty' && root.hydration.preserved === 0,
    'no transfer to another field',
  )
  root.unmount()

  host.innerHTML = '<div>Keep this</div>'
  const untouched = host.firstChild
  let linked = 0
  for (const unsafe of [
    h('script'),
    h('svg', null, h('foreignObject')),
    h('form', { action: 'data:,example' }),
    h('a', { href: ' JavaScript:void(0)' }),
    h('div', { onClick: 'text' }),
    h('div', { style: { backgroundImage: 'url(https://example.test/)' } }),
  ]) {
    refuses(
      () =>
        hydrateRoot(
          host,
          h(
            'div',
            {
              ref: () => {
                linked++
              },
            },
            unsafe,
          ),
        ),
      /Unsupported|event|handlers/,
    )
    ok(
      host.firstChild === untouched && host.textContent === 'Keep this' && linked === 0,
      'validate before mutation',
    )
    const scratch = document.createElement('div')
    refuses(() => createRoot(scratch).render(unsafe), /Unsupported|handlers/)
  }
  const tooMany = Array.from({ length: 50 }, (_, i) => h('p', { key: i }, String(i)))
  host.innerHTML = '<b>old</b>'.repeat(50)
  root = hydrateRoot(host, tooMany)
  ok(
    root.hydration.issues.length === 20 && root.hydration.mismatches >= 50,
    'bounded issue summary',
  )
  root.unmount()

  let removed = 0
  const Topic = createContext('fallback')
  function Tool() {
    const [n, set] = useState(0)
    const name = useContext(Topic)
    useLayoutEffect(
      () => () => {
        removed++
      },
      [],
    )
    return h(n === 1 ? 'strong' : 'button', { onClick: () => set(v => v + 1) }, name + ':' + n)
  }
  function Layer({ at }) {
    const [ready, set] = useState(false)
    useLayoutEffect(() => {
      set(true)
    }, [])
    return ready ? createPortal(h(Tool), at) : null
  }
  const page = (name, at) =>
    h(Topic.Provider, { value: name }, h('section', null, 'Page', h(Layer, { at })))
  refuses(() => renderToString(createPortal('no', target)), /portal/)
  host.innerHTML = renderToString(page('Monday', target))
  root = hydrateRoot(host, page('Monday', target))
  await Promise.resolve()
  ok(target.textContent === 'Earlier contentMonday:0', 'mount a portal after hydration')
  target.querySelector('button').click()
  await Promise.resolve()
  ok(target.querySelector('strong')?.textContent === 'Monday:1', 'change a portal component root')
  const stable = target.querySelector('strong')
  root.render(page('Tuesday', target))
  ok(
    stable === target.querySelector('strong') && stable.textContent === 'Tuesday:1',
    'context and identity through portal',
  )
  root.render(page('Tuesday', second))
  ok(
    !stable.isConnected && removed === 1 && second.textContent === 'UnrelatedTuesday:0',
    'change portal target',
  )
  const stale = second.querySelector('button')
  root.unmount()
  stale.click()
  await Promise.resolve()
  ok(
    target.innerHTML === '<i>Earlier content</i>' &&
      second.innerHTML === '<i>Unrelated</i>' &&
      removed === 2,
    'portal cleanup',
  )
  root = createRoot(host)
  const panes = keys => keys.map(k => createPortal(h('button', { 'data-pane': k }, k), target, k))
  root.render(panes(['A', 'B']))
  root.render(panes(['B']))
  ok(target.textContent === 'Earlier contentB', 'preserve sibling portals')
  root.unmount()
  ok(target.innerHTML === '<i>Earlier content</i>', 'preserve unowned markup')
  const path = []
  let retained
  const track = (key, stop = false, prevent = false) =>
    function (event) {
      path.push(key)
      if (
        event.currentTarget !== this ||
        event.target?.localName !== 'button' ||
        !(event instanceof MouseEvent)
      )
        path.push('invalid receiver')
      if (stop) event.stopPropagation()
      if (prevent) event.preventDefault()
      if (key === 'outer') retained = event
    }
  const group = (stop = '') =>
    h(
      'section',
      {
        onClickCapture: track('capture', stop === 'capture'),
        onClick: track('outer', false, true),
      },
      h(
        'div',
        { onClickCapture: track('inner capture'), onClick: track('inner', stop === 'inner') },
        createPortal(h('button', { onClick: track('leaf', stop === 'leaf') }, 'First'), target),
      ),
      h('div', { onClick: track('sibling') }, createPortal(h('button', null, 'Second'), target)),
    )
  const fire = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  root = createRoot(host)
  root.render(group())
  ok(!fire(target.querySelector('button')), 'logical preventDefault')
  ok(path.splice(0).join(',') === 'capture,inner capture,leaf,inner,outer', 'portal phase ordering')
  ok(retained?.currentTarget === null, 'release logical currentTarget')
  fire(target.querySelectorAll('button')[1])
  ok(path.splice(0).join(',') === 'capture,sibling,outer', 'sibling portal paths')
  target.querySelector('i').click()
  ok(!path.length, 'ignore unrelated target content')
  for (const [stop, expected] of [
    ['capture', 'capture'],
    ['leaf', 'capture,inner capture,leaf'],
    ['inner', 'capture,inner capture,leaf,inner'],
  ]) {
    root.render(group(stop))
    ok(fire(target.querySelector('button')), 'unreached ancestor cannot cancel')
    ok(path.splice(0).join(',') === expected, 'stop ' + stop)
  }
  root.render(
    h(
      'section',
      { onClick: track('outer') },
      createPortal(
        h('div', { onClick: track('nested') }, createPortal(h('button', null, 'nested'), second)),
        target,
      ),
    ),
  )
  fire(second.querySelector('button'))
  ok(path.splice(0).join(',') === 'nested,outer', 'nested portal ancestry')
  root.unmount()
  target.querySelector('i').click()
  ok(!path.length, 'portal listeners removed')
  target.remove()
  second.remove()

  const data = Array.from({ length: 4099 }, (_, i) => i)
  const list = () =>
    h(
      'ul',
      null,
      data.map(key => h('li', { key, 'data-key': key }, key)),
    )
  host.innerHTML = renderToString(list())
  const row = host.firstChild.firstChild
  root = hydrateRoot(host, list())
  ok(root.hydration.reused === 4100 && root.stats.created === 0, 'reuse large server list')
  data.push(data.shift())
  const stats = root.render(list())
  ok(
    stats.moves === 1 && stats.created === 0 && host.firstChild.lastChild === row,
    'one keyed move after hydration',
  )
  root.unmount()
  const labels = [
    h(Fragment, { key: 'a' }, h('i', { key: 'x' }, 'A')),
    h(Fragment, { key: 'b' }, h('i', { key: 'x' }, 'B')),
  ]
  host.innerHTML = renderToString(labels)
  const old = host.firstChild
  root = hydrateRoot(host, labels)
  root.render(labels.slice().reverse())
  ok(host.lastChild === old, 'keyed fragment scope survives hydration')
  root.unmount()

  let calls = 0
  const clicks = h(
    'button',
    {
      onClick: () => {
        calls++
      },
    },
    'go',
  )
  for (let i = 0; i < 32; i++) {
    host.innerHTML = renderToString(clicks)
    const btn = host.firstChild
    root = hydrateRoot(host, clicks)
    btn.click()
    root.unmount()
    btn.click()
  }
  ok(calls === 32, 'no duplicate or retained listener after reattachment')
  const one = h('input', { defaultValue: 'before' })
  host.innerHTML = renderToString(one)
  root = hydrateRoot(host, one)
  host.firstChild.value = 'user draft'
  root.render(h('input', { defaultValue: 'later' }))
  ok(host.firstChild.value === 'user draft', 'updated default does not erase a dirty value')
  root.unmount()
  return { checks, rows: data.length, moves: stats.moves }
}
