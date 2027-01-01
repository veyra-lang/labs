// Shared by the two downloaded Studio projects. The default preview uses
// the exported player. A full rebuild can also include changes to the host.
import { lstatSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'

function originalPlayer() {
  const stat = lstatSync('index.html')
  if (!stat.isFile() || stat.size > 32 * 1024 * 1024)
    throw Error('Restore the original index.html from the project archive.')
  const page = readFileSync('index.html', 'utf8')
  const data =
    /(<script (?:id="data" type="text\/plain"|type="text\/plain" id="data")>)[^<]*(<\/script>)/g
  if (page.match(data)?.length !== 1)
    throw Error('Restore the exported index.html or use npm install and npm run build.')
  return page.replace(data, '$1/*SCENE*/$2')
}

export async function playerTemplate(preview, stage) {
  if (preview) {
    console.log('Reusing the exported player. For changes to the player code use npm run build.')
    return originalPlayer()
  }
  const { build } = await import('esbuild').catch(() => {
    throw Error(
      'Rebuilding the player needs npm install. For changes to rules, artwork or layout, use npm run preview without installation.',
    )
  })
  const result = await build({
    entryPoints: ['player.mjs'],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    write: false,
    minify: true,
    target: 'es2022',
    legalComments: 'none',
    charset: 'utf8',
    alias: stage
      ? {}
      : {
          '@veyra-lang/engine/audio': './engine/audio.mjs',
          '@veyra-lang/engine/play': './engine/play/index.mjs',
          '@veyra-lang/engine/paint': './engine/paint/index.mjs',
        },
  })
  const escape = s => s.replaceAll(/<\/script/gi, '<\\/script')
  const code = escape(result.outputFiles[0].text)
  const hash = createHash('sha256').update(code.replace(/\r\n?/g, '\n')).digest('base64')
  const csp =
    "default-src 'none'; script-src 'wasm-unsafe-eval' 'sha256-" +
    hash +
    "'; script-src-attr 'none'; style-src 'unsafe-inline'; img-src data: blob:; base-uri 'none'; form-action 'none'"
  const head = '<meta charset="utf-8">'
  const text = path => readFileSync(path, 'utf8')
  return text('player.html')
    .replace('/*PLAYER*/', () => code)
    .replace(stage ? '/*TOUCH*/' : '/*DEVICE*/', () => text(stage ? 'touch.css' : 'device.css'))
    .replace(head, () => head + '<meta http-equiv="Content-Security-Policy" content="' + csp + '">')
    .replace('/*CREDITS*/', () => escape(text('CREDITS.txt')))
}

export function writeOutputs(directory, files) {
  if (directory === 'dist' && !lstatSync(directory, { throwIfNoEntry: false })) mkdirSync(directory)
  if (!lstatSync(directory).isDirectory())
    throw Error('Use a regular directory for ' + directory + '.')
  const targets = Object.entries(files).map(([name, data]) => [directory + '/' + name, data])
  for (const [path] of targets) {
    const stat = lstatSync(path, { throwIfNoEntry: false })
    if (stat && (!stat.isFile() || stat.nlink !== 1))
      throw Error('Refusing to overwrite ' + path + '.')
  }
  for (const [path, data] of targets) writeFileSync(path, data)
}

export function options() {
  const args = process.argv.slice(2)
  const mode = args.shift()
  if (mode === '--test' || mode === '--desktop') {
    if (args[0] === '--recording' && args.length === 2 && args[1])
      return { mode, selected: args[1] }
  } else if (mode !== undefined && mode !== '--preview')
    throw Error('Use npm test, npm run preview, npm run build or npm run build:desktop.')
  if (args.length)
    throw Error('Only npm test and npm run build:desktop accept --recording file.json.')
  return { mode }
}
