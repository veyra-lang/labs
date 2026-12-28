import { plan } from './selection.mjs'
const info = __MODULES__
const byId = id => document.getElementById(id)
const boxes = [...document.querySelectorAll('[data-module]')]
function select(keys) {
  for (const b of boxes) b.checked = keys.includes(b.value)
  update()
}
function update() {
  const selected = boxes.filter(b => b.checked).map(b => b.value)
  const peers = byId('peers').checked
  const dev = byId('dev').checked
  const p = plan(info, selected, { peers, dev })
  byId('peer-option').hidden = !p.extras.length
  byId('peer-list').textContent = p.extras
    .map(key => (key === 'three' ? 'Three.js (three)' : key))
    .join(', ')
  byId('result').hidden = !selected.length
  byId('empty').hidden = !!selected.length
  byId('count').textContent =
    p.packages.length + ' Veyra ' + (p.packages.length === 1 ? 'package' : 'packages')
  byId('also').textContent = p.added.length
    ? 'Required by your selection · ' + p.added.map(id => info.items[id].name).join(', ') + '.'
    : ''
  byId('command').textContent = p.command
  byId('json').textContent = p.fragment
  const next =
    selected.find(id => ['studio', 'build', 'relay', 'typescript', 'vite', 'net'].includes(id)) ??
    selected[0]
  for (const e of document.querySelectorAll('[data-next]')) e.hidden = e.dataset.next !== next
  for (const box of boxes) {
    const auto = p.added.includes(box.value)
    box.indeterminate = auto
    box.closest('label').querySelector('small').hidden = !auto
  }
}
function preset() {
  const key = location.hash.slice(1)
  select(Object.hasOwn(info.items, key) ? [key] : ['veyra'])
}
byId('choose').addEventListener('change', update)
byId('prefs').addEventListener('change', update)
byId('all').onclick = () => select(Object.keys(info.items))
byId('clear').onclick = () => select([])
addEventListener('hashchange', preset)
preset()
