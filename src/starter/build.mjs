import { readFileSync as read, writeFileSync as write, renameSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { compile } from '@veyra-lang/veyra'
import { review } from '@veyra-lang/veyra/review'
import { maxBytes } from './limits.mjs'
process.chdir(fileURLToPath(new URL('.', import.meta.url)))
const source = read('main.vey', 'utf8')
const original = read('reference.vey', 'utf8')
const checked = review(original, source, {
  originalFile: 'reference.vey',
  candidateFile: 'main.vey',
  budget: 10000000,
  maxBytes,
})
if (!checked.ok) {
  const failed = checked.checks.find(c => !c.ok)
  const issue = checked.diagnostic ?? failed?.diagnostic
  const lines = [
    'Build stopped during ' + checked.phase + '. The previous app.wasm is unchanged.',
    ...checked.changes.map(c => c.kind + ' ' + c.name + ' ' + c.reason),
    failed ? 'Test failed · ' + failed.title : null,
    issue ? [issue.file, issue.line, issue.column].join(':') + '  ' + issue.message : null,
    failed?.replay?.summary,
    failed?.replay?.source,
  ]
  console.error(lines.filter(Boolean).join('\n'))
  process.exit(1)
}
const result = compile(source, {
  file: 'main.vey',
  fuel: 10000000,
  maxBytes,
  simd: false,
})
const main = result.manifest.functions.find(f => f.name === 'main')
if (
  main?.params.length !== 1 ||
  main.params[0].type !== 'int' ||
  !['int', 'real', 'double'].includes(main.result)
)
  throw Error('Keep main with one int parameter and a numeric result.')
write('app.next.wasm', result.bytes, { flag: 'wx' })
renameSync('app.next.wasm', 'app.wasm')
console.log(
  checked.checks.length +
    ' original and proposed checks passed. Wrote ' +
    result.bytes.length +
    ' bytes.',
)
