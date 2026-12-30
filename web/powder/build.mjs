import { mkdirSync, readFileSync as read, writeFileSync as write } from 'node:fs'
import { join } from 'node:path'
import { zipSync, strToU8 } from 'fflate'
import { createCompiler } from '@veyra-lang/veyra/compiler'
import { fonts, text } from '../../tools/build.mjs'
import { protect } from '../../tools/policy.mjs'
import { withPassport } from '../../tools/passport-script.mjs'
import { names, compileGame, gamePage } from './kit.mjs'

export async function buildPowder(out = 'docs') {
  const files = Object.fromEntries(names.map(name => [name, text('web/powder/' + name)]))
  const binary = read('compiler/veyrac.wasm')
  const compiler = createCompiler(binary)
  const notices = [
    'LICENSE',
    'node_modules/@fontsource/manrope/LICENSE',
    'node_modules/@fontsource/russo-one/LICENSE',
  ]
  Object.assign(files, {
    'fonts.css': fonts(),
    'mark.svg': text('brand/mark.svg'),
    'NOTICES.txt': notices.map(text).join('\n\n'),
    LICENSE: text('LICENSE'),
    'compiler.mjs': text('compiler/browser.mjs'),
    'policy.mjs': text('tools/policy.mjs'),
    'build.mjs': text('web/powder/kit.mjs'),
    'README.md': text('web/powder/README.md'),
    'TASK.md': text('web/powder/TASK.md'),
    'package.json':
      JSON.stringify(
        {
          name: 'last-light',
          private: true,
          type: 'module',
          scripts: { build: 'node build.mjs', test: 'node build.mjs --test' },
        },
        null,
        2,
      ) + '\n',
  })
  const program = compileGame(compiler, files)
  files['index.html'] = gamePage(files, program, protect)
  const items = Object.fromEntries(
    Object.entries(files).map(([name, value]) => [name, strToU8(value)]),
  )
  items['veyrac.wasm'] = new Uint8Array(binary)
  const archive = zipSync(items, { level: 6, mtime: new Date(2020, 0, 1) })
  // The site adds the player passport. The downloaded project has no other games.
  const plain = gamePage(
    files,
    { ...program, project: Buffer.from(archive).toString('base64') },
    page => page,
  )
  const final = protect(await withPassport(plain, 'powder'))
  mkdirSync(join(out, 'powder'), { recursive: true })
  write(join(out, 'powder', 'index.html'), final)
  console.log(
    'Last Light · ' + Buffer.byteLength(final) + ' bytes · ' + archive.length + ' project bytes',
  )
}
