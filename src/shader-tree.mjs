// Typed scalar tree for the optional WebGL fragment shader adapter.
// This format is private to @veyra-lang/shader. The language compiler
// generates Wasm, native code and WebGPU kernels on a separate path.
import { parse } from './parser.mjs'
import { check } from './check.mjs'
import { lower } from './tensors.mjs'
import { sourceScopes } from './scope.mjs'

export function shaderTree(input, { file }) {
  const items =
    typeof input === 'string'
      ? parse(input, file)
      : input.flatMap(({ name, source }) => parse(source, name))
  const defs = items.filter(d => d.kind !== 'test' && d.kind !== 'view')
  sourceScopes(defs, { tests: false })
  return check(lower(defs).defs, {
    debug: true,
    optimize: false,
    simd: false,
    tests: false,
    maxBytes: 256 * 1024 * 1024,
  })
}
