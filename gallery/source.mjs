import { termHelp } from '../web/site/term-help.mjs'
import { veyraCode } from '../web/lab/highlight.mjs'

// A line number is CSS content, so copying text never includes the gutter.
// Keep the original line breaks for the clipboard, .vey download and debugger.
export function listing(source, focus) {
  termHelp()
  const byId = id => document.getElementById(id)
  const pane = byId('program'),
    nav = byId('source-tools'),
    jump = byId('source-jump')
  const copy = byId('copy-source'),
    wrap = byId('wrap-source')
  const lines = source.trimEnd().split('\n'),
    targets = new Map()
  const choose = 'Jump to function'
  jump.add(new Option(choose, ''))
  jump.setAttribute('aria-label', choose)
  for (const [index, line] of lines.entries()) {
    const fn = /^(?:pub )?(?:kernel )?fn ([\p{L}_][\p{L}\p{N}\p{M}_]*)\(/u.exec(line)
    if (fn) {
      targets.set(fn[1], index)
      jump.add(new Option(fn[1] + '()', fn[1]))
    }
  }
  let drawn = false,
    marked
  function render() {
    if (drawn) return
    drawn = true
    const block = document.createDocumentFragment()
    const ink = veyraCode(source.trimEnd()).split('\n')
    for (const [i, s] of lines.entries()) {
      const line = document.createElement('span')
      line.className = 'src-line'
      line.dataset.line = String(i + 1)
      if (focus && i >= focus.start && i < focus.start + focus.count)
        line.classList.add('origin-line')
      line.style.setProperty('--hang', Math.min(16, s.length - s.trimStart().length + 4) + 'ch')
      const row = document.createElement('code')
      row.innerHTML = ink[i]
      line.append(row)
      block.append(line, document.createTextNode('\n'))
    }
    pane.replaceChildren(block)
  }
  function select(name, writeHash = false) {
    marked?.classList.remove('here')
    marked = null
    if (!targets.has(name)) {
      jump.value = ''
      pane.scrollTop = 0
      pane.scrollLeft = 0
    } else {
      jump.value = name
      marked = pane.children[targets.get(name)]
      marked.classList.add('here')
      pane.scrollTop = marked.offsetTop - Math.round(parseFloat(getComputedStyle(pane).lineHeight))
      pane.scrollLeft = 0
    }
    if (writeHash) setHash(marked ? name : '')
  }
  function setHash(name) {
    const url = new URL(location.href)
    url.hash = name ? 'fn-' + encodeURIComponent(name) : ''
    try {
      history.replaceState(history.state, '', url)
    } catch {
      // Local file viewers may forbid rewriting the URL. The line remains selected.
    }
  }
  function fromHash() {
    if (!location.hash.startsWith('#fn-')) return
    try {
      const k = decodeURIComponent(location.hash.slice(4))
      return targets.has(k) ? k : undefined
    } catch {
      return
    }
  }
  jump.onchange = () => select(jump.value, true)
  copy.textContent = 'Copy'
  function copyAction(button, text, block) {
    let timer
    button.onclick = async () => {
      clearTimeout(timer)
      try {
        await navigator.clipboard.writeText(text)
        button.textContent = 'Copied'
      } catch {
        const range = document.createRange(),
          selection = getSelection()
        range.selectNodeContents(block)
        selection.removeAllRanges()
        selection.addRange(range)
        button.textContent = 'Selected'
      }
      timer = setTimeout(() => {
        button.textContent = 'Copy'
      }, 1500)
    }
  }
  copyAction(copy, source, pane)
  const tabs = byId('code-switch'),
    short = byId('essence')
  const excerpt = byId('key-lines'),
    origin = byId('show-lines')
  const overview = byId('show-focus'),
    file = byId('show-file')
  const copyShort = byId('copy-lines')
  function caption() {
    if (!focus) return
    overview.textContent = 'Key idea'
    file.textContent = 'Full file · ' + lines.length
    byId('essence-title').textContent = focus.title
    byId('essence-why').textContent = focus.explanation
    byId('essence-try').textContent = focus.experiment
    const start = focus.start + 1
    const range = focus.count === 1 ? start : start + '–' + (start + focus.count - 1)
    origin.textContent = 'In file · ' + range
    copyShort.textContent = 'Copy'
  }
  function show(whole, atExcerpt = false) {
    short.hidden = whole
    nav.hidden = pane.hidden = !whole
    overview.setAttribute('aria-pressed', String(!whole))
    file.setAttribute('aria-pressed', String(whole))
    if (whole) {
      render()
      select(fromHash())
      if (atExcerpt && focus) {
        jump.value = targets.has(focus.fn) ? focus.fn : ''
        pane.scrollTop = Math.max(0, pane.children[focus.start].offsetTop - 14)
        pane.focus({ preventScroll: true })
      }
    } else {
      short.scrollTop = 0
      short.querySelector('pre').scrollLeft = 0
      if (fromHash()) setHash('')
    }
  }
  if (focus) {
    caption()
    excerpt.innerHTML = veyraCode(focus.excerpt)
    copyAction(copyShort, focus.excerpt, excerpt)
    overview.onclick = () => show(false)
    file.onclick = () => show(true)
    origin.onclick = () => show(true, true)
  }
  wrap.textContent = 'Wrap lines'
  wrap.setAttribute('aria-pressed', 'true')
  wrap.onclick = () => {
    const keep = Array.from(pane.children).find(
      row => row.offsetTop + row.offsetHeight > pane.scrollTop + 5,
    )
    const nowrap = pane.classList.toggle('no-wrap')
    wrap.setAttribute('aria-pressed', String(!nowrap))
    if (keep) pane.scrollTop = keep.offsetTop - 14
    pane.scrollLeft = 0
  }
  return {
    fromHash,
    open(sourceMode) {
      tabs.hidden = !sourceMode || !focus
      if (!sourceMode) {
        short.hidden = pane.hidden = nav.hidden = true
        return
      }
      show(!focus || !!fromHash())
    },
    close() {
      if (fromHash()) setHash('')
    },
  }
}
