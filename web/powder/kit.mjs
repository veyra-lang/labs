// Standalone build for the downloaded project. Uses only Node's built-ins
// and the included Veyra compiler. No download or internet connection.
import { readFileSync as read, writeFileSync as write } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'

export function compileGame(compiler, files, verify = true) {
  const source = files['last-light.vey']
  // Night mail joins the same module. Recordings carry the digest of the
  // rules they were made with, and those stay in last-light.vey.
  const whole = source + '\n' + files['night-mail.vey']
  if (verify) {
    const cases = compiler.compile(whole, {
      tests: true,
      budget: 10000000,
      maxBytes: 16 << 20,
      metadata: true,
    })
    const program = new WebAssembly.Module(cases.bytes)
    const info = JSON.parse(
      new TextDecoder().decode(WebAssembly.Module.customSections(program, 'veyra')[0]),
    )
    if (!info.tests.length) throw Error('Include at least one test in last-light.vey.')
    for (const test of info.tests) {
      const game = new WebAssembly.Instance(program, { math: Math }).exports
      try {
        game[test.name]()
      } catch {
        throw Error(test.title + ' · line ' + (game.$testLine.value || test.line))
      }
    }
    console.log(info.tests.length + ' Last Light tests passed')
  }
  const result = compiler.compile(whole, { metadata: true, maxBytes: 16 << 20 })
  // Only the selected source ranges shown in the code viewer go into the page.
  const snippets = {}
  const lines = source.split(/\r\n?|\n/)
  for (const target of ['moveBoard', 'crossGate', 'pilot', 'takeOver', 'foxGrip', 'drawLine']) {
    const found = compiler.prepareEdit([{ name: 'last-light.vey', source }], {
      mode: 1,
      target,
      maxChars: 5200,
    })
    if (!found.error) snippets[target] = lines.slice(found.line - 1, found.endLine).join('\n')
  }
  return {
    snippets,
    source,
    program: Buffer.from(result.bytes).toString('base64'),
    rules: createHash('sha256').update(source).digest('hex'),
  }
}

export const modules = [
  'labels.mjs',
  'runtime.mjs',
  'almanac.mjs',
  'record.mjs',
  'shaders.mjs',
  'view.mjs',
  'postcard.mjs',
  'snow-takes.mjs',
  'snow-audio.mjs',
  'postal-art.mjs',
  'ridge-map.mjs',
  'journey.mjs',
  'rounds.mjs',
  'night.mjs',
  'app.mjs',
]
export const names = [
  'screen.html',
  'style.css',
  'night.css',
  'last-light.vey',
  'night-mail.vey',
  'couriers.mjs',
  ...modules,
]

// The local modules use named exports and import only earlier modules.
// Flatten their fixed order into a single strict script for file://.
export function gamePage(files, program, protect) {
  const inline = text => text.replace(/<\/script/gi, '<\\/script')
  const js = modules
    .map(file =>
      files[file].replace(/^import .* from '\.\/[^']+';?\s*$/gm, '').replace(/^export /gm, ''),
    )
    .join('\n')
  if (/^import |^export /m.test(js))
    throw Error('Keep browser imports on one line and inside this folder.')
  const contents = js.replace('__GAME__', () => JSON.stringify(program))
  const icon =
    'data:image/svg+xml,' +
    encodeURIComponent(files['mark.svg'].trim().replaceAll('currentColor', '#16273f'))
  return protect(
    '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">' +
      '<meta name="theme-color" content="#e9b08c"><title>Last Light · Veyra</title>' +
      '<meta name="description" content="A downhill snowboarding game in Veyra. Follow the light, collect a picture and replay any turn.">' +
      '<link rel="icon" href="' +
      icon +
      '"><style>' +
      files['fonts.css'] +
      files['style.css'] +
      files['night.css'] +
      '</style></head>' +
      '<body>' +
      files['screen.html'].replace('<!--MARK-->', () => files['mark.svg']) +
      '<script>"use strict";(()=>{\n' +
      inline(contents) +
      '\n})()</script>' +
      '<script type="text/plain" id="licenses">' +
      inline(files['NOTICES.txt']) +
      '</script></body></html>',
  )
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { createCompiler } = await import('./compiler.mjs')
  const { protect } = await import('./policy.mjs')
  const compiler = createCompiler(read('veyrac.wasm'))
  const files = Object.fromEntries(
    [...names, 'fonts.css', 'mark.svg', 'NOTICES.txt'].map(name => [name, read(name, 'utf8')]),
  )
  const program = compileGame(compiler, files)
  if (!process.argv.includes('--test')) {
    write('index.html', gamePage(files, program, protect))
    console.log('Open index.html in your browser.')
  }
}
