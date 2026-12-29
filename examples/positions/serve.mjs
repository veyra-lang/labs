import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const files = new Set([
  'index.html',
  'style.css',
  'browser.mjs',
  'snapshot.wasm',
  'binding.mjs',
  'layout.mjs',
  'state.mjs',
  'pool.mjs',
  'transfer.mjs',
  'worker.mjs',
])

export function demoServer(compiled) {
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1')
      const file = url.pathname.slice(1) || 'index.html'
      if (req.method !== 'GET' || !files.has(file)) {
        res.writeHead(404).end()
        return
      }
      const body =
        file === 'snapshot.wasm' && compiled
          ? compiled
          : await readFile(new URL(file, import.meta.url))
      if (!url.searchParams.has('plain')) {
        res.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
        res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp')
      }
      const mime = file.endsWith('.html')
        ? 'text/html'
        : file.endsWith('.wasm')
          ? 'application/wasm'
          : file.endsWith('.css')
            ? 'text/css'
            : 'text/javascript'
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('Content-Type', mime)
      res.end(body)
    } catch {
      res.writeHead(404).end()
    }
  })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  demoServer().listen(8080, '127.0.0.1', () => {
    console.log('Shared slots   http://127.0.0.1:8080/')
    console.log('Transfer mode  http://127.0.0.1:8080/?plain=1')
  })
}
