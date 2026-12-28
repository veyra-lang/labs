// Frozen source for the earlier preview. Verify the archive before unpacking
// it into a fresh private directory. No download is part of the comparison.
import { createHash } from 'node:crypto'
import { readFileSync as read, mkdirSync, mkdtempSync } from 'node:fs'
import { execFileSync as exec } from 'node:child_process'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
export const dir = fileURLToPath(new URL('.', import.meta.url))
export const hash = content => createHash('sha256').update(content).digest('hex')
export const earlierHash = 'b052d1e8110ba61e1fdb5ef8f566a0d51e54e63d23334cc6b14feca50b2946a2'
export const snapshotHash = 'ebaff27dc5c6e370b7da9599e4e2afe15914c1032a05e389a27fdb796f7fa5cb'
export async function previous(source) {
  const zip = read(resolve(dir, 'history/before.zip'))
  if (hash(zip) !== snapshotHash) throw Error('The saved compiler source differs from the preview.')
  const root = resolve(dir, '../../.tmp/atlas')
  mkdirSync(root, { recursive: true })
  const target = mkdtempSync(root + '/before-')
  exec(
    process.env.PYTHON || 'python3',
    [
      '-B',
      '-c',
      `
from pathlib import Path
import io,sys,zipfile
folder=Path(sys.argv[1]).resolve()
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as z:
    for info in z.infolist():
        path=(folder/info.filename).resolve()
        if folder not in path.parents or info.file_size>2000000:
            raise SystemExit("Unexpected reference compiler file")
        path.parent.mkdir(parents=True,exist_ok=True)
        with path.open('xb') as f:
            f.write(z.read(info))
`,
      target,
    ],
    { input: zip },
  )
  const { compile } = await import(pathToFileURL(target + '/src/index.mjs'))
  const { compileC } = await import(pathToFileURL(target + '/src/native.mjs'))
  const wasm = compile(source)
  if (hash(wasm.bytes) !== earlierHash)
    throw Error('The earlier WebAssembly binary no longer matches.')
  return { wasm, native: compileC(source, { library: true }) }
}
