// Syntax for editing and formatting. The production compiler parses in Veyra.
// Locations are one-based. Positions refer to line-normalized input.
export class Diagnostic extends SyntaxError {
  constructor(token, reason, code = 'V1001', hint) {
    super(reason)
    this.name = 'VeyraError'
    this.code = code
    this.hint = hint
    const { file, line, col, text = '' } = token
    this.file = file.name
    this.line = line
    this.column = col
    this.length = Math.max(1, text.length)
    this.excerpt = file.lines[line - 1] ?? ''
  }
  toString() {
    const prefix = this.excerpt.slice(0, this.column - 1).replace(/[^\t]/g, ' ')
    return `${this.file}:${this.line}:${this.column}  ${this.code}  ${this.message}${this.hint ? ' ' + this.hint : ''}\n${this.excerpt}\n${prefix}${'^'.repeat(Math.min(50, this.length))}`
  }
}
export function fail(t, reason, code, hint) {
  throw new Diagnostic(t, reason, code, hint)
}

const patterns = [
  ['space', /\s+|(?:\/\/|#)[^\n]*/uy],
  [
    'num',
    /(?:0[xX][0-9a-fA-F](?:_?[0-9a-fA-F])*|0[bB][01](?:_?[01])*|(?:\d(?:_?\d)*)?(?:\.\d(?:_?\d)*)|\d(?:_?\d)*)(?:[eE][+-]?\d(?:_?\d)*)?(?:ms|deg|f64|f32|s|n)?/uy,
  ],
  ['text', /"(?:\\[^\n]|[^"\\\n])*"/uy],
  ['id', /[\p{L}_][\p{L}\p{N}\p{M}_]*/uy],
  [
    'op',
    /[+\-*]%=|[+\-*]%|>>>=|>>>|<<=|>>=|\.\.=|=>|->|\.\.|\|>|\|\||&&|==|!=|>=|<=|<<|>>|\+=|-=|\*=|\/=|%=|\^=|&=|\|=|[.,:;=+\-*/%^~!<>&|{}()[\]?]/uy,
  ],
]
export function lex(source, name = '<source>', comments = false) {
  source = source.replace(/\r\n?/g, '\n')
  const file = { name, lines: source.split('\n') }
  let pos = 0,
    line = 1,
    col = 1
  const tokens = []
  function skip(s) {
    pos += s.length
    const n = s.match(/\n/g)?.length || 0
    line += n
    col = n ? s.length - s.lastIndexOf('\n') : col + s.length
  }
  outer: while (pos < source.length) {
    const t = { file, line, col, pos }
    if (source.startsWith('/*', pos)) {
      let depth = 1,
        end = pos + 2
      while (depth && end < source.length) {
        if (source.startsWith('/*', end)) {
          depth++
          end += 2
        } else if (source.startsWith('*/', end)) {
          depth--
          end += 2
        } else end++
      }
      if (depth) fail(t, 'Unclosed comment. Add */.')
      if (comments) tokens.push({ ...t, kind: 'comment', text: source.slice(pos, end) })
      skip(source.slice(pos, end))
      continue
    }
    for (const [kind, re] of patterns) {
      re.lastIndex = pos
      const match = re.exec(source)
      if (!match) continue
      const text = match[0]
      if (kind === 'num' && /[_\p{L}\d]/u.test(source[pos + text.length] || ''))
        fail({ ...t, text }, 'Invalid number or unit suffix.')
      if (kind !== 'space') tokens.push({ ...t, kind, text })
      else if (comments && (text.startsWith('//') || text.startsWith('#')))
        tokens.push({ ...t, kind: 'comment', text })
      skip(text)
      continue outer
    }
    fail(t, `Unexpected character ${source[pos]}.`)
  }
  tokens.push({ kind: 'end', text: '<end>', file, line, col, pos })
  return tokens
}

const rank = new Map([
  ['|>', 1],
  ['||', 2],
  ['&&', 3],
  ['|', 4],
  ['^', 5],
  ['&', 6],
  ['==', 7],
  ['!=', 7],
  ['<', 8],
  ['<=', 8],
  ['>', 8],
  ['>=', 8],
  ['<<', 9],
  ['>>', 9],
  ['>>>', 9],
  ['+', 10],
  ['-', 10],
  ['+%', 10],
  ['-%', 10],
  ['*', 11],
  ['*%', 11],
  ['/', 11],
  ['%', 11],
])
const assigns = new Set('= += -= *= /= %= |= &= ^= <<= >>= >>>= +%= -%= *%='.split(' '))
const reserved = new Set(
  'if else unless match true false fn pub const state rng big buffer mask field let var repeat each for in while break continue return guard net tensor kernel world volume test assert packet'.split(
    ' ',
  ),
)
const aliases = new Map([
  ['i32', 'int'],
  ['f32', 'real'],
  ['f64', 'double'],
  ['int', 'int'],
  ['u32', 'u32'],
  ['i64', 'i64'],
  ['u64', 'u64'],
  ['real', 'real'],
  ['double', 'double'],
  ['bool', 'bool'],
  ['void', 'void'],
])
const node = (kind, t, fields = {}) => ({ kind, t, ...fields })
const idNode = t => node('id', t, { name: t.text })
function number(t) {
  const raw = t.text.replaceAll('_', '')
  if (raw.endsWith('n')) {
    if (!/^\d+n$/.test(raw)) fail(t, 'Use the n suffix on a decimal integer.')
    return node('decimalInteger', t, { value: raw.slice(0, -1) })
  }
  const based = /^0[xXbB]/.test(raw)
  const unit = !based && raw.match(/(ms|deg|f32|f64|s)$/)?.[0]
  const n = Number(unit ? raw.slice(0, -unit.length) : raw)
  if (!Number.isFinite(n)) fail(t, 'Number out of range.')
  const value = unit === 'deg' ? (n * Math.PI) / 180 : unit === 'ms' ? n / 1000 : n
  return node('num', t, {
    value,
    type:
      unit === 'f64'
        ? 'double'
        : unit === 'f32'
          ? 'real'
          : !based && (unit || /[eE.]/.test(raw))
            ? 'decimal'
            : 'integer',
  })
}

export function parse(source, file, layout) {
  return parseTokens(lex(source, file), layout)
}

// Editor tokens are immutable. Reuse them while the document is unchanged.
// Consumers with comment tokens keep them for display, outside the syntax tree.
export function syntaxTokens(tokens) {
  return tokens.some(t => t.kind === 'comment') ? tokens.filter(t => t.kind !== 'comment') : tokens
}

export function parseTokens(input, layout) {
  let i = 0
  const peek = (n = 0) => input[i + n] || input.at(-1)
  const at = text => peek().text === text
  function take(text) {
    const t = peek()
    if (text && !at(text)) fail(t, `Expected ${text}, found ${t.text}.`)
    i++
    return t
  }
  const eat = text => at(text) && take()
  function name() {
    const t = peek()
    if (t.kind !== 'id' || reserved.has(t.text))
      fail(t, 'Expected a name. Keywords cannot be used as identifiers.')
    return take()
  }
  // A struct or enum name is a type too. The compiler checks that it exists.
  function type(voidOK = false) {
    const t = take(),
      ty = aliases.get(t.text)
    if (t.text === 'int' && at('?')) {
      const suffix = take()
      layout?.tight?.add(suffix.pos)
      return 'int?'
    }
    if (!ty && t.kind === 'id' && !reserved.has(t.text) && t.text !== 'byte') return t.text
    if (!ty || (ty === 'void' && !voidOK)) fail(t, 'Expected int, real, double or bool.')
    return ty
  }
  // A buffer parameter reads as int[] or mut int[].
  function parameterType() {
    const writable = at('mut') && peek(1).kind === 'id' && !!take()
    const element = eat('byte') ? 'byte' : type()
    if (writable || element === 'byte' || at('[')) {
      take('[')
      take(']')
      return (writable ? 'mut ' : '') + element + '[]'
    }
    return element
  }
  function list(end, read) {
    const items = []
    while (!at(end)) {
      items.push(read())
      if (!eat(',')) break
    }
    take(end)
    return items
  }
  function atom() {
    const t = peek()
    if (eat('(')) {
      const a = expr()
      take(')')
      return a
    }
    if (t.kind === 'num') return number(take())
    if (t.kind === 'text') {
      take()
      try {
        return node('text', t, { value: JSON.parse(t.text) })
      } catch {
        fail(t, 'Invalid string escape.')
      }
    }
    if (eat('true') || eat('false'))
      return node('num', t, { type: 'bool', value: +(t.text === 'true') })
    if (eat('-') || eat('!') || eat('~') || eat('+')) {
      layout?.prefix.add(t.pos)
      return node('unary', t, { op: t.text, x: expr(12) })
    }
    if (eat('if')) {
      const test = expr()
      take('{')
      const yes = expr()
      take('}')
      take('else')
      take('{')
      const no = expr()
      take('}')
      return node('choose', t, { test, yes, no })
    }
    if (eat('match')) return choice(t)
    if (eat('.')) {
      layout?.loose?.add(t.pos)
      const prop = name()
      return idNode({ ...prop, text: '.' + prop.text })
    }
    if (t.kind === 'id') return idNode(name())
    fail(t, `Expected an expression, found ${t.text}.`)
  }
  // Enum cases name their payloads. The compiler checks that all cases are there.
  function choice(t, asStatement = false) {
    const key = expr()
    if (asStatement) layout?.blocks.add(peek().pos)
    take('{')
    const arms = []
    while (!at('}')) {
      if (asStatement) layout?.statements.add(peek().pos)
      let pat = eat('_') || eat('else') ? null : expr()
      if (pat && (at('..') || at('..='))) {
        const op = take()
        pat = node('interval', op, { a: pat, b: expr(), closed: op.text === '..=' })
      }
      const condition = eat('if') ? expr() : null
      take('=>')
      if (asStatement) {
        arms.push({ pat, ...(condition && { condition }), body: block(false, true) })
        eat(',')
      } else {
        arms.push({ pat, ...(condition && { condition }), value: expr() })
        if (!eat(',')) break
      }
    }
    take('}')
    // Coverage depends on enum layouts and typed integer bounds.
    if (!arms.length || arms.slice(0, -1).some(a => !a.pat))
      fail(t, 'End the match with a default arm like _ => 0.')
    return node('match', t, { key, arms })
  }
  function expr(min = 0) {
    let a = atom()
    while (true) {
      const t = peek()
      if (eat('[')) {
        const index = expr()
        if (eat('..')) {
          // samples[4..8] passes part of a buffer to a function.
          const end = expr()
          take(']')
          a = node('slice', t, { a, start: index, end })
          continue
        }
        const second = eat(',') ? expr() : null,
          third = second && eat(',') ? expr() : null
        take(']')
        a = node('index', t, { a, index, second, third })
      } else if (eat('.')) {
        const prop = at('state') ? take('state') : name()
        a = node('member', prop, { a, prop: prop.text })
      } else if (eat('(')) {
        const receiver = a.kind === 'member' && a.a.kind === 'id' ? a.a.t : null
        if (a.kind === 'member' && a.a.kind === 'id') {
          const key = a.a.name + '.' + a.prop
          a = idNode({ ...a.t, text: key })
        }
        if (a.kind !== 'id') fail(t, 'Only named functions can be called.')
        const args = list(')', () => {
          if (eat('..')) return { spread: true, x: expr() }
          let label = null
          if (peek().kind === 'id' && peek(1).text === ':') {
            label = name()
            take(':')
          }
          return { label, x: expr() }
        })
        a = node('call', a.t, { name: a.name, args, ...(receiver ? { receiver } : {}) })
      } else if (rank.has(t.text) && rank.get(t.text) >= min) {
        take()
        const b = expr(rank.get(t.text) + 1)
        if (t.text === '|>') {
          if (b.kind === 'id') a = node('call', b.t, { name: b.name, args: [{ x: a }] })
          else if (b.kind === 'call') {
            b.args.unshift({ x: a })
            a = b
          } else fail(t, 'Use a function after |> as in x |> clamp(0, 1).')
        } else a = node('binary', t, { op: t.text, a, b })
      } else break
    }
    if (!min && eat('?')) {
      const split = peek(-1).line < peek().line
      const yes = expr()
      if (split) layout?.splitChoice?.add(peek().pos)
      layout?.ternary.add(peek().pos)
      take(':')
      a = node('choose', a.t, { test: a, yes, no: expr() })
    }
    return a
  }
  function binding(t) {
    const id = name(),
      ty = eat(':') ? type() : null
    take('=')
    let x = expr()
    if ((t.text === 'let' || t.text === 'var') && eat('else'))
      x = node('fallback', t, { a: x, b: expr() })
    return node(t.text, t, { id, ty, x })
  }
  function readBuffer(t, id, local) {
    let byte = false,
      ty = null
    let size, initial, copies
    if (eat(':')) {
      byte = !!eat('byte')
      ty = byte ? 'int' : type()
      if (eat('[')) {
        if (!at(']')) size = expr()
        take(']')
      }
    }
    if (eat('=')) {
      take('[')
      if (at(']')) fail(peek(), 'Provide at least one initial value.', 'V2603')
      initial = [expr()]
      if (eat(';')) copies = expr()
      else while (eat(',') && !at(']')) initial.push(expr())
      take(']')
      size ??= copies ?? node('num', t, { type: 'integer', value: initial.length })
    }
    if (!size) fail(id, 'A buffer needs a fixed length or initial values.', 'V2603')
    return node(local ? 'scratch' : 'buffer', t, {
      id,
      ty,
      size,
      fields: [],
      byte,
      initial,
      copies,
    })
  }
  // A short arm such as Cell.Free => { hits += 1 } may stay on its line.
  function short() {
    const { line } = peek()
    if (peek(1).text === '}') return false
    for (let n = 1, depth = 1; ; n++) {
      const t = peek(n)
      if (t.kind === 'end' || t.line !== line || t.text === ';') return false
      if (t.text === '{') depth++
      if (t.text === '}' && !--depth) return true
    }
  }
  function block(allowScratch = false, arm = false) {
    const inline = arm && short()
    if (!inline) layout?.blocks.add(peek().pos)
    take('{')
    const body = []
    while (!eat('}')) {
      if (peek().kind === 'end') fail(peek(), 'Unclosed block. Add }.')
      if (eat(';')) continue
      if (!inline || body.length) layout?.statements.add(peek().pos)
      if (at('buffer')) {
        const t = take(),
          id = name()
        if (!allowScratch)
          fail(
            id,
            'Declare the local buffer before the first statement of a function or test.',
            'V2610',
          )
        body.push(readBuffer(t, id, true))
      } else if (at('scratch') && peek(1).kind === 'id') {
        const t = take()
        const id = name()
        if (!allowScratch)
          fail(id, 'Declare scratch buffers at the start of a function or test body.', 'V2610')
        take(':')
        const byte = !!eat('byte')
        const ty = byte ? 'int' : type()
        take('[')
        if (at(']')) fail(id, 'Give this scratch buffer a fixed length.', 'V2613')
        const size = expr()
        take(']')
        if (at('=')) fail(id, 'Scratch buffers start with zeroes.', 'V2616')
        body.push(node('scratch', t, { id, byte, ty, size }))
      } else {
        allowScratch = false
        body.push(statement())
      }
      eat(';')
    }
    return body
  }
  function statement() {
    const t = peek()
    if (eat('let') || eat('var')) return binding(t)
    if (at('expect') && peek(1).text !== '(') {
      take()
      return node('expect', t, { test: expr() })
    }
    if (eat('assert')) return node('assert', t, { test: expr() })
    if (eat('return')) {
      const empty = peek().line !== t.line || at('}') || at(';')
      return node('return', t, { x: empty ? null : expr() })
    }
    if (eat('break') || eat('continue')) return node(t.text, t)
    if (eat('match')) return choice(t, true)
    if (eat('if') || eat('unless') || eat('guard')) {
      if (t.text === 'guard' && eat('let')) {
        const id = name()
        take('=')
        const x = expr()
        take('else')
        return node('guardLet', t, { id, x, yes: block() })
      }
      const test = expr()
      if (t.text === 'guard') take('else')
      const yes = block(),
        no = t.text !== 'guard' && eat('else') ? (at('if') ? [statement()] : block()) : []
      return node('branch', t, {
        test,
        yes,
        no,
        negate: t.text !== 'if',
        guard: t.text === 'guard',
      })
    }
    if (eat('while')) return node('while', t, { test: expr(), body: block() })
    if (eat('repeat'))
      return node('range', t, {
        id: null,
        start: node('num', t, { value: 0, type: 'int' }),
        end: expr(),
        body: block(),
      })
    if (eat('each')) {
      const id = name()
      take('in')
      const field = name()
      return node('each', t, { id, field, body: block() })
    }
    if (eat('for')) {
      const id = name()
      if (eat(',')) {
        const ids = [id, name()]
        if (eat(',')) ids.push(name())
        take('in')
        return node('volumeLoop', t, { ids, world: name(), body: block() })
      }
      take('in')
      const start = expr()
      if (at('{') && start.kind === 'member' && start.a.kind === 'id' && start.prop === 'dirty')
        return node('bits', t, {
          id,
          mask: { ...start.t, text: start.a.name + '_dirty' },
          body: block(),
        })
      if (at('{') && start.kind === 'id')
        return node('bits', t, { id, mask: start.t, body: block() })
      const inclusive = !!eat('..=')
      if (!inclusive) take('..')
      return node('range', t, { id, start, end: expr(), inclusive, body: block() })
    }
    const a = expr()
    if (assigns.has(peek().text)) return node('set', t, { a, op: take().text, x: expr() })
    if (eat(',')) {
      const b = expr()
      take('=')
      const x = expr()
      take(',')
      return node('pair', t, { a, b, x, y: expr() })
    }
    if (a.kind !== 'call') fail(t, 'Expected an assignment or a function call.')
    return node('discard', t, { x: a })
  }
  function top(inModule = false) {
    const exported = !!eat('pub'),
      kernel = !!eat('kernel'),
      t = take(),
      flow = !kernel && t.text === 'flow',
      pub = exported || kernel || flow
    const shared = inModule && ['struct', 'enum', 'const'].includes(t.text)
    if (pub && t.text !== 'fn' && !flow && !shared)
      fail(t, 'Expected fn or kernel fn after pub. State is exported automatically.')
    if (t.text === 'module' && !inModule) {
      const id = name()
      layout?.blocks.add(peek().pos)
      take('{')
      const defs = []
      while (!eat('}')) {
        if (peek().kind === 'end') fail(peek(), 'Unclosed module. Add }.')
        if (eat(';')) continue
        layout?.top.add(peek().pos)
        defs.push(top(true))
      }
      return node('module', t, { id, defs })
    }
    if (t.text === 'import') {
      const id = name()
      const path = eat('from') ? atom() : undefined
      if (path && path.kind !== 'text') fail(path.t, 'Expected a quoted source path.')
      take('{')
      const names = list('}', () => {
        const from = name()
        return { from, id: eat('as') ? name() : from }
      })
      return node('import', t, { id, names, ...(path && { path }) })
    }
    if (t.text === 'struct') {
      const id = name()
      take('{')
      const fields = list('}', () => {
        const id = name()
        take(':')
        return { id, ty: type() }
      })
      return node('struct', t, { id, pub, fields })
    }
    if (t.text === 'enum') {
      const id = name()
      take('{')
      const cases = list('}', () => {
        const id = name()
        const fields = eat('(')
          ? list(')', () => {
              const id = name()
              take(':')
              return { id, ty: type() }
            })
          : []
        return { id, fields }
      })
      return node('enum', t, { id, pub, cases })
    }
    if (t.text === 'view') {
      if (peek().kind !== 'text')
        fail(peek(), 'Give the view a title, as in view "Height" = plot(samples).', 'V2401')
      const id = peek(),
        title = atom().value
      take('=')
      const mode = name()
      if (!['plot', 'bars', 'scatter', 'path', 'heatmap'].includes(mode.text))
        fail(mode, 'Choose plot, bars, scatter, path or heatmap.', 'V2402')
      take('(')
      function column() {
        const base = name()
        const member = eat('.') ? name() : null
        return { base, member }
      }
      const columns = [column()]
      const dims = []
      if (mode.text === 'scatter' || mode.text === 'path') {
        take(',')
        columns.push(column())
      } else if (mode.text === 'heatmap') {
        take(',')
        dims.push(expr())
        take(',')
        dims.push(expr())
      }
      take(')')
      return node('view', t, { id, title, mode, columns, dims })
    }
    if (t.text === 'test') {
      if (peek().kind !== 'text') fail(peek(), 'Expected a test name in double quotes.')
      const title = atom().value
      let samples
      if (eat('for')) {
        const inputs = [name()]
        while (eat(',')) inputs.push(name())
        if (inputs.length > 16) fail(inputs.at(-1), 'Use up to 16 sample variables.')
        take('in')
        take('samples')
        take('(')
        function integer(min, max, kind) {
          const t = peek()
          if (t.kind !== 'num')
            fail(t, 'Use a positive integer literal for the sample ' + kind + '.')
          const n = number(take())
          if (n.type !== 'integer' || !Number.isInteger(n.value) || n.value < min || n.value > max)
            fail(t, 'The sample ' + kind + ' must be an integer in ' + min + '..' + max + '.')
          return n.value
        }
        const count = integer(1, 65536, 'count')
        let seed = 1
        if (eat(',')) {
          take('seed')
          take(':')
          seed = integer(0, 2147483647, 'seed')
        }
        take(')')
        samples = { inputs, count, seed }
      }
      return node('fn', t, {
        id: { ...t, text: '$test' + t.pos },
        pub: true,
        params: [],
        ty: 'void',
        body: block(true),
        test: title,
        samples,
      })
    }
    if (t.text === 'const' || t.text === 'state' || t.text === 'rng') return binding(t)
    if (t.text === 'big') {
      const id = name()
      take('[')
      const size = expr()
      take(']')
      const x = eat('=') ? expr() : null
      return node('big', t, { id, size, x })
    }
    if (t.text === 'curve') {
      const id = name()
      const mode = at('{') ? null : name()
      const open = take('{')
      layout?.blocks.add(open.pos)
      const keys = list('}', () => {
        layout?.statements.add(peek().pos)
        const time = expr()
        take(':')
        const value = expr()
        const easing = peek().kind === 'id' ? name() : null
        return { time, value, easing }
      })
      return node('curve', t, { id, mode, keys })
    }
    if (t.text === 'packet') {
      const id = name()
      take('[')
      const wire = expr()
      take(']')
      take('{')
      const fields = list('}', () => {
        const id = name()
        take(':')
        return { id, ty: eat('byte') ? 'byte' : type() }
      })
      return node('packet', t, { id, wire, fields })
    }
    if (t.text === 'world' || t.text === 'volume') {
      const id = name()
      take('[')
      const dims = list(']', () => expr())
      const chunk = eat('chunk') ? expr() : node('num', t, { value: 16, type: 'integer' })
      take('{')
      const palette = list('}', name)
      return node(t.text, t, { id, dims, chunk, palette })
    }
    if (t.text === 'tensor' || t.text === 'net') {
      const id = name()
      take('[')
      const dims = list(']', () => expr())
      if (t.text === 'tensor') return node('tensor', t, { id, dims })
      take('{')
      const layers = []
      while (!eat('}')) {
        const width = expr(),
          act = name()
        layers.push({ width, act })
        eat(',')
        eat(';')
      }
      return node('net', t, { id, dims, layers })
    }
    if (['list', 'ring', 'text'].includes(t.text)) {
      const id = name()
      let ty = 'byte'
      if (t.text !== 'text') {
        take(':')
        ty = type()
      }
      take('[')
      const growing = at(']')
      if (growing && t.text === 'ring')
        fail(t, 'A ring has a fixed length. Use list for a growing sequence.')
      let size = growing ? null : expr()
      take(']')
      if (growing) size = eat('limit') ? expr() : node('num', t, { type: 'integer', value: 65536 })
      return node(t.text, t, { id, ty, size, ...(growing ? { growing: true } : {}) })
    }
    if (['buffer', 'field', 'mask'].includes(t.text)) {
      const id = name()
      let ty = null,
        fields = []
      if (t.text === 'buffer') return readBuffer(t, id, false)
      if (t.text === 'field' && eat(':')) ty = type()
      take('[')
      const size = expr()
      take(']')
      if (t.text === 'field' && !ty) {
        take('{')
        fields = list('}', () => {
          const id = name()
          take(':')
          return { id, ty: type() }
        })
        if (!fields.length) fail(id, 'Declare at least one field.')
      }
      return node(t.text, t, { id, ty, size, fields, byte: false })
    }
    if (t.text !== 'fn' && !flow)
      fail(t, 'Expected a top-level declaration such as fn, state, buffer or field.')
    const id = name()
    let generic
    if (at('<')) {
      const start = take()
      layout?.tight?.add(start.pos)
      layout?.prefix.add(start.pos)
      const parameter = name()
      take(':')
      const constraint = name()
      const end = take('>')
      layout?.tight?.add(end.pos)
      layout?.prefix.add(end.pos)
      generic = { parameter, constraint }
    }
    take('(')
    const params = list(')', () => {
      const id = name()
      take(':')
      const ty = parameterType(),
        init = eat('=') ? expr() : null
      return { id, ty, init }
    })
    const ty = eat('->') ? type(true) : 'void'
    const body = eat('=') ? [node('return', t, { x: expr() })] : block(!kernel && !flow)
    return node('fn', t, {
      id,
      pub,
      kernel,
      params,
      ty,
      body,
      ...(generic && { generic }),
      ...(flow ? { flow } : {}),
    })
  }
  const defs = []
  while (peek().kind !== 'end') {
    if (!eat(';')) {
      layout?.top.add(peek().pos)
      defs.push(top())
    }
  }
  return defs
}

// Generated helpers may have ordinary local names such as x or width.
// Mark the declarations, never infer compiler ownership from a user file path.
export function generated(source, file) {
  const declarations = parse(source, file)
  for (const d of declarations) d.generated = true
  return declarations
}
