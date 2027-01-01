import { lex, parseTokens, syntaxTokens } from './parser.mjs'

// The parser identifies statement boundaries and the few ambiguous operators.
// The printer keeps original literal spellings, comments and intentional line
// breaks. Check lexical equivalence before returning a proposed edit.
const control = new Set('if unless guard while repeat return match assert in else'.split(' '))
const glue = new Set(['.', '..', '..=', '(', '['])
const tight = new Set([',', ';', ')', ']', '.', '..', '..=', '['])
const indent = '    '
function suffixLine(t) {
  return t.line + (t.kind === 'comment' ? t.text.split('\n').length - 1 : 0)
}
function verify(original, printed, file) {
  const next = lex(printed, file, true)
  if (next.length !== original.length) throw Error('Formatting would change the token count')
  let prevA, prevB
  for (const [i, t] of original.entries()) {
    const n = next[i]
    if (n.kind !== t.kind || n.text !== t.text) throw Error('Formatting would change a token')
    if (t.kind === 'comment' || t.kind === 'end') continue
    if (
      prevA?.text === 'return' &&
      t.text !== '}' &&
      t.text !== ';' &&
      (t.line === prevA.line) !== (n.line === prevB.line)
    )
      throw Error('Formatting would change a return statement')
    prevA = t
    prevB = n
  }
  parseTokens(syntaxTokens(next))
}
export function format(source, { file = '<source>' } = {}) {
  if (typeof source !== 'string') throw TypeError('Expected source text')
  const layout = {
    blocks: new Set(),
    statements: new Set(),
    prefix: new Set(),
    tight: new Set(),
    loose: new Set(),
    ternary: new Set(),
    splitChoice: new Set(),
    top: new Set(),
  }
  const tokens = lex(source, file, true)
  parseTokens(syntaxTokens(tokens), layout)
  const lines = [],
    stack = []
  let prev = null,
    line = ''
  function flush() {
    if (line) lines.push(line)
    line = ''
  }
  for (const t of tokens) {
    if (t.kind === 'end') break
    const text = t.text,
      prior = prev?.text
    const gap = prev ? t.line - suffixLine(prev) : 0
    const closing = ['}', ')', ']'].includes(text) ? stack.pop() : null
    const empty = closing?.block && prior === '{'
    const split =
      gap > 0 ||
      layout.top.has(t.pos) ||
      layout.statements.has(t.pos) ||
      (closing?.block && !empty) ||
      (prior === '{' && layout.blocks.has(prev.pos) && !empty && t.kind !== 'comment')
    if (split) flush()
    if (gap > 1 && lines.length) lines.push('')
    if (line) {
      const call = text === '(' && prev.kind === 'id' && !control.has(prior)
      const join =
        layout.tight.has(t.pos) ||
        (tight.has(text) && !layout.loose.has(t.pos) && !(text === '[' && prior === '=')) ||
        glue.has(prior) ||
        (text === ':' && !layout.ternary.has(t.pos)) ||
        call ||
        layout.prefix.has(prev.pos) ||
        empty
      if (!join || prev.kind === 'comment' || t.kind === 'comment') line += ' '
    } else {
      // Keep a continued result inside a top-level expression. When the
      // first arm starts on a new line, align the second arm with it.
      const continued =
        gap > 0 &&
        prev &&
        (['=', '+', '-', '*', '/', '&&', '||', '|>', '=>'].includes(prior) ||
          (prior === '?' && !layout.tight.has(prev.pos)) ||
          (prior === ':' &&
            layout.ternary.has(prev.pos) &&
            (stack.length === 0 || layout.splitChoice.has(prev.pos))))
      const depth = stack.length + (continued ? 1 : 0)
      if (depth > 100) throw Error('Formatting supports up to 100 nested levels')
      line = indent.repeat(depth)
    }
    line += text
    if (text === '{' || text === '(' || text === '[')
      stack.push({ block: layout.blocks.has(t.pos) })
    prev = t
  }
  flush()
  const printed = lines.length ? lines.join('\n') + '\n' : ''
  verify(tokens, printed, file)
  return printed
}
