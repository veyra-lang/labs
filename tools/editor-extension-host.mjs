// A minimal VS Code API adapter for loading the actual VSIX outside the UI.
// Every document, control and clipboard value belongs to this test process.
import { join } from 'node:path'
import assert from 'node:assert/strict'

class EventEmitter {
  listeners = new Set()
  event = fn => {
    this.listeners.add(fn)
    return { dispose: () => this.listeners.delete(fn) }
  }
  fire = value => Promise.all([...this.listeners].map(fn => fn(value)))
  dispose() {
    this.listeners.clear()
  }
}
class Position {
  constructor(line, character) {
    Object.assign(this, { line, character })
  }
}
class Range {
  constructor(a, b, c, d) {
    this.start = typeof a === 'number' ? new Position(a, b) : a
    this.end = typeof a === 'number' ? new Position(c, d) : b
  }
}
class Uri {
  constructor(value) {
    this.value = value
    this.scheme = value.split(':')[0]
    this.fsPath = value.slice(this.scheme.length + 1)
  }
  toString() {
    return this.value
  }
  static parse(value) {
    return new Uri(value)
  }
  static file(path) {
    return new Uri('file:' + path)
  }
}
class Document {
  constructor(text, uri) {
    this.text = text
    this.uri = uri
  }
  languageId = 'veyra'
  version = 1
  isClosed = false
  getText() {
    return this.text
  }
  validatePosition(p) {
    const lines = this.text.split(/\r?\n/)
    const line = Math.min(lines.length - 1, Math.max(0, p.line))
    return new Position(line, Math.max(0, Math.min(lines[line].length, p.character)))
  }
}
class Channel {
  lines = []
  clear() {
    this.lines.length = 0
  }
  appendLine(text) {
    this.lines.push(text)
  }
  show() {
    this.shown = true
  }
  dispose() {
    this.clear()
  }
}
class Level extends Map {
  set(uri, values) {
    return super.set(uri.toString(), values)
  }
  get(uri) {
    return super.get(uri.toString()) ?? []
  }
  delete(uri) {
    return super.delete(uri.toString())
  }
  dispose() {
    this.clear()
  }
}
export function host(directory) {
  const events = {
    open: new EventEmitter(),
    change: new EventEmitter(),
    close: new EventEmitter(),
    grant: new EventEmitter(),
  }
  const controls = {},
    providers = {},
    diagnostics = {},
    commands = new Map(),
    builtin = []
  const panels = [],
    output = new Channel(),
    notes = [],
    errors = [],
    copied = []
  const textDocuments = [],
    visibleTextEditors = []
  const register = (storage, key, value) => {
    storage[key] = value
    return {
      dispose() {
        delete storage[key]
      },
    }
  }
  class Items extends Map {
    add(item) {
      this.set(item.id, item)
    }
    replace(items) {
      this.clear()
      items.forEach(item => this.add(item))
    }
  }
  const api = {
    TestRunProfileKind: { Run: 1 },
    TestMessage: class {
      constructor(message) {
        this.message = message
      }
    },
    tests: {
      createTestController() {
        const items = new Items()
        const controller = {
          items,
          runs: [],
          createTestItem(id, label, uri) {
            return { id, label, uri, children: new Items() }
          },
          createRunProfile(label, kind, fn, selected, tag, continuous) {
            assert.equal(continuous, false)
            controller.run = fn
            return {
              dispose: () => {
                controller.run = undefined
              },
            }
          },
          createTestRun(request, title, persist) {
            assert.equal(persist, false)
            const log = []
            controller.runs.push(log)
            const result = { end: () => log.push({ type: 'end' }) }
            for (const type of ['enqueued', 'started', 'skipped', 'passed', 'failed', 'errored']) {
              result[type] = (item, message) => log.push({ type, item, message })
            }
            return result
          },
          dispose() {
            items.clear()
          },
        }
        controls.tests = controller
        return controller
      },
    },
    EventEmitter,
    Position,
    Range,
    Uri,
    Selection: Range,
    Diagnostic: class {
      constructor(range, message, severity) {
        Object.assign(this, { range, message, severity })
      }
    },
    DiagnosticSeverity: { Error: 0 },
    Location: class {
      constructor(uri, range) {
        Object.assign(this, { uri, range })
      }
    },
    CodeLens: class {
      constructor(range, command) {
        Object.assign(this, { range, command })
      }
    },
    Hover: class {
      constructor(text) {
        this.value = text.value
      }
    },
    MarkdownString: class {
      appendText(text) {
        this.value = text
        return this
      }
    },
    DocumentSymbol: class {
      constructor(name, detail, kind, range, selectionRange) {
        Object.assign(this, { name, detail, kind, range, selectionRange })
      }
    },
    TextEdit: { replace: (range, newText) => ({ range, newText }) },
    CompletionItem: class {
      constructor(label) {
        this.label = label
      }
    },
    ProgressLocation: { Notification: 15 },
    ViewColumn: { One: 1, Beside: -2 },
    TextEditorRevealType: { InCenterIfOutsideViewport: 2 },
    env: {
      clipboard: {
        writeText: async text => {
          copied.push(text)
        },
      },
    },
    commands: {
      registerCommand(name, fn) {
        commands.set(name, fn)
        return { dispose: () => commands.delete(name) }
      },
      async executeCommand(name, ...args) {
        if (name === 'vscode.diff') {
          builtin.push({ name, args })
          return
        }
        assert.ok(commands.has(name), name)
        return commands.get(name)(...args)
      },
    },
    languages: {
      createDiagnosticCollection(name) {
        return (diagnostics[name] = new Level())
      },
      ...Object.fromEntries(
        [
          'Hover',
          'Definition',
          'Reference',
          'DocumentSymbol',
          'DocumentFormattingEdit',
          'CompletionItem',
          'CodeLens',
        ].map(name => [
          'register' + name + 'Provider',
          (language, provider) => {
            assert.equal(language, 'veyra')
            return register(providers, name, provider)
          },
        ]),
      ),
    },
    workspace: {
      isTrusted: false,
      textDocuments,
      onDidOpenTextDocument: events.open.event,
      onDidChangeTextDocument: events.change.event,
      onDidCloseTextDocument: events.close.event,
      onDidGrantWorkspaceTrust: events.grant.event,
      registerTextDocumentContentProvider: (scheme, provider) =>
        register(providers, scheme, provider),
      async openTextDocument(uri) {
        if (uri.language === 'veyra' && typeof uri.content === 'string') {
          const copy = new Document(
            uri.content,
            Uri.parse('untitled:/replay-' + textDocuments.length + '.vey'),
          )
          textDocuments.push(copy)
          await events.open.fire(copy)
          return copy
        }
        const provider = providers[uri.scheme]
        assert.ok(provider, 'Unexpected file access')
        const doc = new Document(provider.provideTextDocumentContent(uri), uri)
        textDocuments.push(doc)
        await events.open.fire(doc)
        return doc
      },
    },
    window: {
      visibleTextEditors,
      activeTextEditor: null,
      showInformationMessage: text => notes.push(text),
      showWarningMessage(text, options, choice) {
        notes.push(text)
        if (choice === 'Check repair' && controls.repair) return choice
      },
      showErrorMessage: text => errors.push(text),
      createOutputChannel: name => {
        assert.equal(name, 'Veyra')
        return output
      },
      async showQuickPick(options) {
        return options[controls.choice ?? 0]
      },
      async showInputBox(options) {
        const answer = controls.answer
        if (controls.beforeAnswer) controls.beforeAnswer()
        if (answer !== undefined) assert.equal(options.validateInput(answer), undefined)
        return answer
      },
      async withProgress(options, run) {
        assert.ok(options.cancellable)
        controls.jobs = (controls.jobs ?? 0) + 1
        const cancel = new EventEmitter()
        controls.cancel = cancel.fire
        return run({}, { isCancellationRequested: false, onCancellationRequested: cancel.event })
      },
      async showSaveDialog() {
        return controls.save
      },
      async showTextDocument(doc, options) {
        let page = visibleTextEditors.find(entry => entry.document === doc)
        if (!page) {
          page = {
            document: doc,
            viewColumn: options?.viewColumn ?? 1,
            revealRange(range) {
              this.revealed = range
            },
          }
          visibleTextEditors.push(page)
        }
        if (!options?.preserveFocus) this.activeTextEditor = page
        return page
      },
      createWebviewPanel(type, title, column, options) {
        const dispose = new EventEmitter(),
          messages = new EventEmitter()
        const log = []
        const page = {
          type,
          title,
          column,
          options,
          log,
          webview: {
            onDidReceiveMessage: messages.event,
            postMessage: async msg => {
              log.push(structuredClone(msg))
              return true
            },
          },
          send: messages.fire,
          onDidDispose: dispose.event,
          dispose() {
            this.closed = true
            dispose.fire()
          },
        }
        panels.push(page)
        return page
      },
    },
  }
  const context = { subscriptions: [], asAbsolutePath: file => join(directory, file) }
  async function open(text) {
    const doc = new Document(text, Uri.parse('untitled:/session-' + textDocuments.length + '.vey'))
    textDocuments.push(doc)
    await events.open.fire(doc)
    await api.window.showTextDocument(doc)
    return doc
  }
  async function edit(doc, text) {
    doc.version++
    doc.text = text
    await events.change.fire({ document: doc })
  }
  async function close(doc) {
    doc.isClosed = true
    textDocuments.splice(textDocuments.indexOf(doc), 1)
    await events.close.fire(doc)
  }
  async function trust() {
    api.workspace.isTrusted = true
    await events.grant.fire()
  }
  const run = (key, ...args) => api.commands.executeCommand('veyra.' + key, ...args)
  return {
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
  }
}
