#!/usr/bin/env node
import { basename } from 'node:path'
import {
  openSync,
  closeSync,
  readSync,
  fstatSync,
  lstatSync,
  realpathSync,
  constants,
} from 'node:fs'
import { serve, version } from './transport.mjs'
import { inspect } from './index.mjs'
const args = process.argv.slice(2)
// File selection belongs to the person launching the server. No request
// field is interpreted as a path. Re-read just these named files before
// checking a patch so a changed source or dependency invalidates a receipt.
function attachment(flags) {
  const paths = []
  let main
  for (let i = 0; i < flags.length; i++) {
    const arg = flags[i]
    if (arg === '--stdio' || arg === '--edit') continue
    if (!['--source', '--with'].includes(arg) || !flags[i + 1]) throw Error('Use veyra-mcp --help.')
    const path = flags[++i]
    if (!path.endsWith('.vey') || path.includes('\0') || path.startsWith('--'))
      throw Error('Attach regular UTF-8 files ending in .vey.')
    if (arg === '--source') {
      if (main) throw Error('Use --source once.')
      main = path
    } else paths.push(path)
  }
  if (!main || paths.length > 63)
    throw Error('Use --source FILE.vey and up to 63 earlier files with --with.')
  const names = new Set()
  const records = [...paths, main].map(path => {
    const name = basename(path)
    if (names.has(name)) throw Error('Use distinct Veyra file names.')
    names.add(name)
    try {
      if (!lstatSync(path).isFile()) throw Error()
      return { location: realpathSync(path), name }
    } catch {
      throw Error('Attach existing regular .vey files directly, without symbolic links.')
    }
  })
  function project() {
    try {
      let room = 2097152 - 3 * (records.length - 1)
      const units = records.map(({ location, name }) => {
        if (realpathSync(location) !== location || !lstatSync(location).isFile()) throw Error()
        const fd = openSync(
          location,
          constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
        )
        try {
          const info = fstatSync(fd)
          if (!info.isFile() || info.size > room) throw Error()
          const buffer = Buffer.alloc(info.size + 1)
          let total = 0
          while (total < buffer.length) {
            const n = readSync(fd, buffer, total, buffer.length - total)
            if (!n) break
            total += n
          }
          if (total !== info.size || fstatSync(fd).mtimeMs !== info.mtimeMs) throw Error()
          const source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
            buffer.subarray(0, total),
          )
          room -= total
          if (room < 0) throw Error()
          return { name, source }
        } finally {
          closeSync(fd)
        }
      })
      const { name, source } = units.pop()
      return { source, file: name, dependencies: units }
    } catch {
      throw Error(
        'An attached .vey file is unavailable, changing, too large or invalid UTF-8. Recheck the launch arguments.',
      )
    }
  }
  project()
  return project
}
async function selfTest() {
  const original =
    'state score=0 pub fn add(n:int){ score += n } test "award"{ add(30) assert score == 30 }'
  const proposed = original.replace('+= n', '+= min(n, 20)').replace('== 30', '== 20')
  const review = await inspect('veyra_review', { original, proposed })
  const compare = await inspect('veyra_compare', {
    original,
    proposed,
    entry: 'add',
    inputs: [[10], [20], [30]],
  })
  if (
    review.ok ||
    review.phase !== 'original tests' ||
    compare.first?.index !== 3 ||
    compare.first?.before !== 60 ||
    compare.first?.after !== 50
  )
    throw Error('Veyra MCP self-test failed.')
  console.log(
    'Veyra ' +
      version +
      ' · caught a rewritten assertion and the first changed score at input 3 (60 versus 50).',
  )
}
try {
  if (!args.length || (args.length === 1 && args[0] === '--stdio'))
    await serve(process.stdin, process.stdout)
  else if (args.includes('--source'))
    await serve(process.stdin, process.stdout, {
      project: attachment(args),
      editOnly: args.includes('--edit'),
    })
  else if (args.length === 1 && args[0] === '--version') console.log(version)
  else if (args.length === 1 && args[0] === '--self-test') await selfTest()
  else if (args.length === 1 && args[0] === '--help')
    console.log(
      'veyra-mcp [--stdio [--source FILE.vey [--with DEP.vey] [--edit]] | --self-test | --version]',
    )
  else throw Error('Use veyra-mcp --help.')
} catch (error) {
  if (error.code !== 'EPIPE') {
    console.error('Veyra MCP stopped.', args.length === 0 ? '' : error.message)
    process.exitCode = 1
  }
}
