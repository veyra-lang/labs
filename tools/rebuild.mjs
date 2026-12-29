import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { buildGame } from './build.mjs'
import { allDemos } from './gallery.mjs'
mkdirSync('.tmp', { recursive: true })
const run = (file, ...args) => execFileSync(process.execPath, [file, ...args], { stdio: 'inherit' })
run('tools/standard.mjs', '--check')
run('tools/agent-source.mjs', '--check')
run('tools/editor.mjs', '--check')
run('tools/mcp-templates.mjs', '--check')
run('compiler/build.mjs', '--check-wasm')
run('tools/builder-kernels.mjs', '--check')
run('tools/fractal-compiler.mjs', '--check')
run('tools/engine-kernels.mjs', '--check')
run('tools/gamepad-source.mjs', '--check')
run('tools/arena-template.mjs', '--check')
run('tools/glass-template.mjs', '--check')
run('tools/bridge-source.mjs', '--check')
run('tools/format-examples.mjs')
run('tools/kernels.mjs')
run(
  'src/cli.mjs',
  'build',
  'packages/typescript/compiler.vey',
  '--budget',
  '12000000',
  '-o',
  'packages/typescript/compiler.wasm',
)
run('src/cli.mjs', 'build', 'web/site/terrain.vey', '-o', '.tmp/terrain.wasm')
await buildGame()
await allDemos()
const { site } = await import('./site.mjs')
await site()
