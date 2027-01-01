import { readFileSync as read, writeFileSync as write, existsSync } from 'node:fs'
import { createCompiler } from '@veyra-lang/veyra/compiler'
import { fileURLToPath } from 'node:url'
import { directory } from './directory.mjs'
const compiler = createCompiler(
  read(fileURLToPath(import.meta.resolve('@veyra-lang/veyra/veyrac.wasm'))),
)
const root = new URL('../packages/engine/character/', import.meta.url)
const names = ['world', 'body', 'lens', 'guide', 'pose', 'step']
const program =
  names.map(n => read(new URL(n + '.vey', root), 'utf8').trimEnd()).join('\n\n') + '\n'
const logic = read(new URL('rules.vey', root), 'utf8').trimEnd() + '\n'
let artifact
try {
  artifact = compiler.compile(program + '\n' + logic, { metadata: true, simd: false })
} catch (error) {
  console.error(error.message, error.line, error.column, program.split('\n')[error.line - 1])
  throw error
}
const packed = directory(artifact.bytes)
const source =
  '// Generated from ' +
  names.join(', ') +
  ' and rules with node tools/character-source.mjs.\n' +
  'export const characterKernel = ' +
  JSON.stringify(program) +
  '\n' +
  'export const startingRules = ' +
  JSON.stringify(logic) +
  '\n' +
  'export const bytecode = ' +
  JSON.stringify(Buffer.from(packed).toString('base64')) +
  '\n'
const target = new URL('source.mjs', root)
if (process.argv.includes('--check')) {
  if (!existsSync(target) || read(target, 'utf8') !== source)
    throw Error('Refresh ' + fileURLToPath(target))
} else write(target, source)
console.log('Kite Post ·', program.length, 'source bytes ·', packed.length, 'compiled bytes')
