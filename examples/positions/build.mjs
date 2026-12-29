import { readFile, writeFile } from 'node:fs/promises'
import { compile, version } from '@veyra-lang/veyra'
const source = await readFile(new URL('./snapshot.vey', import.meta.url), 'utf8')
const result = compile(source, { file: 'snapshot.vey' })
await writeFile(new URL('./snapshot.wasm', import.meta.url), result.bytes)
console.log('Compiled snapshot.wasm with Veyra ' + version)
