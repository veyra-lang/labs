import { readFileSync as read } from 'node:fs'
import { build } from 'esbuild'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { posix } from 'node:path'
import assert from 'node:assert/strict'

// Both archived packages use their own shipped code and precompiled Wasm.
// Read only the requested, manifest-listed files directly into memory.
const manifest = JSON.parse(read('web/static/downloads/veyra-0.1.3-manifest.json'))
export const prev = manifest.find(p => p.name === '@veyra-lang/react')
export const priorCore = manifest.find(p => p.name === '@veyra-lang/veyra')
export const version = JSON.parse(read('package.json')).version
const artifacts = { previous: prev, historicalCore: priorCore }
const archive = p => 'web/static/downloads/' + p.archive
for (const p of Object.values(artifacts)) {
  assert.equal(p.version, '0.1.3')
  assert.equal(
    p.integrity,
    'sha512-' +
      createHash('sha512')
        .update(read(archive(p)))
        .digest('base64'),
  )
}
const historical = {
  name: 'previous',
  setup(api) {
    api.onResolve({ filter: /^previous:/ }, ({ path }) => ({
      path: path.slice(9),
      namespace: 'previous',
    }))
    api.onResolve({ filter: /^@veyra-lang\/veyra$/, namespace: 'previous' }, () => ({
      path: 'src/index.mjs',
      namespace: 'historicalCore',
    }))
    for (const [namespace, p] of Object.entries(artifacts)) {
      api.onResolve({ filter: /^\./, namespace }, ({ path, importer }) => ({
        path: posix.join(posix.dirname(importer), path),
        namespace,
      }))
      api.onLoad({ filter: /.*/, namespace }, ({ path }) => {
        assert(p.files.includes(path) && /^[a-zA-Z0-9_/-]+\.mjs$/.test(path))
        return {
          contents: execFileSync('tar', ['-xOzf', archive(p), 'package/' + path]),
          loader: 'js',
        }
      })
    }
  },
}
export async function domBundle(entry = 'bench/dom/client.mjs') {
  const app = await build({
    entryPoints: [entry],
    bundle: true,
    format: 'iife',
    target: 'es2022',
    write: false,
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [historical],
    minify: true,
  })
  return app.outputFiles[0].text
}
