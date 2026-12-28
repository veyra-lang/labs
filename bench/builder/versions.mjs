import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'

export const external = fileURLToPath(new URL('../../.tmp/builder-tools/', import.meta.url))
export const pinned = {
  webpack: '5.114.2',
  '@rspack/core': '2.3.7',
  rolldown: '1.6.0',
  vite: '8.4.5',
  esbuild: '0.28.2',
}
export const names = ['veyra', 'vite', 'webpack', 'rspack', 'rolldown', 'esbuild']
const require = createRequire(join(external, 'package.json'))
export const modulePath = name => pathToFileURL(require.resolve(name)).href
export function verifyTools() {
  for (const [name, version] of Object.entries(pinned)) {
    const actual = require(name + '/package.json').version
    if (actual !== version)
      throw Error(
        'Expected ' +
          name +
          ' ' +
          version +
          ' but found ' +
          actual +
          '. Run node bench/builder/setup.mjs.',
      )
  }
  const own = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url)))
  return { veyra: own.version, ...pinned }
}
