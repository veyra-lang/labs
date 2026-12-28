// The grammar accepts a strictly balanced subset only. The output is a
// preorder list of element and attribute spans for the common validator.
import { readFileSync } from 'node:fs'

let scanner
function load() {
  const binary = readFileSync(new URL('../markup.wasm', import.meta.url))
  const vm = new WebAssembly.Instance(new WebAssembly.Module(binary)).exports
  return {
    vm,
    source: new Uint8Array(vm.memory.buffer, 0, 65536),
    marks: new Int32Array(vm.memory.buffer, 65536, 8192),
  }
}
export function markup(text) {
  if (text.length < 15 || text.length > 65536) return null
  // Common reasons to delegate the entire document. A negative check
  // avoids instantiating the scanner for pages with comments or entities.
  if (
    (!text.startsWith('<!doctype html>') && !text.startsWith('<!DOCTYPE html>')) ||
    text.includes('&') ||
    text.includes('<!', 15)
  )
    return null
  const { vm, source, marks } = (scanner ??= load())
  // Preserve UTF-16 offsets. The grammar only tests ASCII. Copy actual
  // attribute values from the original string, never from this byte view.
  for (let i = 0; i < text.length; i++) source[i] = Math.min(128, text.charCodeAt(i))
  const limit = vm.scan(text.length)
  if (limit < 0) return null
  const childNodes = []
  let at = 0
  while (at < limit) {
    const from = marks[at++],
      until = marks[at++],
      count = marks[at++]
    const tagName = text.slice(from, until)
    const attrs = []
    const loc = { startOffset: from - 1, attrs: Object.create(null) }
    if (tagName === 'head') loc.endTag = { startOffset: vm.headEnd.value }
    if (tagName === 'body') loc.startTag = { startOffset: from - 1 }
    for (let i = 0; i < count; i++) {
      const left = marks[at++],
        right = marks[at++],
        begin = marks[at++],
        end = marks[at++]
      const name = text.slice(left, right)
      attrs.push({ name, value: text.slice(begin, end) })
      loc.attrs[name] = { startOffset: left, endOffset: end + 1 }
    }
    childNodes.push({ tagName, attrs, sourceCodeLocation: loc })
  }
  return { childNodes }
}
