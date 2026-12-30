// Adds the passport to a page that does not use the gallery shell.
import { readFileSync as read } from 'node:fs'
import { build } from 'esbuild'

export async function withPassport(page, game) {
  const { outputFiles } = await build({
    entryPoints: ['gallery/passport-page.mjs'],
    bundle: true,
    write: false,
    minify: true,
    format: 'iife',
    platform: 'browser',
    target: 'es2022',
    charset: 'utf8',
    legalComments: 'none',
  })
  const script = outputFiles[0].text.replace(/<\/script/gi, '<\\/script')
  const parts = [
    ['<html ', '<html data-game="' + game + '" '],
    ['</head>', '<style>' + read('gallery/passport.css', 'utf8') + '</style></head>'],
    ['</body>', '<script>' + script + '</script></body>'],
  ]
  for (const [from, to] of parts) {
    if (!page.includes(from)) throw Error('The page needs ' + from)
    page = page.replace(from, () => to)
  }
  return page
}
