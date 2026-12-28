import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync as write, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createRequire } from 'node:module'
import { unzipSync } from 'fflate'
import { makeVSIX } from '../tools/editor-extension-build.mjs'
import { host } from '../tools/editor-extension-host.mjs'
import { execute } from '../editor/operations.mjs'

const earlier = 'fn price(n:int)->int=n*3\ntest "final price" {assert main()==6}'
const program = 'pub fn main()->int=price(2)\ntest "check" {assert main()==6}'
const units = [
  { name: 'original.vey', source: earlier },
  { name: 'invoice.vey', source: program },
]
test('editor jobs keep linked files in the exact order, isolate the preserved label and enforce one shared limit', () => {
  const request = { units, index: 1, source: program }
  const tests = execute({ ...request, action: 'tests', testIds: ['$test0', '$test1'] })
  assert.deepEqual(
    tests.checks.map(t => t.title),
    ['final price', 'check'],
  )
  assert(tests.ok)
  const edited = program.replace('==6', '==7')
  const a = execute({ action: 'review', units, index: 1, source: program, original: edited })
  assert.equal(a.ok, false)
  assert.equal(a.checks.at(-1).diagnostic.file, 'original-1.vey')
  const invalid = [
    { units: units.toReversed() },
    { index: 0 },
    { index: 99 },
    { units: [{ name: '../outside.vey', source: earlier }, units[1]] },
    { units: [units[1], units[1]] },
    { units: [{ ...units[0], source: ' '.repeat(512000) }, units[1]] },
    { units: [{ name: 'x.vey' }, units[1]] },
  ]
  for (const change of invalid) {
    const failed = execute({ ...request, ...change, action: 'run', entry: 'main' })
    assert.equal(failed.ok, false)
    assert.ok(failed.diagnostic)
  }
  assert.equal(execute({ ...request, source: earlier, index: 0, action: 'task' }).ok, false)
})
async function extension(t) {
  const root = mkdtempSync(join(tmpdir(), 'veyra-vsix-project-'))
  const dir = join(root, 'extension')
  mkdirSync(dir)
  const zip = unzipSync(await makeVSIX())
  for (const name of ['extension.cjs', 'worker.cjs'])
    write(join(dir, name), zip['extension/' + name])
  const shim = join(root, 'node_modules', 'vscode')
  mkdirSync(shim, { recursive: true })
  write(join(shim, 'index.js'), 'module.exports = globalThis.veyraEditorFixture')
  const app = host(dir)
  globalThis.veyraEditorFixture = app.api
  let entry
  try {
    entry = createRequire(import.meta.url)(join(dir, 'extension.cjs'))
  } finally {
    delete globalThis.veyraEditorFixture
  }
  t.after(async () => {
    await entry.deactivate()
    for (const item of app.context.subscriptions.reverse()) await item.dispose()
    rmSync(root, { recursive: true, force: true })
  })
  entry.activate(app.context)
  return app
}
test('the bundled VSIX links only chosen open documents and invalidates every stale calculation', async t => {
  const app = await extension(t)
  const {
    open,
    close,
    edit,
    api,
    notes,
    errors,
    run,
    providers,
    output,
    diagnostics,
    controls,
    copied,
    panels,
  } = app
  const pricing = await open(earlier)
  const unrelated = await open('pub fn main()->int=999 // do not include')
  const main = await open(program)
  const select = doc => api.window.showTextDocument(doc)
  const current = () => api.window.activeTextEditor.document
  const point = new api.Position(0, 20)
  const issues = doc => diagnostics.veyra.get(doc.uri)
  const lenses = doc => providers.CodeLens.provideCodeLenses(doc)
  const runTest = doc => lenses(doc).find(z => z.command.command === 'veyra.test').command
  const sequence = []
  const pick = api.window.showQuickPick
  api.window.showQuickPick = (list, options) => {
    if (!options.title.startsWith('Choose dependencies')) return pick(list, options)
    const doc = sequence.shift()
    return list.find(item => item.doc === doc)
  }
  const link = async () => {
    sequence.push(pricing, undefined)
    await run('linkOpen')
  }
  assert.equal(issues(main)[0].code, 'V2102')
  await run('linkOpen')
  assert.match(notes.at(-1), /trusted/)
  assert.equal(controls.jobs, undefined)
  await app.trust()
  await link()
  assert.match(notes.at(-1), /Linked in order/)
  assert.deepEqual(issues(main), [])
  assert.deepEqual(issues(pricing), [])
  assert.equal(controls.jobs, undefined)
  assert.equal(providers.Definition.provideDefinition(main, point).uri, pricing.uri)
  const refs = providers.Reference.provideReferences(
    main,
    point,
    { includeDeclaration: true },
    { isCancellationRequested: false },
  )
  assert.deepEqual(
    refs.map(d => d.uri),
    [pricing.uri, main.uri],
  )
  assert.equal(controls.tests.items.size, 2)
  assert.equal(runTest(main).arguments[0].testId, '$test1')
  assert.equal(runTest(pricing).arguments[0].testId, '$test0')
  await run('run')
  assert.match(output.lines.join('\n'), /main\(\) = 6/)
  await run('test')
  assert.match(output.lines.join('\n'), /1 \/ 1 checks passed/)
  await controls.tests.run(
    {},
    { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) },
  )
  assert.equal(controls.tests.runs.at(-1).filter(t => t.type === 'passed').length, 2)
  const stale = runTest(main)
  await run('trace', { entry: 'main' })
  const panel = panels.at(-1)
  await panel.send({ kind: 'ready' })
  const frames = panel.log.find(z => z.kind === 'recording').report.frames
  const where = frames.findIndex(f => f.where?.file === 'session-0.vey')
  assert(where >= 0)
  await panel.send({ kind: 'jump', index: where })
  const target = api.window.visibleTextEditors.find(e => e.document === pricing)
  assert.equal(target.selection.start.line, 0)
  const oldSelection = target.selection
  controls.answer = 'Keep prices consistent.'
  let taskPrompt = ''
  const box = api.window.showInputBox
  api.window.showInputBox = options => {
    taskPrompt = options.prompt
    return box(options)
  }
  await run('copyTask')
  assert.equal(copied.length, 1)
  assert.match(taskPrompt, /session-0\.vey.*session-2\.vey/)
  assert.match(copied[0], /final price/)
  assert.doesNotMatch(copied[0], /do not include/)
  assert(copied[0].endsWith(program))
  await edit(pricing, earlier.replace('n*3', 'n*4'))
  assert.equal(panel.log.at(-1).kind, 'changed')
  await panel.send({ kind: 'jump', index: where })
  assert.equal(target.selection, oldSelection)
  const before = controls.jobs
  await api.commands.executeCommand(stale.command, ...stale.arguments)
  assert.match(notes.at(-1), /changed/)
  await run('review')
  assert.match(notes.at(-1), /dependencies differ/)
  assert.equal(controls.jobs, before)
  await edit(pricing, earlier)
  await edit(main, program.replace('price(2)', 'price(3)'))
  await run('review')
  assert.equal(current(), pricing)
  assert.equal(diagnostics['veyra-execution'].get(pricing.uri)[0].range.start.line, 1)
  await run('copyTask')
  assert.equal(copied.length, 1)
  assert.match(notes.at(-1), /main document/)
  await select(main)
  await edit(main, program)
  await run('review')
  assert.match(output.lines.join('\n'), /4 \/ 4 checks passed/)
  const results = controls.jobs
  controls.beforeAnswer = () => {
    void edit(pricing, earlier + '\n')
  }
  await run('copyTask')
  delete controls.beforeAnswer
  assert.equal(copied.length, 1)
  assert.equal(controls.jobs, results)
  await edit(pricing, earlier)
  await run('run')
  assert.match(output.lines.join('\n'), /main\(\) = 6/)
  // A preserved snapshot can depend on functions declared in another tab.
  await edit(main, program.replace('==6', '==7'))
  await run('preserve')
  await edit(main, program)
  await run('review')
  const baseline = current()
  assert.equal(baseline.uri.scheme, 'veyra-original')
  assert.deepEqual(issues(baseline), [])
  assert.equal(diagnostics['veyra-execution'].get(baseline.uri)[0].code, 'V3003')
  await select(main)
  await run('unlink')
  assert.equal(issues(main)[0].code, 'V2102')
  await link()
  assert.deepEqual(issues(main), [])
  await close(pricing)
  assert.equal(issues(main)[0].code, 'V2102')
  assert.match(notes.at(-1), /Unlinked/)
  assert.deepEqual(errors, [])
  assert.equal(unrelated.getText(), 'pub fn main()->int=999 // do not include')
})
