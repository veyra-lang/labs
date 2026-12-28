import * as editor from 'vscode'
import { documentInfo, projectInfo } from '../src/language-service.mjs'
import { parseArguments } from '../src/arguments.mjs'
import { jobs } from './jobs.mjs'
import { testExplorer } from './testing.mjs'
import { chooseProject, unchangedDependencies, baselineName } from './project.mjs'
import { argumentsFor, signature } from './navigation.mjs'
import { replay } from './replay.mjs'

const range = r => new editor.Range(r.start.line, r.start.character, r.end.line, r.end.character)
const clean = text =>
  String(text)
    .replace(/[\x00-\x1f\x7f]+/g, ' ')
    .slice(0, 600)
const sourceLimit = 512000
const originalScheme = 'veyra-original'
const trusted = () => editor.workspace.isTrusted === true
const isSource = doc => doc?.languageId === 'veyra' && !doc.isClosed
let running

export function activate(context) {
  const keep = value => {
    context.subscriptions.push(value)
    return value
  }
  const cache = new Map()
  const diagnostics = keep(editor.languages.createDiagnosticCollection('veyra'))
  const runtime = keep(editor.languages.createDiagnosticCollection('veyra-execution'))
  const channel = keep(editor.window.createOutputChannel('Veyra'))
  const worker = jobs(context.asAbsolutePath('worker.cjs'))
  const originalChanged = keep(new editor.EventEmitter())
  const lensesChanged = keep(new editor.EventEmitter())
  let original,
    originalSerial = 0,
    display,
    pending,
    closed = false,
    example
  function saveExample(doc, result) {
    const previous = example
    const replay = result?.checks?.find(test => test.replay)?.replay
    if (replay) example = { doc, version: doc.version, replay }
    else if (previous?.doc === doc) example = undefined
    if (previous !== example) lensesChanged.fire()
  }
  async function openExample(pointer) {
    const saved = example
    if (!saved || !isSource(saved.doc) || saved.doc.version !== saved.version) {
      warn('Run a failing sampled test that produces a confirmed example first.')
      return
    }
    if (
      pointer?.version != null &&
      (pointer.version !== saved.version || pointer.uri !== saved.doc.uri.toString())
    ) {
      warn('The original test has changed. Run it again.')
      return
    }
    const source =
      current(saved.doc)
        ?.units?.map(f => f.source)
        .join('\n;\n') ?? saved.doc.getText()
    const content = source + '\n\n' + saved.replay.source
    const full = content.length <= sourceLimit
    const doc = await editor.workspace.openTextDocument({
      language: 'veyra',
      content: full ? content : saved.replay.source,
    })
    if (closed || !trusted() || example !== saved) return
    await editor.window.showTextDocument(doc, {
      viewColumn: editor.ViewColumn.Beside,
      preview: false,
    })
    await goTo(doc, full ? source.split(/\r\n?|\n/).length + 2 : 1, 1, true)
    if (!full)
      warn('The combined module exceeds the editor limit. The new tab contains the test only.')
  }
  const explorer = testExplorer(
    editor,
    keep,
    async (doc, testIds, token) => {
      if (!trusted() || closed || doc.isClosed) return null
      if (pending || worker.busy)
        throw Error('Cancel the active calculation before running another.')
      pending = doc
      const version = doc.version
      const item = current(doc)
      try {
        const result = await worker.launch({ action: 'tests', ...input(doc, item), testIds }, token)
        if (
          result &&
          trusted() &&
          !closed &&
          !doc.isClosed &&
          doc.version === version &&
          cache.get(doc) === item &&
          !token.isCancellationRequested
        )
          saveExample(doc, result)
        return result
      } finally {
        if (pending === doc) pending = undefined
      }
    },
    (doc, name) => owner(doc, name),
  )
  let stopping
  const stop = () => {
    if (closed) return stopping
    closed = true
    display?.dispose()
    display = original = example = linked = undefined
    for (const entry of cache.values()) clearTimeout(entry.timer)
    cache.clear()
    explorer.dispose()
    stopping = worker.dispose()
    return stopping
  }
  running = stop
  keep({ dispose: stop })
  const warn = message => {
    if (!closed) void editor.window.showWarningMessage(message)
  }
  const tell = message => {
    if (!closed) void editor.window.showInformationMessage(message)
  }
  function remember(doc, info) {
    const old = original
    original = {
      source: doc.getText(),
      dependencies: dependencies(cache.get(doc)),
      tests: info.projectTests ?? info.manifest?.tests.length ?? null,
      uri: editor.Uri.parse(originalScheme + ':/original-' + ++originalSerial + '.vey'),
    }
    if (old) {
      runtime.delete(old.uri)
      originalChanged.fire(old.uri)
    }
    lensesChanged.fire()
    return original.tests
  }
  function forget() {
    if (example) saveExample(example.doc, null)
    if (!original) return
    const old = original
    original = undefined
    runtime.delete(old.uri)
    originalChanged.fire(old.uri)
    lensesChanged.fire()
  }
  keep(
    editor.workspace.registerTextDocumentContentProvider(originalScheme, {
      onDidChange: originalChanged.event,
      provideTextDocumentContent(uri) {
        return trusted() && uri.toString() === original?.uri.toString()
          ? original.source
          : '// This preserved version is no longer available.'
      },
    }),
  )
  let linked,
    revision = 0
  const groupFor = doc => (trusted() && linked?.docs.includes(doc) ? linked : undefined)
  const owner = (doc, name) => groupFor(doc)?.files.get(name) ?? doc
  const eligible = doc => isSource(doc) && doc.uri.scheme !== originalScheme
  function input(doc, item) {
    return {
      source: doc.getText(),
      ...(item.group ? { units: item.units, index: item.index } : {}),
    }
  }
  function dependencies(item) {
    return item?.units?.slice(0, -1) ?? []
  }
  function store(doc, info, group, units, index) {
    const old = cache.get(doc)
    clearTimeout(old?.timer)
    if (group && info.manifest) {
      const m = info.manifest
      info = {
        ...info,
        projectTests: m.tests.length,
        manifest: { ...m, tests: m.tests.filter(t => t.file === units[index].name) },
      }
    }
    const entry = { info, version: doc.version, group, units, index, revision: ++revision }
    cache.set(doc, entry)
    explorer.update(doc, info)
    diagnostics.set(
      doc.uri,
      info.diagnostics.map(d =>
        Object.assign(
          new editor.Diagnostic(range(d.range), d.message, editor.DiagnosticSeverity.Error),
          { code: d.code, source: 'Veyra' },
        ),
      ),
    )
    return entry
  }
  function current(doc) {
    if (!isSource(doc) || closed) return
    const old = cache.get(doc)
    const group = groupFor(doc)
    if (old?.info && old.version === doc.version && old.group === group) return old
    if (
      trusted() &&
      doc.uri.scheme === originalScheme &&
      original?.dependencies.length &&
      doc.uri.toString() === original.uri.toString()
    ) {
      // Show the preserved module with its original dependencies. These
      // earlier snapshots need not match any still-open, editable tabs.
      const name = baselineName(original.dependencies)
      const docs = projectInfo([...original.dependencies, { name, source: doc.getText() }])
      const saved = docs.get(name)
      return store(doc, {
        ...saved,
        lookup(pos) {
          const selected = saved.lookup(pos)
          return selected?.uri === name ? selected : undefined
        },
        findReferences(pos, include) {
          return saved.findReferences(pos, include).filter(item => item.uri === name)
        },
      })
    }
    if (!group) return store(doc, documentInfo(doc.getText(), 'current.vey'))
    const units = group.snapshot()
    const analysis = projectInfo(units)
    for (const [index, member] of group.docs.entries())
      store(member, analysis.get(units[index].name), group, units, index)
    return cache.get(doc)
  }
  function changeProject(next) {
    const changed = new Set([...(linked?.docs ?? []), ...(next?.docs ?? [])])
    for (const doc of changed) invalidated(doc)
    linked = next
    for (const doc of changed) current(doc)
    lensesChanged.fire()
  }
  function invalidated(doc) {
    const stale = cache.get(doc)
    clearTimeout(stale?.timer)
    cache.delete(doc)
    explorer.remove(doc)
    if (example?.doc === doc) saveExample(doc, null)
    if (pending === doc) void worker.cancel()
    if (display?.document === doc) display.changed()
    diagnostics.delete(doc.uri)
    runtime.delete(doc.uri)
    if (original && isSource(doc) && doc.uri.scheme !== originalScheme) runtime.delete(original.uri)
  }
  keep(editor.workspace.onDidOpenTextDocument(current))
  keep(
    editor.workspace.onDidChangeTextDocument(({ document: doc }) => {
      if (!isSource(doc)) return
      for (const member of groupFor(doc)?.docs ?? [doc]) invalidated(member)
      if (groupFor(doc)) lensesChanged.fire()
      cache.set(doc, { timer: setTimeout(() => current(doc), 140) })
    }),
  )
  keep(
    editor.workspace.onDidCloseTextDocument(doc => {
      if (linked?.docs.includes(doc)) {
        changeProject(undefined)
        tell('Unlinked the project because one of its documents closed.')
      }
      invalidated(doc)
      if (display?.document === doc) {
        display.dispose()
        display = undefined
      }
    }),
  )
  keep(
    editor.workspace.onDidGrantWorkspaceTrust(() => {
      lensesChanged.fire()
      for (const [doc, item] of cache) if (item.info) explorer.update(doc, item.info)
    }),
  )
  for (const doc of editor.workspace.textDocuments) current(doc)
  keep(
    editor.languages.registerHoverProvider('veyra', {
      provideHover(doc, pos) {
        const value = current(doc)?.info.hover(pos)
        if (value) return new editor.Hover(new editor.MarkdownString().appendText(value))
      },
    }),
  )
  keep(
    editor.languages.registerDefinitionProvider('veyra', {
      provideDefinition(doc, pos) {
        const target = current(doc)?.info.lookup(pos)
        if (target)
          return new editor.Location(owner(doc, target.uri).uri, range(target.selectionRange))
      },
    }),
  )
  keep(
    editor.languages.registerReferenceProvider('veyra', {
      provideReferences(doc, pos, options, token) {
        const item = current(doc)
        if (!item || token.isCancellationRequested) return []
        return item.info
          .findReferences(pos, options.includeDeclaration)
          .map(({ uri, range: place }) => new editor.Location(owner(doc, uri).uri, range(place)))
      },
    }),
  )
  keep(
    editor.languages.registerDocumentSymbolProvider('veyra', {
      provideDocumentSymbols(doc) {
        return current(doc)?.info.symbols.map(
          s =>
            new editor.DocumentSymbol(
              s.name,
              s.detail,
              s.kind - 1,
              range(s.range),
              range(s.selectionRange),
            ),
        )
      },
    }),
  )
  keep(
    editor.languages.registerDocumentFormattingEditProvider('veyra', {
      provideDocumentFormattingEdits(doc) {
        return current(doc)
          ?.info.formatting()
          .map(e => editor.TextEdit.replace(range(e.range), e.newText))
      },
    }),
  )
  keep(
    editor.languages.registerCompletionItemProvider('veyra', {
      provideCompletionItems(doc) {
        return current(doc)
          ?.info.complete()
          .map(c =>
            Object.assign(new editor.CompletionItem(c.label), {
              insertText: c.insertText ?? c.label,
              detail: c.detail,
            }),
          )
      },
    }),
  )
  keep(
    editor.languages.registerCodeLensProvider('veyra', {
      onDidChangeCodeLenses: lensesChanged.event,
      provideCodeLenses(doc) {
        if (!trusted() || doc.uri.scheme === originalScheme) return []
        const item = current(doc)
        const info = item?.info
        if (!info?.manifest) return []
        const links = []
        function add(at, title, command, target) {
          links.push(
            new editor.CodeLens(at, {
              title,
              command: 'veyra.' + command,
              arguments: [
                {
                  uri: doc.uri.toString(),
                  version: doc.version,
                  revision: item.revision,
                  ...target,
                },
              ],
            }),
          )
        }
        const top = new editor.Range(0, 0, 0, 0)
        if (original && (!item.group || item.group.entry === doc))
          add(top, 'Check preserved tests', 'review')
        if (example?.doc === doc) add(top, 'Open reproducing test', 'openExample')
        const start = info.manifest.functions.find(f => f.name === 'main')
        if (start) {
          const at = info.symbols.find(s => s.name === 'main')
          if (at) add(range(at.range), 'Run main', 'run', { entry: 'main' })
        }
        for (const test of info.manifest.tests.slice(0, 512)) {
          const line = test.line - 1,
            at = new editor.Range(line, 0, line, 0)
          add(at, 'Run test', 'test', { testId: test.name })
          add(at, 'Trace test', 'trace', { testId: test.name })
        }
        return links
      },
    }),
  )

  async function goTo(doc, line = 1, column = 1, stay = false) {
    if (!isSource(doc)) return
    const p = doc.validatePosition(
      new editor.Position(Math.max(0, line - 1), Math.max(0, column - 1)),
    )
    const existing = editor.window.visibleTextEditors.find(e => e.document === doc)
    const target =
      existing && stay
        ? existing
        : await editor.window.showTextDocument(doc, {
            viewColumn: existing?.viewColumn ?? editor.ViewColumn.One,
            preserveFocus: stay,
            preview: false,
          })
    target.selection = new editor.Selection(p, p)
    target.revealRange(
      new editor.Range(p, p),
      editor.TextEditorRevealType.InCenterIfOutsideViewport,
    )
  }
  function reportProblem(issue) {
    const line = Number.isSafeInteger(issue.line) ? Math.max(0, issue.line - 1) : 0
    const column = Number.isSafeInteger(issue.column) ? Math.max(0, issue.column - 1) : 0
    const width = Math.max(1, Math.min(1000, issue.length || 1))
    const message = [issue.message, issue.hint].filter(Boolean).map(clean).join(' ')
    const marker = new editor.Diagnostic(
      new editor.Range(line, column, line, column + width),
      message,
      editor.DiagnosticSeverity.Error,
    )
    marker.source = 'Veyra execution'
    if (issue.code) marker.code = issue.code
    return marker
  }
  async function showResult(doc, info, request, result) {
    channel.clear()
    if (result.checks) saveExample(doc, result)
    const failures = []
    const base = baselineName(request.units)
    const preserved = issue => issue.file === base && request.action === 'review'
    const record = issue => {
      if (!issue) return
      failures.push(issue)
      channel.appendLine(
        [
          preserved(issue)
            ? 'original'
            : request.units
              ? clean(issue.file ?? request.units[request.index].name)
              : 'current',
          issue.line ?? 1,
          issue.column ?? 1,
        ].join(':') +
          '  ' +
          clean(issue.code ?? '') +
          '  ' +
          clean(issue.message),
      )
      if (issue.locals && Object.keys(issue.locals).length)
        channel.appendLine('  ' + clean(JSON.stringify(issue.locals)))
    }
    if (request.action === 'run' && result.ok) {
      channel.appendLine(
        request.entry +
          '(' +
          request.args.join(', ') +
          ') = ' +
          result.result +
          '  ·  ' +
          result.type +
          '  ·  ' +
          result.memory +
          ' bytes',
      )
      channel.show(true)
      return
    }
    if (request.action === 'review') {
      if (result.repair) {
        const { retainedTests, note, original: issue } = result.repair
        channel.appendLine('REPAIR CHECK · ' + clean(note))
        channel.appendLine('Preserved tests · ' + retainedTests)
        channel.appendLine('Original diagnostic · ' + clean(issue.message))
        if (!retainedTests && !result.checks.length) channel.appendLine('No test assertions ran.')
        warn(note)
      } else if (result.phase === 'original') {
        channel.appendLine('Review stopped before checking the proposal.')
      } else {
        channel.appendLine('Preserved tests · ' + (original.tests ?? 'unknown'))
        if (original.tests === 0)
          channel.appendLine(
            'No original assertions. Review covers the interface and any proposed tests.',
          )
      }
      if (result.tests?.missing?.length) {
        const missing = result.tests.missing
        channel.appendLine('Original tests absent from the proposal · ' + missing.length)
        for (const name of missing) channel.appendLine('  ' + clean(name))
        warn(
          'The proposal omits ' +
            missing.length +
            ' original tests. See Veyra output for their names. Your document is unchanged.',
        )
      }
      if (result.storage)
        channel.appendLine(
          'Payload in bytes · ' +
            result.storage.original +
            ' before · ' +
            result.storage.candidate +
            ' after',
        )
      for (const change of result.changes ?? []) {
        const at = info.symbols.find(s => s.name === change.name)?.range.start
        record({
          message:
            'Public ' + change.kind + ' entry ' + change.name + ' was ' + change.reason + '.',
          line: (at?.line ?? 0) + 1,
          column: (at?.character ?? 0) + 1,
        })
      }
    }
    for (const test of result.checks ?? []) {
      channel.appendLine(
        (test.ok ? 'PASS' : 'FAIL') +
          '  ' +
          test.group +
          '  ' +
          clean(test.title) +
          (test.invocations > 1 ? '  ·  ' + test.invocations + ' samples' : '') +
          (test.ok ? '  ·  debug and optimized' : '  ·  ' + test.build),
      )
      if (test.diagnostic) record(test.diagnostic)
      if (test.replay) {
        channel.appendLine(clean(test.replay.summary))
        channel.appendLine(test.replay.source)
        channel.appendLine('Use Veyra · Open Reproducing Test to inspect an editable copy.')
      }
    }
    if (result.checks?.length)
      channel.appendLine(
        result.checks.filter(t => t.ok).length + ' / ' + result.checks.length + ' checks passed',
      )
    if (result.diagnostic) record(result.diagnostic)
    if (request.action === 'trace' && result.report) {
      display?.dispose()
      const next = replay(
        editor,
        doc,
        doc.version,
        result.report,
        (origin, line, col, stay, file) => goTo(owner(origin, file), line, col, stay),
        () => {
          if (display === next) display = undefined
        },
      )
      display = next
    } else if (request.action === 'task' && result.prompt) {
      await editor.env.clipboard.writeText(result.prompt)
      if (
        closed ||
        !trusted() ||
        doc.isClosed ||
        doc.version !== info.version ||
        cache.get(doc) !== info.item
      )
        return
      const n = remember(doc, info)
      if (n === null)
        tell(
          'Copied the task and preserved a source with diagnostics. Review can offer a repair check.',
        )
      else
        tell(
          (request.units
            ? 'Copied all linked sources and the task locally. '
            : 'Copied this document and the task locally. ') +
            'Preserved ' +
            n +
            ' original tests.',
        )
      return
    } else channel.show(true)
    if (failures.length) {
      const fromOriginal = failures.filter(preserved)
      const marked = new Map()
      for (const problem of failures) {
        if (preserved(problem)) continue
        const destination = owner(doc, problem.file)
        if (!marked.has(destination)) marked.set(destination, [])
        marked.get(destination).push(reportProblem(problem))
      }
      for (const [target, items] of marked) runtime.set(target.uri, items)
      if (fromOriginal.length && original) {
        const snapshot = original
        const base = await editor.workspace.openTextDocument(snapshot.uri)
        if (
          closed ||
          original !== snapshot ||
          !trusted() ||
          doc.isClosed ||
          doc.version !== info.version ||
          cache.get(doc) !== info.item
        )
          return
        runtime.set(snapshot.uri, fromOriginal.map(reportProblem))
        await goTo(base, fromOriginal[0].line, fromOriginal[0].column)
      } else if (!result.report)
        await goTo(owner(doc, failures[0].file), failures[0].line, failures[0].column)
    }
  }

  async function entryOptions(info, trace, pointer) {
    const exports = info.manifest.functions.filter(f => !f.name.startsWith('$'))
    const items = exports.map(fn => ({ label: fn.name, description: signature(fn), fn }))
    const tests = info.manifest.tests
    if (trace)
      for (const test of tests)
        items.push({ label: 'Test · ' + clean(test.title), description: 'Line ' + test.line, test })
    let item
    if (pointer?.testId != null) item = items.find(t => t.test?.name === pointer.testId)
    else if (pointer?.entry != null) item = items.find(t => t.fn?.name === pointer.entry)
    else if (items.length === 1) item = items[0]
    else if (items.length)
      item = await editor.window.showQuickPick(items, {
        title: trace ? 'Record an offline trace' : 'Run a public function',
        matchOnDescription: true,
      })
    if (!items.length)
      throw Error(
        trace
          ? 'Declare a public function or a test.'
          : 'Declare a public function with pub fn first.',
      )
    if (!item) return
    if (item.test) {
      if (!item.test.title || tests.filter(t => t.title === item.test.title).length !== 1)
        throw Error('Give the test a unique, nonempty title to trace it.')
      return { test: item.test.title }
    }
    const fn = item.fn
    if (!fn.params.length) return { entry: fn.name, args: [] }
    const input = await editor.window.showInputBox({
      title: signature(fn),
      prompt:
        'Enter decimal numbers or booleans separated by commas or spaces. Leave trailing defaults blank.',
      validateInput: value => {
        try {
          parseArguments(info.manifest, fn.name, argumentsFor(fn, value))
        } catch (error) {
          return clean(error.message)
        }
      },
    })
    if (input === undefined) return
    return { entry: fn.name, args: argumentsFor(fn, input) }
  }

  async function dispatch(action, pointer) {
    if (closed) return
    if (action === 'stop') {
      await worker.cancel()
      return
    }
    if (action === 'forget') {
      forget()
      return
    }
    if (action !== 'navigate' && !trusted()) {
      warn(
        'This command requires a trusted workspace. Syntax, formatting and navigation remain available.',
      )
      return
    }
    if (action === 'unlink') {
      if (!linked) return warn('There is no linked Veyra project.')
      changeProject(undefined)
      tell('Checking each open document separately.')
      return
    }
    if (action === 'openExample') {
      await openExample(pointer)
      return
    }
    const doc = editor.window.activeTextEditor?.document
    const item = current(doc)
    if (!item) {
      warn('Open a Veyra document first.')
      return
    }
    const info = { ...item.info, version: item.version, item }
    const valid = () =>
      !closed &&
      isSource(doc) &&
      doc.version === info.version &&
      cache.get(doc) === item &&
      (action === 'navigate' || trusted())
    if (
      pointer?.version != null &&
      (pointer.version !== doc.version ||
        pointer.uri !== doc.uri.toString() ||
        (pointer.revision != null && pointer.revision !== item.revision))
    ) {
      warn('The document has changed. Choose the command again.')
      return
    }
    if (action === 'navigate') {
      const entries = info.symbols.map(s => ({
        label: clean(s.name),
        description: clean(s.detail),
        at: s.selectionRange.start,
      }))
      if (!entries.length) {
        warn('No local declarations or tests found.')
        return
      }
      const chosen = await editor.window.showQuickPick(entries, {
        title: 'Go to declaration or test',
        matchOnDescription: true,
      })
      if (chosen && valid()) await goTo(doc, chosen.at.line + 1, chosen.at.character + 1)
      return
    }
    if (doc.uri.scheme === originalScheme) {
      warn('Choose the editable proposal to run this command.')
      return
    }
    if (action === 'linkOpen') {
      const selection = await chooseProject(
        editor,
        doc,
        eligible,
        () => valid() && editor.window.activeTextEditor?.document === doc,
      )
      if (!selection) return
      changeProject(selection)
      tell('Linked in order · ' + [...selection.files.keys()].map(clean).join(' → '))
      return
    }
    if (
      item.group &&
      item.group.entry !== doc &&
      ['task', 'preserve', 'review', 'diff'].includes(action)
    ) {
      warn(
        'Choose the main document ' +
          [...item.group.files.keys()].at(-1) +
          ' for the task or review. To change the main document, use Link Open Files.',
      )
      return
    }
    if (action === 'diff') {
      if (!original) {
        warn('Preserve an original first.')
        return
      }
      await editor.commands.executeCommand(
        'vscode.diff',
        original.uri,
        doc.uri,
        'Veyra · preserved and current',
      )
      return
    }
    if (worker.busy || pending) {
      warn('A calculation is active. Cancel it before starting another.')
      return
    }
    if (
      (item.units?.reduce((n, f) => n + f.source.length, 0) ?? doc.getText().length) > sourceLimit
    )
      throw Error('Use a program up to 512,000 UTF-16 code units.')
    if (action === 'preserve') {
      const n = remember(doc, info)
      tell(
        n === null
          ? 'Preserved the source with diagnostics. Review can offer a repair check.'
          : n
            ? 'Preserved the source and ' + n + ' original tests in memory.'
            : 'Preserved the public interface. This document contains no tests.',
      )
      return
    }
    const request = { action, ...input(doc, item) }
    const reference = original
    if (action === 'review') {
      if (!reference) {
        warn('Preserve your original before opening or editing the proposal.')
        return
      }
      if (!unchangedDependencies(reference.dependencies, dependencies(item))) {
        warn(
          'Linked dependencies differ from the preserved project. Restore those files in the original order or preserve a new baseline before reviewing.',
        )
        return
      }
      request.original = reference.source
    } else if (action === 'task') {
      const goal = await editor.window.showInputBox({
        title: 'Copy a task and preserve this source',
        prompt: item.group
          ? 'Copies the task and full unsaved contents of these files locally, then preserves the original. ' +
            item.units.map(f => clean(f.name)).join(' → ')
          : 'Runs local tests, copies the full source and task to your clipboard and replaces the preserved version. Nothing is sent.',
        placeHolder: 'Describe the requested change',
        validateInput: value =>
          !value.trim() || value.length > 4096 ? 'Enter a goal up to 4,096 characters.' : undefined,
      })
      if (goal === undefined) return
      request.goal = goal
    } else if (!info.manifest) {
      const target = item.group?.docs.find(d => cache.get(d)?.info.diagnostics.length) ?? doc
      const first = cache.get(target)?.info.diagnostics[0]
      if (first) await goTo(target, first.range.start.line + 1, first.range.start.character + 1)
      warn('Resolve the compiler diagnostic first.')
      return
    } else if (action === 'tests') {
      if (!info.manifest.tests.length) {
        warn('No tests in this document.')
        return
      }
      if (pointer?.testId != null) {
        if (!info.manifest.tests.some(t => t.name === pointer.testId))
          throw Error('Select a test from this document.')
        request.testId = pointer.testId
      } else if (item.group) request.testIds = info.manifest.tests.map(t => t.name)
    } else {
      const options = await entryOptions(info, action === 'trace', pointer)
      if (!options) return
      Object.assign(request, options)
    }
    if (
      !valid() ||
      editor.window.activeTextEditor?.document !== doc ||
      (action === 'review' && reference !== original)
    )
      return
    const title = {
      run: 'Running Veyra',
      tests: 'Checking Veyra tests',
      review: 'Checking preserved tests',
      trace: 'Recording a Veyra trace',
      task: 'Preparing the local task',
    }[action]
    await editor.window.withProgress(
      {
        location: editor.ProgressLocation.Notification,
        title,
        cancellable: true,
      },
      async (_, token) => {
        if (!valid() || worker.busy || pending) return
        pending = doc
        for (const target of item.group?.docs ?? [doc]) runtime.delete(target.uri)
        if (reference && action === 'review') runtime.delete(reference.uri)
        try {
          const active = () =>
            valid() &&
            !token.isCancellationRequested &&
            (action !== 'review' || reference === original)
          let result = await worker.launch(request, token)
          if (!result || !active()) return
          if (action === 'review' && result.phase === 'original' && !result.ok) {
            const proceed = await editor.window.showWarningMessage(
              'The preserved source does not compile. Check a repair?',
              {
                modal: true,
                detail:
                  clean(result.diagnostic?.message ?? '') +
                  '\n\nThe public interface cannot be compared. Original tests are retained only if their source can be parsed.',
              },
              'Check repair',
            )
            if (!active() || editor.window.activeTextEditor?.document !== doc) return
            if (proceed === 'Check repair') {
              result = await worker.launch({ ...request, repair: true }, token)
              if (!result || !active()) return
            }
          }
          await showResult(doc, info, request, result)
        } finally {
          if (pending === doc) pending = undefined
        }
      },
    )
  }
  for (const [command, action] of Object.entries({
    run: 'run',
    test: 'tests',
    trace: 'trace',
    preserve: 'preserve',
    review: 'review',
    diff: 'diff',
    copyTask: 'task',
    forget: 'forget',
    navigate: 'navigate',
    stop: 'stop',
    openExample: 'openExample',
    linkOpen: 'linkOpen',
    unlink: 'unlink',
  })) {
    keep(
      editor.commands.registerCommand('veyra.' + command, async pointer => {
        try {
          await dispatch(action, pointer)
        } catch (error) {
          if (!closed) void editor.window.showErrorMessage('Veyra · ' + clean(error.message))
        }
      }),
    )
  }
}

export async function deactivate() {
  const stop = running
  running = undefined
  await stop?.()
}
