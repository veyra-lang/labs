#!/usr/bin/env node
// LSP 3.17 over stdio, with full document synchronization and UTF-16 positions.
import { projectInfo } from './language-service.mjs'
import { pathToFileURL } from 'node:url'
// A project lists open document URIs in compilation order. A URI is
// only an opaque key. The server never resolves it through the filesystem.
function projects(groups = []) {
  const links = new Map()
  if (!Array.isArray(groups)) throw TypeError('Expected veyraProjects to be an array of URI lists.')
  for (const list of groups) {
    if (!Array.isArray(list) || list.length < 2)
      throw TypeError('A Veyra project needs at least two document URIs.')
    const project = list.slice()
    for (const uri of project) {
      if (typeof uri !== 'string' || !uri || links.has(uri))
        throw TypeError('Use each URI in only one project and only once.')
      links.set(uri, project)
    }
  }
  return links
}

export function session(send, exit = () => {}) {
  const opened = new Map()
  let closing = false,
    linked = new Map()
  function notify(uri, diagnostics, version) {
    send({
      jsonrpc: '2.0',
      method: 'textDocument/publishDiagnostics',
      params: { uri, version, diagnostics },
    })
  }
  function refresh(uri, seen = new Set()) {
    const group = linked.get(uri) ?? [uri]
    const open = group.filter(name => opened.has(name))
    if (!open.length) return
    const docs = projectInfo(open.map(name => ({ name, source: opened.get(name).text })))
    const missing = group.length - open.length
    for (const name of open) {
      seen.add(name)
      const doc = opened.get(name)
      doc.info = docs.get(name)
      // Until the client opens every member, a missing declaration is
      // inconclusive. Keep navigation between the available documents.
      const diagnostics = missing
        ? [
            {
              range: { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } },
              message:
                'Open the other Veyra project files to check this program. Missing files: ' +
                missing +
                '.',
              severity: 3,
              source: 'veyra',
            },
          ]
        : doc.info.diagnostics
      notify(name, diagnostics, doc.version)
    }
  }
  return ({ method, id, params = {} }) => {
    const source = params.textDocument,
      uri = source?.uri,
      doc = opened.get(uri)?.info
    const respond = result => {
      if (id !== undefined) send({ jsonrpc: '2.0', id, result })
    }
    if (method === 'exit') return exit(closing ? 0 : 1)
    if (closing) return respond(null)
    switch (method) {
      case 'initialize':
        try {
          linked = projects(params.initializationOptions?.veyraProjects)
        } catch (error) {
          return send({ jsonrpc: '2.0', id, error: { code: -32602, message: error.message } })
        }
        return respond({
          capabilities: {
            textDocumentSync: 1,
            positionEncoding: 'utf-16',
            hoverProvider: true,
            definitionProvider: true,
            referencesProvider: true,
            documentSymbolProvider: true,
            documentFormattingProvider: true,
            completionProvider: {},
          },
        })
      case 'workspace/didChangeConfiguration': {
        const lists = params.settings?.veyraProjects
        if (lists === undefined) break
        try {
          linked = projects(lists)
        } catch (error) {
          send({
            jsonrpc: '2.0',
            method: 'window/showMessage',
            params: { type: 2, message: error.message },
          })
          break
        }
        const seen = new Set()
        for (const name of opened.keys()) if (!seen.has(name)) refresh(name, seen)
        break
      }
      case 'shutdown':
        closing = true
        opened.clear()
        linked.clear()
        return respond(null)
      case 'textDocument/didOpen':
      case 'textDocument/didChange': {
        const text = params.contentChanges?.at(-1)?.text ?? source.text
        if (typeof text !== 'string' || typeof uri !== 'string' || !uri) break
        if (method === 'textDocument/didChange' && source.version <= opened.get(uri)?.version) break
        opened.set(uri, { text, version: source.version })
        refresh(uri)
        break
      }
      case 'textDocument/didClose':
        opened.delete(uri)
        notify(uri, [])
        if (linked.has(uri)) refresh(uri)
        break
      case 'textDocument/formatting':
        return respond(doc?.formatting() ?? [])
      case 'textDocument/completion':
        return respond(doc?.complete() ?? [])
      case 'textDocument/documentSymbol':
        return respond(doc?.symbols ?? [])
      case 'textDocument/references':
        return respond(
          doc?.findReferences(params.position, params.context?.includeDeclaration ?? true) ?? [],
        )
      case 'textDocument/definition':
      case 'textDocument/hover': {
        if (method.endsWith('hover')) {
          const value = doc?.hover(params.position)
          return respond(value ? { contents: { kind: 'plaintext', value } } : null)
        }
        const symbol = doc?.lookup(params.position)
        return respond(symbol ? { uri: symbol.uri ?? uri, range: symbol.selectionRange } : null)
      }
      default:
        if (id !== undefined)
          send({ jsonrpc: '2.0', id, error: { code: -32601, message: 'Unsupported method' } })
    }
  }
}

if (
  (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) ||
  process.argv[1]?.endsWith('veyra-lsp')
) {
  const handle = session(
    value => {
      const json = JSON.stringify(value)
      process.stdout.write('Content-Length: ' + Buffer.byteLength(json) + '\r\n\r\n' + json)
    },
    status => process.exit(status),
  )
  let bytes = Buffer.alloc(0)
  process.stdin.on('data', data => {
    bytes = Buffer.concat([bytes, data])
    for (;;) {
      const offset = bytes.indexOf('\r\n\r\n')
      if (offset > 8192 || (offset < 0 && bytes.length > 8192)) process.exit(1)
      if (offset < 0) break
      const length = Number(
        bytes.toString('ascii', 0, offset).match(/^Content-Length:\s*([0-9]+)\s*$/im)?.[1],
      )
      if (!Number.isSafeInteger(length) || length > 4 * 1024 * 1024) process.exit(1)
      const end = offset + 4 + length
      if (bytes.length < end) break
      try {
        handle(JSON.parse(bytes.toString('utf8', offset + 4, end)))
      } catch {
        const error =
          '{"jsonrpc":"2.0","id":null,"error":{"code":-32700,"message":"Invalid message"}}'
        process.stdout.write('Content-Length: ' + Buffer.byteLength(error) + '\r\n\r\n' + error)
      }
      bytes = bytes.subarray(end)
    }
  })
}
