import { diffLines } from '../../packages/tools/diff.mjs'

const lines = s => s.match(/[^\r\n]*(?:\r\n|[\r\n])|[^\r\n]+$/g) ?? []
export function changedLines(original, proposal) {
  const before = lines(original),
    after = lines(proposal)
  let start = 0,
    left = before.length,
    right = after.length
  while (start < left && start < right && before[start] === after[start]) start++
  while (left > start && right > start && before[left - 1] === after[right - 1]) {
    left--
    right--
  }
  if (left === start && right === start) return { rows: [], added: 0, removed: 0 }
  if (Math.max(left - start, right - start) > 1024) {
    return { omitted: true, first: start + 1, last: Math.max(left, right) }
  }
  const ops = diffLines(before.slice(start, left).join(''), after.slice(start, right).join(''))
  let a = start,
    b = start,
    added = 0,
    removed = 0
  const rows = []
  for (const { text, op } of ops) {
    if (op !== 'insert') a++
    if (op !== 'remove') b++
    if (op === 'equal') continue
    const plus = op === 'insert'
    if (plus) added++
    else removed++
    rows.push({ op, line: plus ? b : a, text: text.replace(/\r?\n$/, '') })
  }
  return { rows, added, removed }
}
