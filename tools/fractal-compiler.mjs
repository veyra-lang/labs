import {
  readFileSync as read,
  writeFileSync as write,
  mkdirSync as mkdir,
  existsSync,
} from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { compileShader } from '../packages/shader/index.mjs'
import { compile } from '../src/index.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
export function buildFractalShaders({ check = false, names = ['coral', 'bulb'] } = {}) {
  for (const name of names) {
    if (!['coral', 'bulb'].includes(name)) throw Error('Unknown fractal')
    const base = root + 'gallery/' + name + '/'
    const source = read(base + 'sim.vey', 'utf8')
    const program = compileShader(source, { entry: 'sample', file: name + '.vey' })
    const { manifest } = compile(source, { file: name + '.vey' })
    const render = manifest.functions.find(f => f.name === 'block')
    if (
      !render ||
      program.glslResult !== 'int' ||
      program.narrowed ||
      program.parameters
        .slice(2)
        .map(p => p.name)
        .join('/') !==
        render.params
          .slice(4)
          .map(p => p.name)
          .join('/')
    )
      throw Error('Mismatched renderer signature for ' + name)
    const hash = createHash('sha256').update(source).digest('hex')
    const code =
      '// Generated from ' +
      name +
      '/sim.vey by tools/fractal-compiler.mjs\n' +
      'export const sourceHash=' +
      JSON.stringify(hash) +
      '\n' +
      'export const program=' +
      JSON.stringify(program, null, 2) +
      '\n'
    const file = base + 'gen/shader.mjs'
    if (check) {
      if (!existsSync(file) || read(file, 'utf8') !== code)
        throw Error('Refresh ' + name + ' with node tools/fractal-compiler.mjs')
    } else {
      mkdir(base + 'gen', { recursive: true })
      write(file, code)
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  buildFractalShaders({ check: process.argv.includes('--check') })
