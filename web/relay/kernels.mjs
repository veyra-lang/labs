import { compile, instantiate } from '../../src/index.mjs'
import { displaySource } from '../../tools/style.mjs'
import {
  readFileSync as read,
  writeFileSync as write,
  mkdirSync as mkdir,
  readdirSync as ls,
} from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../packages/relay/', import.meta.url))
export function buildKernels({ format = false } = {}) {
  mkdir(root + 'gen', { recursive: true })
  for (const file of ls(root + 'kernels')
    .filter(name => name.endsWith('.vey'))
    .sort()) {
    const path = root + 'kernels/' + file
    const src = read(path, 'utf8')
    const input = format ? displaySource(src, file) : src
    if (src !== input) write(path, input)
    const checks = compile(input, { tests: true, checked: true, file, simd: false })
    for (const t of checks.manifest.tests) instantiate(checks).call(t.name)
    const { bytes, manifest } = compile(input, { simd: false, metadata: false, file })
    const layout = Object.fromEntries(manifest.arrays.map(a => [a.name, a.offset]))
    const name = file.slice(0, -4)
    const base64 = Buffer.from(bytes).toString('base64')
    write(
      root + 'gen/' + name + '.mjs',
      `// Built from kernels/${file} by web/relay/kernels.mjs
export const layout=${JSON.stringify(layout)}
let code
export function kernel(){
  code ??= new WebAssembly.Module(Uint8Array.from(atob('${base64}'),c=>c.charCodeAt(0)))
  return new WebAssembly.Instance(code,{math:Math}).exports
}
`,
    )
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url))
  buildKernels({ format: process.argv.includes('--format') })
