import { buildEditor } from './editor-extension-build.mjs'

await buildEditor({ check: process.argv.includes('--check') })
