import { Diagnostic, parse } from '@veyra-lang/veyra'

// The same source spelling works in both Studio editors. A dash never
// collides with an underscore or with the two characters "_h".
const prefix = 'OBJ_'
const sceneId = /^[a-zA-Z][a-zA-Z0-9_-]{0,47}$/
const gameId = /^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/

export function objectRef(id) {
  if (typeof id !== 'string' || (!sceneId.test(id) && (!gameId.test(id) || id === '__proto__')))
    throw TypeError('Expected a Studio object ID.')
  return prefix + id.replaceAll('_', '__').replaceAll('-', '_h')
}

export function objectRefId(name) {
  if (typeof name === 'string' && name.startsWith(prefix) && name.length <= 130) {
    const id = name.slice(prefix.length).replace(/_[_h]/g, group => (group === '__' ? '_' : '-'))
    if (objectRef(id) === name) return id
  }
  throw TypeError('Expected a Studio object reference such as OBJ_first.')
}

function problem(token, message, ru, code) {
  const error = token ? new Diagnostic(token, message, code) : new TypeError(message)
  error.ru = ru
  throw error
}
function reserved(name, token) {
  if (!name?.startsWith(prefix)) return
  problem(
    token,
    'Studio reserves OBJ_ for object references. Rename ' + name + '.',
    'Studio использует OBJ_ для ссылок на объекты. Переименуй ' + name + '.',
    'G1002',
  )
}

// Resolve names in the syntax tree, not the source text. In particular,
// a comment, a test name and a text literal never create a dependency.
// User code and all error locations stay byte-for-byte unchanged.
export function objectBindings(objects, modules, parameters = []) {
  for (const p of parameters) reserved(p.id)
  if (!modules.some(m => m.source.includes(prefix))) return ''
  const indices = new Map(objects.map(({ id }, index) => [objectRef(id), index]))
  const used = new Set()
  for (const { name, source } of modules) {
    if (!source.includes(prefix)) continue
    const stack = parse(source, name).reverse()
    while (stack.length) {
      const current = stack.pop()
      if (current.file) continue // raw tokens carry references to all source lines
      if (current.id) reserved(current.id.text, current.id)
      if (current.ids) for (const id of current.ids) reserved(id.text, id)
      if (current.kind === 'id' && current.name.startsWith(prefix)) {
        const ref = current.name
        if (!indices.has(ref))
          problem(
            current.t,
            'No object matches ' + ref + '. Restore the object or choose a new reference in Code.',
            'Не найден объект ' +
              ref +
              '. Восстанови его или выбери другую ссылку на вкладке «Код».',
            'G1001',
          )
        used.add(ref)
      }
      if (current.kind === 'call' && current.name.startsWith(prefix))
        problem(
          current.t,
          'An object reference is an integer. Use ' + current.name + ' without parentheses.',
          'Ссылка на объект — целое число. Напиши ' + current.name + ' без скобок.',
          'G1003',
        )
      const values = Array.isArray(current) ? current : Object.values(current)
      for (let i = values.length - 1; i >= 0; i--) {
        const value = values[i]
        if (value && typeof value === 'object' && !value.file) stack.push(value)
      }
    }
  }
  if (!used.size) return ''
  const lines = ['// Current object slots. Use the names in rules, never copy the numbers.']
  for (const [name, index] of indices) {
    if (used.has(name)) lines.push('const ' + name + ' = ' + index + ' // ' + objects[index].id)
  }
  return lines.join('\n') + '\n\n'
}
