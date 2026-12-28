import { lstatSync, mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

export const example = {
  'index.html': `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Veyra scorekeeper</title>
</head>
<body>
  <main>
    <p class="label"><img alt="" width="26" height="26" id="mark"> Scorekeeper</p>
    <h1 id="title">Practice round</h1>
    <p><output id="score" aria-live="polite">0</output> points</p>
    <button id="add">Add points</button>
    <p id="taps"></p>
    <p class="hint">Change the multiplier in score.vey. Your next click uses the new rule.</p>
  </main>
  <script type="module" src="./main.ts"></script>
</body>
</html>
`,
  'score.vey': `state points = 0

pub fn add(units: int) -> int {
    points += units * 3
    return points
}

pub fn current() -> int = points
`,
  'tsconfig.json':
    JSON.stringify(
      {
        compilerOptions: {
          strict: true,
          noEmit: true,
          target: 'ES2022',
          module: 'ESNext',
          moduleResolution: 'Bundler',
          allowImportingTsExtensions: true,
          types: [],
        },
        include: ['*.ts'],
      },
      null,
      2,
    ) + '\n',
  'env.d.ts': `interface Score {
  add(units: number): number
  current(): number
}
declare module '*.vey' {
  const functions: Score
  export default functions
}
declare module '*.svg' {
  const url: string
  export default url
}
declare module '*.css' {}
interface HotData { taps?: number }
interface ImportMeta {
  readonly hot?: {
    data: HotData
    accept(): void
    accept(file: string, callback: (next: { default: Score }) => void): void
    dispose(callback: (data: HotData) => void): void
  }
}
`,
  'settings.ts': `export const title: string = 'Practice round'
export const units: number = 1
`,
  'main.ts': `import './style.css'
import mark from './mark.svg'
import score from './score.vey'
import { title, units } from './settings.ts'

const button = document.querySelector<HTMLButtonElement>('#add')!
document.querySelector<HTMLImageElement>('#mark')!.src = mark
document.querySelector('#title')!.textContent = title
let model = score
let taps: number = import.meta.hot?.data.taps ?? 0

function render() {
  document.querySelector('#score')!.textContent = String(model.current())
  document.querySelector('#taps')!.textContent = taps + (taps === 1 ? ' click' : ' clicks')
}
function add() {
  taps += 1
  model.add(units)
  render()
}
button.addEventListener('click', add)
render()

if (import.meta.hot) {
  import.meta.hot.accept()
  import.meta.hot.accept('./score.vey', next => {
    model = next.default
    render()
  })
  import.meta.hot.dispose(data => {
    data.taps = taps
    button.removeEventListener('click', add)
  })
}
`,
  'style.css': `:root { --accent: #c53713; color: #191a16; background: #f8f6ef; }
body { margin: 0; min-height: 100vh; display: grid; place-items: center; font: 600 17px/1.5 system-ui, sans-serif; }
main { width: min(460px, 85vw); padding: 32px 0; }
.label { display: flex; gap: 12px; align-items: center; font: 14px monospace; text-transform: uppercase; }
h1 { font-size: clamp(36px, 8vw, 56px); letter-spacing: -.05em; margin: 24px 0 0; }
output { color: var(--accent); font-size: clamp(72px, 16vw, 116px); line-height: 1.1; font-variant-numeric: tabular-nums; }
button { padding: 12px 24px; border: 0; background: #191a16; color: white; border-radius: 6px; cursor: pointer; font: inherit; }
button:hover { background: var(--accent); }
.hint { color: #5f615a; font-size: 15px; border-top: 1px solid #d3d1c7; padding-top: 22px; }
`,
  'mark.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><path fill="#c53713" d="M2 19h8v11H2zm10-9h8v20h-8zm10-8h8v28h-8z"/></svg>\n`,
}

export function createProject(path = 'scorekeeper') {
  const root = resolve(path)
  const dir = lstatSync(root, { throwIfNoEntry: false })
  if (dir && !dir.isDirectory()) throw Error('Choose a regular project directory')
  const files = Object.keys(example)
  for (const name of files)
    if (lstatSync(join(root, name), { throwIfNoEntry: false }))
      throw Error('Refusing to overwrite ' + name)
  mkdirSync(root, { recursive: true })
  for (const [name, text] of Object.entries(example))
    writeFileSync(join(root, name), text, { flag: 'wx' })
  return { root, files }
}
