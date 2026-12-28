import { randomBytes } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { mountTrace, traceHTML } from '../src/trace-view.mjs'

// No workspace paths, user text or report JSON are interpolated into this
// script. The extension sends the immutable trace once the page is ready.
function start(viewer) {
  const api = acquireVsCodeApi()
  const host = document.querySelector('article')
  let loaded = false,
    index = -1,
    outdated = false
  const jump = document.createElement('button')
  jump.type = 'button'
  jump.onclick = () => api.postMessage({ kind: 'jump', index })
  window.addEventListener('message', ({ data }) => {
    if (data?.kind === 'changed') {
      outdated = true
      jump.disabled = true
      jump.textContent = 'Source changed'
      return
    }
    if (loaded || data?.kind !== 'recording') return
    loaded = true
    const report = data.report
    viewer(host, report, {
      onSelect(frame) {
        index = report.frames.indexOf(frame)
        jump.disabled = outdated || !frame.where || index < 0
        jump.textContent = outdated
          ? 'Source changed'
          : frame.where
            ? 'Open line ' + frame.where.line
            : 'No source line'
      },
      close: () => api.postMessage({ kind: 'close' }),
    })
    const get = id => host.shadowRoot.getElementById(id)
    get('prev').parentNode.append(jump)
    get('html').hidden = false
    get('json').onclick = () => api.postMessage({ kind: 'save-json' })
    get('html').onclick = () => api.postMessage({ kind: 'save-html' })
  })
  api.postMessage({ kind: 'ready' })
}

export function replayPage(nonce = randomBytes(18).toString('base64')) {
  if (!/^[A-Za-z0-9+/=]+$/.test(nonce)) throw Error('Invalid script nonce')
  const policy =
    "default-src 'none'; script-src 'nonce-" +
    nonce +
    "'; script-src-attr 'none'; style-src 'unsafe-inline'; base-uri 'none'; object-src 'none'; connect-src 'none'; form-action 'none'"
  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta http-equiv="Content-Security-Policy" content="' +
    policy +
    '">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>Veyra trace</title></head><body style="margin:0;padding:0;background:#171b1b"><article></article>' +
    '<script nonce="' +
    nonce +
    '">(' +
    start.toString() +
    ')(' +
    mountTrace.toString() +
    ')</script></body></html>'
  )
}

export function replay(editor, document, version, report, goTo, onClose) {
  const panel = editor.window.createWebviewPanel(
    'veyra.trace',
    'Veyra trace · ' + (report.test ?? report.entry),
    editor.ViewColumn.Beside,
    { enableScripts: true, enableForms: false, enableCommandUris: false, localResourceRoots: [] },
  )
  let closed = false,
    saving = false,
    stale = false
  const valid = () => !stale && !document.isClosed && document.version === version
  function changed() {
    stale = true
    if (!closed) void panel.webview.postMessage({ kind: 'changed' })
  }
  const link = panel.webview.onDidReceiveMessage(async message => {
    if (closed || !message || !editor.workspace.isTrusted) return
    try {
      if (message.kind === 'close') {
        panel.dispose()
        return
      }
      if (message.kind === 'ready') {
        await panel.webview.postMessage({ kind: 'recording', report })
        if (!valid()) changed()
        return
      }
      if (message.kind === 'jump') {
        const i = message.index
        if (!Number.isInteger(i) || i < 0 || i >= report.frames.length) return
        const at = report.frames[i].where
        if (valid() && at) await goTo(document, at.line, at.column, true, at.file)
        else changed()
        return
      }
      if (saving || !['save-json', 'save-html'].includes(message.kind)) return
      saving = true
      try {
        const html = message.kind === 'save-html',
          extension = html ? 'html' : 'json'
        const target = await editor.window.showSaveDialog({
          title: 'Save a local trace including source excerpts and runtime values',
          filters: { [html ? 'Offline replay' : 'Trace data']: [extension] },
          saveLabel: 'Save Veyra trace',
        })
        if (!target || closed || !editor.workspace.isTrusted) return
        if (
          target.scheme !== 'file' ||
          target.authority ||
          !target.fsPath.toLowerCase().endsWith('.' + extension)
        )
          throw Error('Select a new local .' + extension + ' file.')
        const content = html ? await traceHTML(report) : JSON.stringify(report) + '\n'
        if (!closed && editor.workspace.isTrusted)
          await writeFile(target.fsPath, content, { flag: 'wx', mode: 0o600 })
      } finally {
        saving = false
      }
    } catch (error) {
      if (!closed)
        void editor.window.showErrorMessage(
          error.code === 'EEXIST'
            ? 'Choose a new file to avoid replacing an existing one.'
            : 'Could not complete the trace request.',
        )
    }
  })
  panel.onDidDispose(() => {
    closed = true
    link.dispose()
    onClose()
  })
  panel.webview.html = replayPage()
  return {
    document,
    changed,
    dispose: () => {
      if (!closed) panel.dispose()
    },
  }
}
