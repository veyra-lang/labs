import { termHelp } from '../site/term-help.mjs'
termHelp()

const get = id => document.getElementById(id)
const modules = JSON.parse(get('modules').textContent).map(
  x => new WebAssembly.Module(Uint8Array.from(atob(x), c => c.charCodeAt(0))),
)
const shots = [2, 0, 2, 1, 2, 0]
const source = get('source')
const localMarkup = source.innerHTML
const lines = localMarkup.split('\n')
const declaration = lines.findIndex(line => line.includes('data-v="buffer.local"'))
if (declaration < 0) throw Error('Missing local buffer binding')
const removed = lines.splice(declaration, 1)[0].trimStart()
lines.splice(
  2,
  0,
  removed.replace('data-v="buffer.local"', 'data-v="buffer"').replace(/ data-context="[^"]*"/g, ''),
)
const moduleMarkup = lines.join('\n')
let useOuter = false
function drawCode() {
  source.innerHTML = useOuter ? moduleMarkup : localMarkup
  const values = [...source.querySelectorAll('.lit-value')]
  shots.forEach((v, i) => {
    values[i].textContent = v
  })
  get('scope').setAttribute('aria-pressed', String(useOuter))
  get('scope').textContent = useOuter ? 'Move hit inside' : 'Move hit outside'
  get('shared').classList.toggle('chosen', useOuter)
  get('marks').parentElement.classList.toggle('chosen', !useOuter)
}
get('scope').addEventListener('click', () => {
  useOuter = !useOuter
  drawCode()
})
let frames,
  step = 0,
  timer = null
function collect(module) {
  const api = new WebAssembly.Instance(module, { math: Math }).exports
  shots.forEach((v, i) => api.setShot(i, v))
  return [0, 1].flatMap(() => {
    api.main()
    return Array.from({ length: 7 }, (_, i) =>
      Array.from({ length: 5 }, (_, k) => api.readStep(i, k)),
    )
  })
}
function showMarks(where, score, row) {
  const flags = row.slice(1)
  const node = get(where)
  node.innerHTML = flags
    .map((x, i) => '<span class="' + (x ? 'on' : '') + '">' + (x ? '✓' : '·') + '</span>')
    .join('')
  node.setAttribute(
    'aria-label',
    flags.map((v, i) => 'Target ' + i + (v ? ' hit' : ' clear')).join(', '),
  )
  get(score).textContent = row[0]
}
function display() {
  const round = step < 7 ? 1 : 2,
    i = step % 7
  const last = i ? shots[i - 1] : -1
  const a = frames[0][step],
    b = frames[1][step]
  const gained = i && a[0] > frames[0][step - 1][0]
  get('heading').textContent = 'Round ' + round
  get('counter').textContent = i + ' / 6 shots'
  for (const [j, button] of [...get('shots').children].entries()) {
    button.classList.toggle('used', j < i)
    if (j === i - 1) button.setAttribute('aria-current', 'step')
    else button.removeAttribute('aria-current')
  }
  get('targets').innerHTML = a
    .slice(1)
    .map(
      (mark, j) =>
        '<div class="target ' +
        (mark ? 'hit' : '') +
        (last === j ? ' last' : '') +
        '"><div class="disc"><div><b>' +
        j +
        '</b></div></div><i></i></div>',
    )
    .join('')
  get('targets').setAttribute(
    'aria-label',
    'Shot ' + i + '. ' + (last === -1 ? 'No hits yet.' : 'Target ' + last + '.'),
  )
  showMarks('marks', 'score', a)
  showMarks('persist', 'lasting', b)
  get('next').textContent = step === 6 ? 'Start round 2' : step === 13 ? 'Replay' : 'Next shot'
  let text
  if (!step) text = 'All four boxes are clear. A new hit is worth one point.'
  else if (step === 7) text = 'New round. Only the local array clears its marks.'
  else if (step === 13)
    text =
      'Same shots. The fresh array scores ' +
      a[0] +
      ' again. The saved marks leave no new targets to score.'
  else if (step === 6)
    text = 'Six shots, ' + a[0] + ' distinct targets. Start round 2 with exactly the same shots.'
  else if (!gained) text = 'Target ' + last + ' already scored this round. No extra point.'
  else
    text =
      'Target ' +
      last +
      ' scores a point' +
      (round === 2
        ? ' with the local array. The outer array still has this mark from round 1.'
        : '.')
  get('note').textContent = text
  get('go').textContent = timer
    ? 'Pause'
    : step === 13
      ? 'Play again'
      : step
        ? 'Continue'
        : 'Play both rounds'
}
function stop() {
  clearInterval(timer)
  timer = null
}
function advance() {
  step = (step + 1) % 14
  if (step === 13) stop()
  display()
}
function replay() {
  stop()
  step = 0
  frames = modules.map(collect)
  get('shots').replaceChildren(
    ...shots.map((shot, i) => {
      const button = document.createElement('button')
      button.textContent = shot
      button.setAttribute('aria-label', 'Shot ' + (i + 1) + ', target ' + shot + '. Change target')
      button.addEventListener('click', () => {
        shots[i] = (shots[i] + 1) % 4
        replay()
        get('shots').children[i].focus()
      })
      return button
    }),
  )
  drawCode()
  display()
}
get('reset').addEventListener('click', () => {
  shots.splice(0, 6, 2, 0, 2, 1, 2, 0)
  replay()
})
get('next').addEventListener('click', () => {
  stop()
  advance()
})
get('go').addEventListener('click', () => {
  if (timer) {
    stop()
    display()
    return
  }
  if (step === 13) step = 0
  timer = setInterval(advance, 990)
  advance()
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    stop()
    display()
  }
})
get('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(source.textContent)
    get('copy').textContent = 'Copied'
  } catch {
    const selection = window.getSelection()
    selection.selectAllChildren(source)
    get('copy').textContent = 'Press Copy'
  }
  setTimeout(() => {
    get('copy').textContent = 'Copy code'
  }, 1700)
})
replay()
