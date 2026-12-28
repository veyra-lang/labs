import { documentInfo } from '../src/language-service.mjs'

export function references(text) {
  const current = documentInfo(text, 'current.vey')
  return (position, include = true) =>
    current.findReferences(position, include).map(item => item.range)
}

export function signature(fn) {
  return (
    fn.name +
    '(' +
    fn.params
      .map(p => p.name + ': ' + p.type + (p.default === undefined ? '' : ' = ' + p.default))
      .join(', ') +
    ') → ' +
    fn.result
  )
}

export function argumentsFor(fn, value) {
  if (typeof value !== 'string' || value.length > 4096)
    throw RangeError('Give up to 4,096 characters of arguments.')
  if (value.trim() && /(^|,)\s*(,|$)/.test(value)) throw Error('Remove the empty argument.')
  const words = value.trim().length ? value.trim().split(/[,\s]+/) : []
  const minimum = fn.params.reduce((n, p, i) => (p.default === undefined ? i + 1 : n), 0)
  if (words.length < minimum || words.length > fn.params.length)
    throw Error(
      'Expected ' +
        minimum +
        (minimum === fn.params.length ? '' : '–' + fn.params.length) +
        ' arguments.',
    )
  return words
}
