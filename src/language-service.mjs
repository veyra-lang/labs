// Analyze only supplied document snapshots. Never evaluate code or open a URI.
import { analyze, Diagnostic } from './index.mjs'
import { describe, references as termReferences } from './reference.mjs'
import { sourceScopes } from './scope.mjs'
import { lex, parseTokens } from './parser.mjs'
import { format } from './format.mjs'
import { guide } from './guide.mjs'
import { compilerInstance } from './compiler-instance.mjs'
const keywords =
  'fn pub kernel flow state rng big curve view const list ring text buffer tensor field mask packet world volume net if else unless match true false let var repeat each for in while break continue return guard test assert int real double bool byte void i32 f32 f64 chunk limit linear relu sigmoid struct enum module import mut u32 i64 u64 none expect'.split(
    ' ',
  )
const builtins =
  'sin cos tan tanh asin acos atan atan2 pow exp log log2 log10 sqrt floor ceil trunc round fract mix sat smooth abs min max clamp sqr popcnt clz ctz dot dotI8 count floatBits fromBits writeText textAt byteAt utf8len samples xorshift32 matmul affine softmax normalize cosine attention causal argmax length cross'.split(
    ' ',
  )
const kind = {
  fn: 12,
  list: 18,
  ring: 18,
  text: 15,
  buffer: 18,
  scratch: 18,
  mask: 18,
  field: 23,
  struct: 23,
  enum: 10,
  module: 2,
  tensor: 18,
  packet: 23,
  net: 5,
  big: 13,
  rng: 13,
  curve: 5,
  view: 23,
  world: 5,
  volume: 5,
  state: 13,
  const: 14,
}
const span = (l, c, w = 1) => ({
  start: { line: l, character: c },
  end: { line: l, character: c + w },
})
function symbol(d) {
  const t = d.id,
    line = t.line - 1,
    pos = t.col - 1
  const range = span(line, pos, d.test === undefined ? t.text.length : 4)
  const detail =
    d.kind === 'fn' && d.test === undefined
      ? 'fn ' +
        t.text +
        (d.generic ? '<' + d.generic.parameter.text + ': ' + d.generic.constraint.text + '>' : '') +
        '(' +
        d.params.map(p => p.id.text + ': ' + p.ty + (p.init ? ' = …' : '')).join(', ') +
        ') -> ' +
        d.ty
      : t.file.lines[line].trim().slice(0, 200)
  return {
    name: d.test ?? d.title ?? t.text,
    kind: kind[d.kind] || 13,
    detail,
    range,
    selectionRange: range,
  }
}
export const completions = [
  ...keywords.map(label => ({ label, kind: 14, detail: describe(label).meaning })),
  ...builtins.map(label => ({ label, kind: 3, detail: describe(label).meaning })),
  ...['pi', 'tau'].map(label => ({ label, kind: 21, detail: describe(label).meaning })),
  ...Object.entries(guide().examples).map(([name, insertText]) => ({
    label: 'example ' + name,
    insertText,
    kind: 15,
  })),
]

const sourceLimit = 512000
function problem(e) {
  return {
    range: span((e.line || 1) - 1, (e.column || 1) - 1, e.length || 1),
    message: [e.message, e.hint].filter(Boolean).join(' '),
    code: e.code ?? 'V1001',
    source: 'veyra',
    severity: 1,
  }
}
function tokenIndex(tokens, position) {
  const line = position.line + 1
  const col = position.character + 1
  let lo = 0,
    hi = tokens.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    const t = tokens[mid]
    if (t.line < line || (t.line === line && t.col <= col)) lo = mid + 1
    else hi = mid
  }
  const t = tokens[lo - 1]
  return t && t.line === line && col < t.col + t.text.length ? lo - 1 : -1
}

// A field name, colour or interpolation mode isn't a read of an
// equally named variable in another file.
function memberPositions(defs) {
  const members = new Set()
  for (const d of defs.flatMap(d => (d.kind === 'module' ? [d, ...d.defs] : [d]))) {
    for (const f of d.fields ?? []) members.add(f.id?.pos)
    for (const c of d.cases ?? []) for (const { id } of [c, ...c.fields]) members.add(id.pos)
    for (const color of d.palette ?? []) members.add(color.pos)
    for (const layer of d.layers ?? []) members.add(layer.act.pos)
    if (d.kind === 'view') members.add(d.mode.pos)
    if (d.kind === 'curve') {
      if (d.mode) members.add(d.mode.pos)
      for (const key of d.keys) if (key.easing) members.add(key.easing.pos)
    }
  }
  return members
}
function formatEdit(source, uri) {
  if (source.length > sourceLimit) return []
  let newText
  try {
    newText = format(source, { file: uri })
  } catch {
    return []
  }
  if (newText === source) return []
  const lines = source.split(/\r\n?|\n/)
  return [
    {
      range: {
        start: { line: 0, character: 0 },
        end: { line: lines.length - 1, character: lines.at(-1).length },
      },
      newText,
    },
  ]
}

// Use only the snapshots supplied by the editor. A path can order two
// known documents, but cannot open a file, fetch a URI or join projects.
function projectOrder(units) {
  if (!units.some(u => u.source.includes('import') && u.source.includes('from'))) return units
  const url = (name, base = 'file:///') => {
    try {
      return new URL(name, base).href
    } catch {
      return undefined
    }
  }
  const known = new Map()
  for (const unit of units) {
    const key = url(unit.name)
    if (key) known.set(key, known.has(key) ? null : unit)
  }
  const compiler = compilerInstance()
  const visiting = new Set(),
    visited = new Set(),
    result = []
  function visit(unit) {
    if (visited.has(unit)) return
    visiting.add(unit)
    const parent = url(unit.name)
    for (const { path, offset } of compiler.importPaths(unit.source, unit.name)) {
      const child = parent && known.get(url(path, parent))
      if (!child) continue
      if (visiting.has(child)) {
        const prefix = new TextDecoder().decode(
          new TextEncoder().encode(unit.source).subarray(0, offset),
        )
        const lines = prefix.split(/\r\n?|\n/)
        throw Object.assign(Error('Cyclic source import of ' + path), {
          file: unit.name,
          line: lines.length,
          column: lines.at(-1).length + 1,
          code: 'V8023',
        })
      }
      visit(child)
    }
    visiting.delete(unit)
    visited.add(unit)
    result.push(unit)
  }
  for (const unit of units) visit(unit)
  return result
}

// A module may declare private names which shadow other files. Resolve
// aliases at the import and at subsequent uses to the exported definition.
function moduleBindings(doc, globals) {
  function fill(defs, names) {
    for (const d of defs) {
      if (d.kind !== 'import') continue
      const owner = globals.get(d.id.text)
      if (owner?.kind !== 'module') continue
      doc.importNames.set(d.id.pos, owner)
      for (const entry of d.names) {
        const target = owner.defs.find(member => member.pub && member.id.text === entry.from.text)
        if (!target) continue
        doc.importNames.set(entry.from.pos, target)
        doc.importNames.set(entry.id.pos, target)
        names.set(entry.id.text, target)
      }
    }
  }
  fill(doc.definitions, doc.imports)
  for (const d of doc.definitions) {
    if (d.kind !== 'module') continue
    const names = new Map(
      d.defs.filter(m => m.kind !== 'import' && m.test === undefined).map(m => [m.id.text, m]),
    )
    fill(d.defs, names)
    // Module declarations cannot nest. The next top-level declaration
    // bounds every reference in this block without a second lexing pass.
    const end = doc.definitions[doc.definitions.indexOf(d) + 1]?.t.pos ?? Infinity
    doc.blocks.push({ start: d.id.pos + d.id.text.length, end, names })
  }
}

export function projectInfo(units) {
  if (!Array.isArray(units) || !units.length) throw TypeError('Expected named Veyra documents.')
  let size = 0,
    manifest
  const docs = new Map()
  for (const { name, source } of units) {
    if (typeof name !== 'string' || !name || typeof source !== 'string' || docs.has(name))
      throw TypeError('Give each document a distinct name and its text.')
    size += source.length
    docs.set(name, {
      name,
      source,
      tokens: [],
      definitions: [],
      symbols: [],
      refs: new Map(),
      importNames: new Map(),
      imports: new Map(),
      blocks: [],
      members: new Set(),
      diagnostics: [],
    })
  }
  const globals = new Map(),
    declarations = []
  if (size > sourceLimit) {
    for (const doc of docs.values())
      doc.diagnostics.push(
        problem(Error('Live checks are limited to 512,000 UTF-16 code units per project.')),
      )
  } else {
    // All build diagnostics come from the Veyra module. Navigation uses
    // a best-effort lexical index while the user is still editing a file.
    try {
      manifest = analyze(projectOrder(units), { tests: true, optimize: false }).manifest
    } catch (error) {
      for (const issue of [error, ...(error.related ?? [])]) {
        const doc = docs.get(issue.file) ?? docs.values().next().value
        doc.diagnostics.push(problem(issue))
      }
    }
    for (const doc of docs.values()) {
      try {
        doc.tokens = lex(doc.source, doc.name)
        const defs = parseTokens(doc.tokens)
        doc.definitions = defs
        const flat = defs.flatMap(d => (d.kind === 'module' ? [d, ...d.defs] : [d]))
        doc.symbols = flat.filter(d => d.kind !== 'import').map(symbol)
        doc.members = memberPositions(defs)
        for (const d of defs) {
          declarations.push(d)
          if (
            d.test === undefined &&
            !['view', 'import'].includes(d.kind) &&
            !globals.has(d.id.text)
          )
            globals.set(d.id.text, d)
        }
      } catch (error) {
        if (!(error instanceof Diagnostic)) throw error
      }
    }
    for (const doc of docs.values()) moduleBindings(doc, globals)
    try {
      // Lexical references only point inside their own document. Key by
      // document as well as offset, since offsets repeat across files.
      sourceScopes(declarations, {
        tests: true,
        references: {
          set(pos, decl) {
            docs.get(decl.id.file.name).refs.set(pos, decl)
          },
        },
      })
    } catch (error) {
      if (!(error instanceof Diagnostic)) throw error
    }
  }
  function resolve(doc, i) {
    const token = doc.tokens[i],
      previous = doc.tokens[i - 1]
    if (!token || token.kind !== 'id' || doc.members.has(token.pos) || previous?.text === '.')
      return
    const local = doc.refs.get(token.pos) ?? doc.importNames.get(token.pos)
    if (local) return local
    // A named call argument labels a parameter. Do not confuse it
    // with an unrelated global, even when both use the same word.
    if ((previous?.text === '(' || previous?.text === ',') && doc.tokens[i + 1]?.text === ':')
      return
    const block = doc.blocks.find(scope => scope.start <= token.pos && token.pos < scope.end)
    if (block) return block.names.get(token.text)
    return doc.imports.get(token.text) ?? globals.get(token.text)
  }
  let groups
  function allReferences() {
    const bySymbol = new Map()
    for (const doc of docs.values()) {
      for (const [i, t] of doc.tokens.entries()) {
        const d = resolve(doc, i)
        if (!d) continue
        if (!bySymbol.has(d)) bySymbol.set(d, [])
        bySymbol.get(d).push({
          uri: doc.name,
          range: span(t.line - 1, t.col - 1, t.text.length),
          declaration: d.id.file.name === doc.name && d.id.pos === t.pos,
        })
      }
    }
    return bySymbol
  }
  function service(doc) {
    const { tokens, name, source } = doc
    function declaration(p) {
      const index = tokenIndex(tokens, p)
      return index < 0 ? undefined : resolve(doc, index)
    }
    function lookup(p) {
      return resolvedSymbol(declaration(p))
    }
    function resolvedSymbol(d) {
      if (!d) return
      const found = symbol(d)
      if (doc.refs.has(d.id.pos) && d.id.file.name === name)
        found.detail =
          (d.kind === 'scratch' ? 'local buffer' : d.kind) +
          ' ' +
          d.id.text +
          (d.ty ? ': ' + d.ty : '')
      return { ...found, uri: d.id.file.name }
    }
    let descriptions
    function hover(position) {
      const index = tokenIndex(tokens, position)
      if (index < 0) return
      const definition = resolvedSymbol(resolve(doc, index))
      if (definition) return definition.detail
      const token = tokens[index]
      if (!token) return
      descriptions ??= termReferences(source, {
        globals,
        locals: doc.refs,
        tokens,
        definitions: doc.definitions,
      })
      const ref = descriptions.get(token.pos)
      const help = ref && describe(ref.key)
      if (help)
        return [ref.context, help.meaning, help.lowering, help.example].filter(Boolean).join('\n\n')
    }
    return {
      symbols: doc.symbols,
      diagnostics: doc.diagnostics,
      manifest,
      lookup,
      hover,
      formatting: () => formatEdit(source, name),
      findReferences(p, includeDeclaration = true) {
        const target = declaration(p)
        if (!target) return []
        groups ??= allReferences()
        return (groups.get(target) ?? [])
          .filter(v => includeDeclaration || !v.declaration)
          .map(({ uri, range }) => ({ uri, range }))
      },
      complete() {
        const available = Array.from(globals.values(), d => symbol(d))
        for (const [name, target] of doc.imports) available.push({ ...symbol(target), name })
        return [
          ...available.map(s => ({ label: s.name, detail: s.detail, kind: s.kind === 12 ? 3 : 6 })),
          ...completions,
        ]
      },
    }
  }
  return new Map(Array.from(docs, ([name, doc]) => [name, service(doc)]))
}
export function documentInfo(source, uri = 'source.vey') {
  return projectInfo([{ name: uri, source }]).get(uri)
}
