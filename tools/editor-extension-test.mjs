import assert from 'node:assert/strict'
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync as write,
  readFileSync as read,
  existsSync,
} from 'node:fs'
import { resolve, join } from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { unzipSync, strFromU8 } from 'fflate'
import { files, version, makeVSIX } from './editor-extension-build.mjs'
import { host } from './editor-extension-host.mjs'

const archive = 'web/static/downloads/veyra-' + version + '.vsix'
const bytes = read(archive)
assert.ok(bytes.equals(read('web/static/downloads/veyra.vsix')))
assert.ok(bytes.equals(await makeVSIX()), 'Run node tools/editor.mjs to refresh the extension.')
const unpacked = unzipSync(bytes)
assert.deepEqual(Object.keys(unpacked).sort(), [...files].sort())
const manifest = strFromU8(unpacked['extension.vsixmanifest'])
assert.ok(manifest.includes('Version="' + version + '"'))
assert.ok(manifest.includes('Publisher="veyra-lang"'))
const pkg = JSON.parse(strFromU8(unpacked['extension/package.json']))
assert.equal(pkg.version, version)
const guideText = strFromU8(unpacked['extension/readme.md'])
assert.ok(guideText.includes('Version ' + version + ' bundles'))
assert.ok(
  guideText.includes('https://veyra-lang.github.io/veyra/downloads/veyra-' + version + '.vsix'),
)
const root = mkdtempSync(resolve('.tmp/editor-extension-check-'))
const dir = join(root, 'extension')
mkdirSync(dir)
for (const name of files) {
  assert.ok(!strFromU8(unpacked[name]).includes(process.cwd()))
  if (name.startsWith('extension/')) write(join(root, name), unpacked[name])
}
mkdirSync(join(root, 'node_modules', 'vscode'), { recursive: true })
write(
  join(root, 'node_modules', 'vscode', 'index.js'),
  'module.exports = globalThis.veyraEditorFixture',
)
const app = host(dir)
const {
  api,
  context,
  controls,
  providers,
  output,
  notes,
  errors,
  copied,
  diagnostics,
  builtin,
  panels,
  commands,
  events,
  open,
  edit,
  close,
  trust,
  run,
} = app
const live = diagnostics => diagnostics['veyra-execution']
globalThis.veyraEditorFixture = api
const extension = createRequire(import.meta.url)(join(dir, pkg.main))
delete globalThis.veyraEditorFixture
const source = 'pub fn multiply(n:int,m:int=3)->int=n*m\ntest "multiply" { assert multiply(4)==12 }'
const doc = await open(source)
const current = () => api.window.activeTextEditor
const lens = () => providers.CodeLens.provideCodeLenses(doc)
let html, recording, standalone
try {
  extension.activate(context)
  assert.deepEqual([...commands.keys()].sort(), pkg.contributes.commands.map(c => c.command).sort())
  assert.equal(controls.jobs, undefined)
  assert.equal(controls.tests, undefined)
  assert.equal(lens().length, 0)
  for (const name of [
    'test',
    'run',
    'trace',
    'copyTask',
    'preserve',
    'review',
    'diff',
    'openExample',
  ])
    await run(name)
  assert.equal(controls.jobs, undefined)
  assert.equal(copied.length, 0)
  assert.equal(panels.length, 0)
  assert.equal(errors.length, 0)
  assert.ok(notes.every(msg => msg.includes('trusted')))
  await run('navigate')
  assert.equal(current().document, doc)
  const point = new api.Position(1, 28)
  assert.equal(providers.Definition.provideDefinition(doc, point).range.start.line, 0)
  assert.equal(
    providers.Reference.provideReferences(
      doc,
      point,
      { includeDeclaration: true },
      { isCancellationRequested: false },
    ).length,
    2,
  )
  assert.match(providers.Hover.provideHover(doc, point).value, /multiply/)
  assert.equal(providers.DocumentSymbol.provideDocumentSymbols(doc).length, 2)
  assert.ok(
    providers.DocumentFormattingEdit.provideDocumentFormattingEdits(doc)[0].newText.includes(
      'pub fn multiply',
    ),
  )
  assert.ok(
    providers.CompletionItem.provideCompletionItems(doc).some(item => item.label === 'curve'),
  )
  await trust()
  assert.equal(controls.jobs, undefined)
  const { tests: explorer } = controls
  assert.equal(explorer.items.size, 1)
  const file = explorer.items.get(doc.uri.toString())
  const test = file.children.get('$test0')
  const token = {
    isCancellationRequested: false,
    onCancellationRequested: () => ({ dispose() {} }),
  }
  await explorer.run({ include: [file], exclude: [test] }, token)
  await explorer.run({ continuous: true }, token)
  assert.equal(controls.jobs, undefined)
  await explorer.run({ include: [test] }, token)
  assert.deepEqual(
    explorer.runs.at(-1).map(item => item.type),
    ['enqueued', 'started', 'passed', 'end'],
  )
  const tests = lens().find(l => l.command.command === 'veyra.test')
  assert.ok(tests)
  await api.commands.executeCommand(tests.command.command, ...tests.command.arguments)
  assert.ok(output.lines.some(line => line.includes('PASS') && line.includes('multiply')))
  controls.answer = '14'
  await run('run')
  assert.match(output.lines.join(' '), /= 42/)
  await run('preserve')
  await edit(doc, source.replace('n*m', 'n+m').replace('==12', '==7'))
  const before = controls.jobs
  await api.commands.executeCommand(tests.command.command, ...tests.command.arguments)
  assert.equal(controls.jobs, before)
  await run('test')
  assert.ok(output.lines.some(line => line.includes('PASS')))
  await run('diff')
  assert.equal(builtin[0].name, 'vscode.diff')
  assert.equal(builtin[0].args[1], doc.uri)
  await run('review')
  const baseline = current().document
  assert.equal(baseline.uri.scheme, 'veyra-original')
  assert.equal(baseline.getText(), source)
  assert.ok(output.lines.some(line => line.includes('FAIL') && line.includes('original')))
  assert.equal(current().selection.start.line, 1)
  assert.equal(live(diagnostics).get(baseline.uri)[0].code, 'V3003')
  await api.window.showTextDocument(doc)
  await edit(doc, source)
  await run('review')
  assert.ok(output.lines.some(line => line.includes('2 / 2')))
  assert.equal(live(diagnostics).get(baseline.uri).length, 0)
  await run('forget')
  assert.ok(providers['veyra-original'].provideTextDocumentContent(baseline.uri).startsWith('//'))
  controls.answer = 'Keep the public signature and add a boundary test.'
  await run('copyTask')
  assert.equal(copied.length, 1)
  assert.ok(copied[0].endsWith(source))
  assert.ok(!copied[0].includes(doc.uri.toString()))
  await edit(doc, source.replace('==12', '==13'))
  const trace = lens().find(l => l.command.command === 'veyra.trace')
  await explorer.run({}, token)
  const failure = explorer.runs.at(-1).find(item => item.type === 'failed')
  assert.equal(failure.message.location.range.start.line, 1)
  assert.equal(failure.message.actualOutput, '12')
  assert.equal(failure.message.expectedOutput, '13')
  await api.commands.executeCommand(trace.command.command, ...trace.command.arguments)
  const panel = panels.at(-1)
  assert.ok(panel?.options.enableScripts)
  assert.equal(panel.options.enableCommandUris, false)
  assert.deepEqual(panel.options.localResourceRoots, [])
  html = panel.webview.html
  assert.match(html, /default-src 'none'/)
  assert.match(html, /script-src 'nonce-[A-Za-z0-9+/=]+'/)
  assert.doesNotMatch(html, /unsafe-eval|pub fn multiply/)
  await panel.send({ kind: 'ready' })
  recording = panel.log.find(msg => msg.kind === 'recording')
  assert.equal(recording.report.fault.line, 2)
  const last = recording.report.frames.length - 1
  await panel.send({ kind: 'jump', index: last })
  assert.equal(current().selection.start.line, 1)
  const selection = current().selection
  await panel.send({ kind: 'jump', index: -1 })
  assert.equal(current().selection, selection)
  controls.save = api.Uri.file(join(root, 'trace.json'))
  await panel.send({ kind: 'save-json' })
  assert.deepEqual(
    JSON.parse(read(controls.save.fsPath)),
    JSON.parse(JSON.stringify(recording.report)),
  )
  standalone = join(root, 'trace.html')
  controls.save = api.Uri.file(standalone)
  await panel.send({ kind: 'save-html' })
  assert.ok(existsSync(standalone))
  assert.match(read(standalone, 'utf8'), /script-src 'sha256-/)
  await panel.send({ kind: 'save-html' })
  assert.ok(errors.pop().includes('new file'))
  await edit(doc, 'pub fn main()->int=missingName')
  assert.equal(panel.log.at(-1).kind, 'changed')
  await panel.send({ kind: 'jump', index: last })
  assert.equal(current().selection, selection)
  assert.equal(live(diagnostics).get(doc.uri).length, 0)
  await run('run')
  assert.equal(diagnostics.veyra.get(doc.uri).length, 1)
  await edit(doc, 'pub fn main(){while true {}}')
  const pending = run('run')
  await new Promise(resolve => setImmediate(resolve))
  await run('stop')
  await pending
  assert.equal(live(diagnostics).get(doc.uri).length, 0)
  const discard = run('run')
  await new Promise(resolve => setImmediate(resolve))
  await edit(doc, source)
  await discard
  assert.equal(live(diagnostics).get(doc.uri).length, 0)
  const old = controls.jobs
  controls.answer = '2'
  controls.beforeAnswer = () => {
    api.workspace.isTrusted = false
  }
  await run('run')
  delete controls.beforeAnswer
  assert.equal(controls.jobs, old)
  await trust()
  const sample =
    'pub fn cap(n: int) -> int = clamp(n, 0, 256)\ntest "range" for n in samples(512, seed:37) {assert cap(n)<=255}'
  await edit(doc, sample)
  await run('test')
  assert.match(output.lines.join('\n'), /n = 256/)
  assert.match(output.lines.join('\n'), /let n: int = 256/)
  assert.ok(lens().some(l => l.command.command === 'veyra.openExample'))
  await run('openExample')
  const newDoc = current().document
  assert.notEqual(newDoc, doc)
  assert.equal(newDoc.uri.scheme, 'untitled')
  assert.ok(newDoc.getText().startsWith(sample + '\n\ntest "Replay'))
  assert.match(newDoc.getText(), /let n: int = 256/)
  assert.equal(doc.getText(), sample)
  assert.equal(current().selection.start.line, 3)
  await close(newDoc)
  await api.window.showTextDocument(doc)
  await edit(doc, sample.replace('0, 256', '0, 255'))
  await run('preserve')
  await edit(doc, sample.split('\n')[0])
  await run('review')
  assert.match(output.lines.join('\n'), /let n: int = 256/)
  await run('openExample')
  assert.match(current().document.getText(), /let n: int = 256/)
  assert.equal(doc.getText(), sample.split('\n')[0])
  await api.window.showTextDocument(doc)
  const broken = 'pub fn main()->int=missing\ntest "works"{assert main()==42}'
  await edit(doc, broken)
  await run('preserve')
  await edit(doc, broken.replace('missing', '42'))
  await run('review')
  assert.match(output.lines.join('\n'), /stopped before checking/)
  assert.ok(!output.lines.some(line => line.includes('REPAIR CHECK')))
  await api.window.showTextDocument(doc)
  controls.repair = true
  await run('review')
  assert.match(output.lines.join('\n'), /REPAIR CHECK/)
  assert.match(output.lines.join('\n'), /Preserved tests · 1/)
  assert.match(output.lines.join('\n'), /2 \/ 2 checks passed/)
  await edit(doc, 'pub fn main(')
  await run('preserve')
  await edit(doc, 'pub fn main()->int=42')
  await run('review')
  assert.match(output.lines.join('\n'), /Only the proposal can be checked/)
  assert.match(output.lines.join('\n'), /No test assertions ran/)
  await edit(doc, source)
  await run('preserve')
  const noTests = source.split('\n')[0]
  await edit(doc, noTests)
  await run('review')
  assert.match(output.lines.join('\n'), /Original tests absent from the proposal · 1\n  multiply/)
  assert.equal(doc.getText(), noTests)
  await close(doc)
  assert.ok(panel.closed)
  assert.deepEqual(errors, [])
} finally {
  await extension.deactivate()
  for (const item of context.subscriptions.reverse()) await item.dispose()
}
assert.equal(commands.size, 0)
assert.ok(Object.values(events).every(event => !event.listeners.size))
console.log(
  'VSIX',
  version,
  'verified ·',
  files.length,
  'entries ·',
  controls.jobs,
  'command jobs · trust, Test Explorer, revisions, review, replay and disposal passed',
)

if (process.argv.includes('--browser')) {
  const { chromium, webkit } = await import('playwright-core')
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch({ headless: true })
    try {
      const page = await browser.newPage({ viewport: { width: 830, height: 840 } })
      const issues = []
      page.setDefaultTimeout(6000)
      page.on('pageerror', e => issues.push(e.message))
      page.on('request', r => {
        if (!r.url().startsWith('file:')) issues.push('External resource requested')
      })
      await page.evaluate(() => {
        window.actions = []
        window.acquireVsCodeApi = () => ({ postMessage: m => window.actions.push(m) })
      })
      await page.setContent(html)
      assert.deepEqual(await page.evaluate(() => window.actions), [{ kind: 'ready' }])
      const send = data =>
        page.evaluate(
          message => window.dispatchEvent(new MessageEvent('message', { data: message })),
          data,
        )
      await send(recording)
      await page.locator('#prev').click()
      await page.getByRole('button', { name: /Open line/ }).click()
      assert.equal(await page.evaluate(() => window.actions.at(-1).kind), 'jump')
      await page.locator('#pin').click()
      assert.equal(await page.locator('#pin').getAttribute('aria-pressed'), 'true')
      await page.locator('#next').click()
      await page.locator('#html').click()
      assert.equal(await page.evaluate(() => window.actions.at(-1).kind), 'save-html')
      await send({ kind: 'changed' })
      assert.ok(await page.getByRole('button', { name: 'Source changed' }).isDisabled())
      await page.goto(pathToFileURL(standalone).href)
      await page.locator('#prev').click()
      await page.locator('#next').click()
      assert.match(await page.locator('#fault').textContent(), /Expected 12 == 13/)
      await page.setViewportSize({ width: 390, height: 844 })
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      assert.deepEqual(issues, [])
      console.log(engine.name(), 'packaged replay and exported HTML passed')
    } finally {
      await browser.close()
    }
  }
}
