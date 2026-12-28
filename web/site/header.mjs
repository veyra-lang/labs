import { termHelp } from './term-help.mjs'
termHelp()
const header = document.querySelector('.mast')
const menu = document.getElementById('mobile-nav')
if (menu) {
  function toggle(value) {
    menu.setAttribute('aria-expanded', String(value))
    menu.textContent = value ? 'Close' : 'Menu'
    header.classList.toggle('open', value)
  }
  document.addEventListener('pointerdown', e => {
    if (header.classList.contains('open') && !header.contains(e.target)) toggle(false)
  })
  header.addEventListener('focusout', e => {
    if (e.relatedTarget && !header.contains(e.relatedTarget)) toggle(false)
  })
  menu.onclick = () => toggle(!header.classList.contains('open'))
  document
    .querySelectorAll('#sections a')
    .forEach(n => n.addEventListener('click', () => toggle(false)))
  addEventListener('keydown', e => {
    if (e.key === 'Escape' && header.classList.contains('open')) {
      toggle(false)
      menu.focus()
    }
  })
}
export async function copyText(s) {
  try {
    await navigator.clipboard.writeText(s)
    return true
  } catch {
    const box = document.createElement('textarea')
    box.value = s
    box.style.cssText = 'position:fixed;left:-1000px;top:0'
    document.body.append(box)
    box.select()
    try {
      return document.execCommand('copy')
    } finally {
      box.remove()
    }
  }
}
document.addEventListener('click', async e => {
  const b = e.target.closest('button[data-copy]')
  if (!b) return
  const text = b.dataset.copy || b.closest('.snippet')?.querySelector('pre code')?.textContent
  if (!text) return
  if (b.getAttribute('aria-busy') === 'true') return
  const original = [...b.childNodes]
  b.setAttribute('aria-busy', 'true')
  const copied = await copyText(text)
  b.setAttribute('aria-busy', 'false')
  b.textContent = copied ? 'Copied' : 'Select the code'
  b.disabled = true
  setTimeout(() => {
    b.replaceChildren(...original)
    b.disabled = false
  }, 1300)
})

// Keep the source text untouched. Wrapping only changes line layout.
function readingTools(snippet) {
  const copy = snippet.querySelector('.snippet-top [data-copy]')
  const pre = snippet.querySelector('pre')
  if (
    !copy ||
    !pre ||
    snippet.closest('.setup') ||
    copy.parentElement.classList.contains('snippet-tools')
  )
    return
  const tools = document.createElement('span')
  tools.className = 'snippet-tools'
  const wrap = document.createElement('button')
  wrap.type = 'button'
  wrap.textContent = 'Wrap'
  wrap.dataset.wrap = ''
  wrap.setAttribute('aria-label', 'Wrap long lines')
  copy.before(tools)
  tools.append(wrap, copy)
  let custom = false
  const apply = state => {
    snippet.dataset.lines = state ? 'wrap' : 'scroll'
    wrap.setAttribute('aria-pressed', String(state))
    wrap.title = state ? 'Keep each source line on one row' : 'Wrap long lines inside this example'
  }
  wrap.onclick = () => {
    custom = true
    const before = pre.getBoundingClientRect().top
    apply(snippet.dataset.lines !== 'wrap')
    const after = pre.getBoundingClientRect().top
    if (Math.abs(after - before) > 1 && after > window.innerHeight)
      pre.scrollIntoView({ block: 'center' })
  }
  let last = 0
  const resize = () => {
    const size = pre.clientWidth
    if (!size || last === size || custom) return
    last = size
    apply(false)
    wrap.hidden = pre.scrollWidth <= pre.clientWidth + 1
    apply(!wrap.hidden && size < 580)
  }
  let pending = 0
  function schedule() {
    if (!pending)
      pending = requestAnimationFrame(() => {
        pending = 0
        resize()
      })
  }
  new ResizeObserver(schedule).observe(pre)
  new MutationObserver(() => {
    last = 0
    schedule()
  }).observe(pre, { subtree: true, characterData: true, childList: true })
  resize()
}
document.querySelectorAll('.snippet').forEach(readingTools)
