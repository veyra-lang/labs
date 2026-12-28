import { veyraCode } from './highlight.mjs'

// A real textarea keeps the platform's selection, IME and undo stack. A
// matching reading layer provides colour and the same keyword help as docs.
export function annotate(editor, enabled = () => true) {
  const area = document.createElement('div')
  const pre = document.createElement('pre')
  area.className = 'reading-layer'
  area.style.cssText = 'display:flex;position:relative;min-width:0;flex:1;background:#1a1c19'
  editor.before(area)
  area.append(pre, editor)
  pre.id = 'syntax'
  pre.setAttribute('aria-hidden', 'true')
  pre.style.cssText =
    'position:absolute;inset:0 auto auto 0;margin:0;user-select:none;pointer-events:none;overflow:hidden;background:transparent;color:#faf8f2;white-space:pre;border:0;border-radius:0'
  editor.style.position = 'relative'
  editor.style.zIndex = 1
  const scroll = () => {
    pre.scrollLeft = editor.scrollLeft
    pre.scrollTop = editor.scrollTop
  }
  function size() {
    const style = getComputedStyle(editor)
    for (const key of [
      'padding',
      'font',
      'fontSize',
      'fontFamily',
      'fontWeight',
      'lineHeight',
      'letterSpacing',
      'fontVariantLigatures',
      'tabSize',
    ])
      pre.style[key] = style[key]
    pre.style.width = editor.clientWidth + 'px'
    pre.style.height = editor.clientHeight + 'px'
    scroll()
  }
  const observer = new ResizeObserver(size)
  observer.observe(editor)
  function refresh() {
    const active =
      enabled() && editor.value.length <= 65536 && !matchMedia('(forced-colors:active)').matches
    pre.hidden = !active
    editor.style.background = active ? 'transparent' : ''
    editor.style.color = active ? 'transparent' : ''
    editor.style.caretColor = active ? '#fff' : ''
    if (active) pre.innerHTML = veyraCode(editor.value, { overlay: true }) + '\n'
    else pre.replaceChildren()
    size()
  }
  editor.addEventListener('input', refresh)
  editor.addEventListener('scroll', scroll)
  return refresh
}
