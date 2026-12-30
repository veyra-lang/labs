// Package only the files needed to play, edit, verify and rebuild Fizz Riot.
// The web bundle is a sibling of the ZIP, so starting a match never fetches it.
import { readFileSync as read, writeFileSync as write, lstatSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { strToU8, zipSync } from 'fflate'
import { sources } from './compile.mjs'

const readme = `# Fizz Riot

Open **docs/arcade/index.html** to play. All six arenas and the Last Call bonus are included.
Pick Last Call in the mode menu. Stand on the blue grate and hold E without firing.
Your partner can hit the gold valve while the vent is open. Swap roles after each seal.
After dark is a run for one player. Stand by a neon sign to light it, and pop fizzlers in a crowd.

## Edit the game

Change the number of ticks in **openTime** in web/arcade/bottler.vey.
Compare a round with a short opening to one where the first player keeps the vent pressed.
The simulation runs at sixty ticks per second.

With Node.js 22.18 or newer, run **npm test** to check the Veyra rules offline.
Run **npm install** once to install the pinned build dependencies. Then run **npm run build**
and reopen docs/arcade/index.html. The build recompiles the game, including embedded tests.

## Host the second seat

After installing dependencies, run **npm start**. Open http://127.0.0.1:8188/arcade/
in this browser. You can play with a bot or use two tabs on this device.
The optional local room host serves this page and accepts room connections.

## Files

- web/arcade/compile.mjs lists the source units in compiler order.
- web/arcade/night.vey holds the rules of After dark. web/arcade/gloom.mjs draws its street.
- web/arcade/bottler.vey defines the boss and the vent. web/arcade/bottler.mjs draws the machine.
- web/arcade/app.mjs reads controls. web/arcade/server.mjs hosts local rooms.
- packages/engine/render/ contains the Veyra renderer and its input kernels.
- web/goldsrc/gen/ holds the converted warehouse scene data.
- compiler/ contains the local Veyra compiler. See LICENSE and THIRD_PARTY.md for terms.
`

export function writeArcadeProject(root, out, html, inputs) {
  const files = Object.create(null)
  const paths = new Set([
    'LICENSE',
    'THIRD_PARTY.md',
    'compiler/browser.mjs',
    'compiler/veyrac.wasm',
    'tools/policy.mjs',
    'web/arcade/compile.mjs',
    'web/arcade/build.mjs',
    'web/arcade/project.mjs',
    'web/arcade/screen.html',
    'web/arcade/style.css',
    'web/arcade/room.mjs',
    'web/arcade/server.mjs',
    ...sources.map(name => 'web/arcade/' + name + '.vey'),
    ...['quality', 'shapes', 'space'].map(name => 'packages/engine/render/' + name + '.vey'),
  ])
  for (const source of inputs) {
    const path = relative(root, resolve(source)).replaceAll('\\', '/')
    if (path.split('/').includes('node_modules')) continue
    if (!/^(?:web\/(?:arcade|goldsrc)|packages\/engine\/render)\/[a-zA-Z0-9_/-]+\.mjs$/.test(path))
      throw Error('Review arcade module before packaging ' + path)
    paths.add(path)
  }
  for (const path of [...paths].sort()) {
    const src = join(root, path)
    if (!lstatSync(src).isFile()) throw Error('Missing local arcade source ' + path)
    files[path] = read(src)
  }
  const { devDependencies } = JSON.parse(read(join(root, 'package.json'), 'utf8'))
  const pinned = [
    'esbuild',
    'fflate',
    'ws',
    '@fontsource/press-start-2p',
    '@fontsource/manrope',
    '@fontsource/russo-one',
  ]
  const packageInfo = {
    name: 'fizz-riot',
    private: true,
    type: 'module',
    license: 'SEE LICENSE IN LICENSE',
    engines: { node: '>=22.18' },
    scripts: {
      test: 'node check.mjs',
      build: 'node web/arcade/build.mjs',
      start: 'node web/arcade/server.mjs',
    },
    devDependencies: Object.fromEntries(
      pinned.map(pkg => {
        const version = devDependencies[pkg]
        if (!version) throw Error('Unpinned arcade dependency ' + pkg)
        return [pkg, version]
      }),
    ),
  }
  files['package.json'] = strToU8(JSON.stringify(packageInfo, null, 2) + '\n')
  files['check.mjs'] = strToU8(
    "import { compileArcade } from './web/arcade/compile.mjs'\nawait compileArcade(process.cwd(), true)\n",
  )
  files['README.md'] = strToU8(readme)
  // The downloaded copy already is the project. Suppress the sibling
  // link there without changing any executable code or its policy hash.
  files['docs/arcade/index.html'] = strToU8(html.replace('<body>', '<body data-kit>'))
  write(
    join(out, 'arcade/fizz-riot.zip'),
    zipSync(files, { level: 6, mtime: new Date(2025, 0, 1) }),
  )
}
