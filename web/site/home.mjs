import { flight } from './pilot.mjs'
import { paperArt } from './pilot-draw.mjs'
import { island } from './island.mjs'
import { stage } from './stage.mjs'
import { arrays, objects, race } from '../../bench/handwritten/javascript.mjs'
const $ = id => document.getElementById(id)
const all = key => [...document.querySelectorAll(key)]
const samples = __LISTINGS__
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0))
let entry = 0,
  other = 'Rust',
  group = 'all'
import { instantiate } from '../../src/index.mjs'
import { runData } from '../runs/data.mjs'
import { runViewer } from '../runs/client.mjs'

const viewer = runViewer($('compare-view'), {
  onClose: () => $('execute').focus({ preventScroll: true }),
})
const extensions = __EXTENSIONS__
function replaceListing(id, markup) {
  const host = $(id),
    template = document.createElement('template')
  template.innerHTML = markup
  host.querySelector('.snippet-top span').textContent =
    template.content.querySelector('.snippet-top span').textContent
  host.querySelector('code').replaceChildren(...template.content.querySelector('code').childNodes)
  host.querySelector('pre').scrollTo(0, 0)
}
function language() {
  const item = samples[entry]
  replaceListing('second', item.listings[other])
  $('download-other').href = 'compare/' + item.id + '/main.' + extensions[other]
  $('download-other').textContent = 'Download ' + other
  $('edit-ts').hidden = other !== 'TypeScript'
  $('edit-ts').href = 'lab/index.html#ts-tour-' + item.id
  for (const b of all('[data-lang]'))
    b.setAttribute('aria-pressed', String(b.dataset.lang === other))
}
function compare(next) {
  entry = next
  const item = samples[entry]
  viewer.clear()
  $('choose-example').value = String(entry)
  $('question').textContent = item.description
  replaceListing('first', item.listings.Veyra)
  $('edit').href = 'lab/index.html#' + item.id
  $('download-vey').href = 'compare/' + item.id + '/main.vey'
  $('answer').textContent = 'Expected ' + item.result
  for (const b of all('[data-case]'))
    b.setAttribute('aria-pressed', String(+b.dataset.case === entry))
  language()
}
function remember() {
  history.replaceState(null, '', '#compare/' + samples[entry].id + '/' + encodeURIComponent(other))
}
$('choose-example').onchange = e => {
  compare(+e.target.value)
  remember()
}
for (const b of all('[data-case]'))
  b.onclick = () => {
    compare(+b.dataset.case)
    remember()
  }
for (const b of all('[data-lang]'))
  b.onclick = () => {
    other = b.dataset.lang
    language()
    remember()
  }

function execute() {
  const item = samples[entry]
  try {
    const module = new WebAssembly.Module(bytes(item.wasm))
    const vm = instantiate(module)
    const actual = vm.call('main')
    const edits = []
    const mine = (value, turn, focus) => {
      const edit =
        item.id === 'quarry'
          ? {
              history: edits.length,
              value,
              turn,
              change(p, next, keyboard = false) {
                if (p) {
                  edits.push(p)
                  value = vm.call('mine', ...p)
                } else if (edits.length) {
                  const pos = edits.pop()
                  vm.call('Cove_set', ...pos, original[pos[0] + 15 * (pos[2] + 11 * pos[1])])
                  value = vm.call('faces')
                }
                $('answer').textContent = edits.length
                  ? 'Now ' + value + ' faces · started at ' + actual
                  : 'main() → ' + actual + '   ✓'
                mine(value, next, keyboard)
              },
            }
          : null
      viewer.show(runData(vm, item.id, value), edit)
      if (focus) $('compare-view').querySelector('canvas').focus({ preventScroll: true })
    }
    const original = vm.arrays.Cove_cells?.slice()
    $('answer').textContent =
      'main() → ' + actual + (actual === item.result ? '   ✓' : '   Check the output')
    mine(actual, 0)
    const box = $('compare-view').getBoundingClientRect()
    if (box.bottom > innerHeight - 12 || box.top < 0)
      $('execute').closest('.runline').scrollIntoView({ block: 'start' })
  } catch (error) {
    viewer.clear()
    $('answer').textContent = 'This browser could not draw the WebAssembly result.'
    console.error(error)
  }
}
$('execute').onclick = execute
function visitCase(hash) {
  const [, id, name, action] = hash.split('/')
  const index = samples.findIndex(s => s.id === id)
  if (index < 0) return
  other =
    all('[data-lang]')
      .map(b => b.dataset.lang)
      .find(s => encodeURIComponent(s) === name) || 'Rust'
  compare(index)
  $('compare').scrollIntoView({ block: 'start' })
  if (action === 'run') execute()
}
function filter() {
  const needle = $('find-demo').value.trim().toLowerCase()
  let n = 0
  for (const fig of all('.demo-entry')) {
    const yes =
      (group === 'all' || fig.dataset.type === group) &&
      fig.textContent.toLowerCase().includes(needle)
    fig.hidden = !yes
    if (yes) n++
  }
  $('matches').textContent = n + (n === 1 ? ' result' : ' results')
  $('none').hidden = n !== 0
  for (const b of all('[data-filter]'))
    b.setAttribute('aria-pressed', String(b.dataset.filter === group))
}
$('find-demo').oninput = filter
for (const button of all('[data-filter]'))
  button.onclick = () => {
    group = button.dataset.filter
    filter()
  }
$('clear').onclick = () => {
  $('find-demo').value = ''
  group = 'all'
  filter()
}
function links() {
  const target = location.hash.slice(1)
  if (target.startsWith('compare/')) visitCase(target)
  if (target.startsWith('demo-')) {
    const details = document.getElementById(target)?.querySelector('.case-link a')
    if (details) location.replace(details.href)
  }
  if (__GUIDES__.includes(target)) location.replace('guide/' + target + '.html')
}
addEventListener('hashchange', links)
links()
// ---- the opening screens ----
const field = stage(bytes(__GRAINS_WASM__), __GRAINS__)
function pick(key, value) {
  for (const el of all('[data-' + key + ']')) el.hidden = el.dataset[key] !== value
  field?.refresh()
}
for (const b of all('[data-pick]'))
  b.onclick = () => {
    for (const o of all('[data-pick]')) o.setAttribute('aria-pressed', String(o === b))
    pick('target', b.dataset.pick)
  }
// The same rule, timed on the visitor's device. The page pauses its own grains
// for the race, so nothing else asks for the processor.
$('race-go').onclick = () => {
  const go = $('race-go')
  go.disabled = true
  go.textContent = 'Racing…'
  setTimeout(() => {
    const vm = instantiate(new WebAssembly.Module(bytes(__GRAINS_WASM__)))
    const n = vm.arrays['grain.x'].length
    const js = [objects(n), arrays(n)]
    const names = ['x', 'y', 'hx', 'hy'].map(k => vm.arrays['grain.' + k])
    for (let i = 0; i < n; i++) {
      const row = [Math.sin(i * 12.9), Math.sin(i * 78.2), (i % 512) / 512, (i >> 9) / 256]
      row.forEach((v, k) => (names[k][i] = v))
      for (const version of js) version.set(i, ...row)
    }
    const steps = { veyra: vm.exports.step, objects: js[0].step, arrays: js[1].step }
    race(steps, 20)
    const times = Object.values(race(steps, 40))
    const most = Math.max(...times)
    $('race-rows').hidden = false
    ;[...$('race-rows').children].forEach((row, i) => {
      row.children[1].style.setProperty('--w', (times[i] / most) * 100 + '%')
      row.children[2].textContent = times[i].toFixed(2) + ' ms'
    })
    const lead = Math.min(times[1], times[2]) / times[0]
    go.disabled = false
    go.textContent = lead > 1.05 ? `${lead.toFixed(1)}× faster here. Again?` : 'Race again'
  }, 60)
}
$('fix').onclick = () => {
  const done = $('fix').dataset.done !== '1'
  $('fix').dataset.done = done ? '1' : '0'
  $('fix').textContent = done ? 'Undo' : 'Try again'
  for (const el of all('[data-after]')) el.hidden = !done
  field?.swap(done ? $('grain-code').dataset.next : __GRAINS__)
  pick('step', done ? '1' : '0')
}
globalThis.veyraStage = field

let paper
try {
  paper = paperArt(bytes(__PILOT_ART__))
  flight(bytes(__PILOT__), paper)
} catch {
  $('launch-pilot').hidden = true
}
try {
  island(bytes(__TERRAIN__), paper?.banner)
} catch {
  $('land').hidden = $('wind').hidden = true
  $('wind-help').hidden = true
  $('static-isle').hidden = false
}
