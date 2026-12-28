// Isolate the historical unroll-indexed pass. This reconstructs the
// historical binary only and is never imported by the shipping compiler.
import assert from 'node:assert/strict'
import { analyze } from './index.mjs'
import { optimize } from './optimize.mjs'
import { scalarLoops } from './scalar-loops.mjs'
import { emit } from './emit.mjs'
import { assemble } from './binary.mjs'

export function grouped(source, metadata, indexed) {
  const { mod, manifest } = analyze(source, { metadata, optimize: false })
  mod.options.optimize = true
  optimize(mod, { indexed })
  scalarLoops(mod)
  for (const f of mod.funcs) emit(mod, f)
  const bytes = assemble(mod, manifest)
  assert.ok(WebAssembly.validate(bytes))
  return { bytes, manifest }
}
