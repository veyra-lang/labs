// Turn a game folder into one HTML file. The page holds the compiled rules,
// the view and the interface. It needs no server and makes no requests.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync as read } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { compileGame, loadProject, ProjectError } from './project.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const engine = join(here, '..')
async function bundler() {
  try {
    return await import('esbuild')
  } catch {
    throw new ProjectError('This command needs the bundler esbuild.', {
      hint: 'Run npm install --save-dev esbuild in the game folder or the engine checkout.',
    })
  }
}
const escape = text =>
  text.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

// Only the fields that a page reads. The rules travel as WebAssembly.
function pageProject(project) {
  return { ...project, source: '', modules: [] }
}
export async function bundleGame(folder, { live = false, minify = !live } = {}) {
  const start = performance.now()
  const game = typeof folder === 'string' ? loadProject(folder) : folder
  const { bytes } = compileGame(game)
  const data = {
    project: pageProject(game.project),
    wasm: Buffer.from(bytes).toString('base64'),
    fuel: game.fuel,
    ...(game.pointer ? { pointer: true } : {}),
    ...(live ? { live: true } : {}),
  }
  const entry = join(game.dir, 'main.mjs')
  const { build } = await bundler()
  let output
  try {
    output = await build({
      ...(existsSync(entry)
        ? { entryPoints: [entry] }
        : {
            stdin: {
              contents:
                "import game from 'veyra:game'\nimport { startGame } from '@veyra-lang/engine/app'\nstartGame(game)\n",
              resolveDir: here,
              sourcefile: 'main.mjs',
            },
          }),
      absWorkingDir: game.dir,
      bundle: true,
      write: false,
      metafile: true,
      minify,
      format: 'iife',
      platform: 'browser',
      target: 'es2022',
      charset: 'utf8',
      legalComments: 'none',
      logLevel: 'silent',
      sourcemap: live ? 'inline' : false,
      loader: { '.png': 'dataurl', '.jpg': 'dataurl', '.webp': 'dataurl', '.glb': 'binary' },
      plugins: [
        {
          name: 'veyra-game',
          setup(b) {
            b.onResolve({ filter: /^veyra:game$/ }, () => ({ path: 'game', namespace: 'veyra' }))
            // Rules, view and command line always share one engine version,
            // also in a fresh clone without node_modules.
            b.onResolve({ filter: /^@veyra-lang\/(engine|veyra)(\/|$)/ }, args =>
              args.pluginData === 'own'
                ? null
                : b.resolve(args.path, {
                    kind: args.kind,
                    resolveDir: here,
                    pluginData: 'own',
                  }),
            )
            b.onLoad({ filter: /.*/, namespace: 'veyra' }, () => ({
              contents: JSON.stringify(data),
              loader: 'json',
            }))
          },
        },
      ],
    })
  } catch (error) {
    const first = error.errors?.[0]
    if (!first) throw error
    throw new ProjectError(first.text, {
      file: first.location?.file,
      line: first.location?.line,
      column: first.location ? first.location.column + 1 : undefined,
      excerpt: first.location?.lineText,
    })
  }
  const inputs = Object.values(output.metafile.outputs).flatMap(o => Object.entries(o.inputs))
  if (inputs.some(([name, i]) => i.bytesInOutput && name.endsWith('/gen/compiler.mjs')))
    throw new ProjectError('The page would contain the Veyra compiler.', {
      hint: 'Import Simulation or startGame from @veyra-lang/engine/app in browser code.',
    })
  const script = output.outputFiles[0].text.replaceAll(/<\/script/gi, '<\\/script')
  const own = join(game.dir, 'style.css')
  const css =
    read(join(engine, 'app/page.css'), 'utf8') + (existsSync(own) ? read(own, 'utf8') : '')
  const html = page(game.project, css, script, live)
  return {
    game,
    html,
    wasm: bytes,
    ms: Math.round(performance.now() - start),
    size: {
      html: Buffer.byteLength(html),
      gzip: gzipSync(html, { level: 9 }).length,
      rules: bytes.length,
      script: Buffer.byteLength(script) - data.wasm.length,
    },
  }
}
function page(project, css, script, live) {
  const hash = createHash('sha256').update(script).digest('base64')
  const policy = [
    "default-src 'none'",
    "script-src 'wasm-unsafe-eval' 'sha256-" + hash + "'",
    "style-src 'unsafe-inline'",
    'img-src data: blob:',
    'media-src data: blob:',
    'worker-src blob:',
    live ? "connect-src 'self'" : "connect-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ')
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="${project.background}">
<link rel="icon" href="data:,">
<title>${escape(project.name)}</title>
<style>:root{--back:${project.background}}
${css.replaceAll(/<\/style/gi, '')}</style>
</head>
<body>
<script>${script}</script>
</body>
</html>
`
}
