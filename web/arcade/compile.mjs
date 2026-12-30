import { readFileSync as read } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
export const dir = dirname(fileURLToPath(import.meta.url))
export const sources = [
  'state',
  'terrain',
  'maps',
  'move',
  'bottler',
  'counter',
  'battle',
  'pilot',
  'modes',
  'night',
  'profile',
  'tests',
]
export const code = () => sources.map(n => read(resolve(dir, n + '.vey'), 'utf8')).join('\n')
export async function compileArcade(root = process.cwd(), test = false) {
  const { createCompiler } = await import(pathToFileURL(resolve(root, 'compiler/browser.mjs')).href)
  const compiler = createCompiler(read(resolve(root, 'compiler/veyrac.wasm')))
  const source = code()
  try {
    const bytes = compiler.compile(source, {
      metadata: true,
      tests: test,
      maxBytes: 64 << 20,
    }).bytes
    if (test) {
      const m = new WebAssembly.Module(bytes)
      const info = JSON.parse(
        new TextDecoder().decode(WebAssembly.Module.customSections(m, 'veyra')[0]),
      )
      if (info.tests.length === 0) throw Error('No Veyra tests')
      for (const t of info.tests) {
        const e = new WebAssembly.Instance(m, { math: Math }).exports
        try {
          e[t.name]()
        } catch {
          throw Error(t.title + ' at line ' + e.$testLine.value)
        }
      }
      console.log(info.tests.length + ' Fizz Riot tests passed')
    }
    return bytes
  } catch (err) {
    if (err.line) console.error(String(err), source.split('\n')[err.line - 1])
    throw err
  }
}
