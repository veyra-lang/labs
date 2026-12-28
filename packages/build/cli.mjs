#!/usr/bin/env node
import { build, createServer, createProject } from './index.mjs'
import { diagnosticText } from './lib/project.mjs'

const help = `Veyra Build

  veyra-build init [directory]            Create a scorekeeper project
  veyra-build [dev] [directory]           Start a local development server
  veyra-build build [directory]           Write deployable files to dist/

  --port N             Development port, 0 selects a free port
  --out-dir PATH       Change the production output directory
  --no-minify          Keep readable JavaScript and CSS
  --sourcemap          Write source maps
  --jsx MODE           automatic or transform
  --jsx-import-source PACKAGE
  --jsx-factory NAME
  --jsx-fragment NAME
`

function parse(input) {
  const args = [...input]
  const command = ['dev', 'build', 'init'].includes(args[0]) ? args.shift() : 'dev'
  const options = {}
  const values = {
    '--port': 'port',
    '--out-dir': 'outDir',
    '--jsx': 'jsx',
    '--jsx-import-source': 'jsxImportSource',
    '--jsx-factory': 'jsxFactory',
    '--jsx-fragment': 'jsxFragment',
  }
  while (args.length) {
    const arg = args.shift()
    if (Object.hasOwn(values, arg)) {
      const value = args.shift()
      if (!value || value.startsWith('--')) throw Error('Expected a value after ' + arg)
      options[values[arg]] = arg === '--port' ? Number(value) : value
    } else if (arg === '--no-minify') options.minify = false
    else if (arg === '--sourcemap') options.sourcemap = true
    else if (!arg.startsWith('-') && !options.root) options.root = arg
    else throw Error('Unexpected argument ' + arg)
  }
  if (command !== 'dev' && options.port !== undefined)
    throw Error('--port needs the development server.')
  if (command !== 'build' && (options.outDir || options.sourcemap || options.minify === false))
    throw Error('Output options require build.')
  return { command, options }
}

async function main(args) {
  if (args.includes('--help') || args.includes('-h')) {
    console.log(help)
    return
  }
  const { command, options } = parse(args)
  if (command === 'init') {
    const result = createProject(options.root)
    console.log('Created ' + result.files.length + ' files in ' + result.root)
    console.log('Run veyra-build dev ' + JSON.stringify(options.root ?? 'scorekeeper'))
  } else if (command === 'build') {
    const result = await build(options)
    for (const warning of result.warnings) console.warn(warning)
    console.log(
      result.graph.modules +
        ' modules, ' +
        result.files.length +
        ' files, ' +
        result.bytes +
        ' bytes in ' +
        result.outDir,
    )
  } else {
    const app = await createServer({
      ...options,
      onUpdate(event) {
        if (event.diagnostic) console.error(diagnosticText(event.diagnostic))
      },
      onError(error) {
        console.error(error.message)
      },
    })
    console.log('Veyra Build · ' + app.url)
    for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => app.close())
  }
}
try {
  await main(process.argv.slice(2))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
