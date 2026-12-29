#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { readJSON } from './common.mjs'
import {
  targets,
  readProject,
  checkExport,
  checkSteam,
  doctor,
  plan,
  exportGame,
} from './index.mjs'

const help = `Veyra game exports

  ports doctor [--zig PATH]
  ports plan PROJECT [--target LIST] [--recording TAKE]
  ports build PROJECT --out NEW_DIRECTORY [--target LIST] [--zig PATH]
  ports check EXPORT_DIRECTORY
  ports steam-check EXPORT_DIRECTORY/steam

Choose a Studio folder, project JSON or replay file. The default target is web.
Targets are ${targets.join(', ')}.
Use desktop for this computer. Use all on a Mac with Zig to include every
target except Steam. Add --steam CONFIG.json for Steam staging.
--app-id com.example.game sets a stable mobile identifier.
--mobile-runtime native builds C11 mobile projects without a browser.
--mobile-runtime webview keeps the default offline player.
On macOS, --universal builds a sealed macOS 13 app for Apple silicon and Intel.
Include macos in the selected targets to use it with plan or build.
--size requests smaller native output. --json produces a machine-readable result.
`

const argv = process.argv.slice(2)
try {
  const {
    values: v,
    positionals: [cmd, path, ...other],
  } = parseArgs({
    args: argv,
    allowPositionals: true,
    strict: true,
    options: {
      target: { type: 'string', short: 't' },
      out: { type: 'string', short: 'o' },
      zig: { type: 'string' },
      cc: { type: 'string' },
      recording: { type: 'string' },
      steam: { type: 'string' },
      'app-id': { type: 'string' },
      'mobile-runtime': { type: 'string' },
      json: { type: 'boolean' },
      size: { type: 'boolean' },
      universal: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  })
  if (v.help || !cmd || cmd === 'help') console.log(help)
  else {
    if (other.length || (cmd === 'doctor' ? !!path : !path))
      throw Error('Check the command syntax with --help.')
    if (!['build', 'plan', 'doctor', 'check', 'steam-check'].includes(cmd))
      throw Error('Unknown command. Use --help.')
    if (v.universal && cmd !== 'plan' && cmd !== 'build')
      throw Error('Use --universal with plan or build and a macos target.')
    if (argv.filter(arg => arg === '--universal').length > 1)
      throw Error('Specify --universal only once.')
    const options = {
      ...v,
      recording: v.recording ? readJSON(v.recording) : undefined,
      applicationId: v['app-id'],
      mobileRuntime: v['mobile-runtime'],
      steam: v.steam ? readJSON(v.steam, 65536) : undefined,
    }
    const input = cmd === 'plan' || cmd === 'build' ? readProject(path, options.recording) : null
    if (input) options.recording = input.recording
    const result =
      cmd === 'doctor'
        ? doctor(options)
        : cmd === 'steam-check'
          ? checkSteam(path)
          : cmd === 'check'
            ? checkExport(path)
            : cmd === 'plan'
              ? plan(input.project, options)
              : exportGame(input.project, options)
    if (!v.json && cmd === 'build') {
      console.log(result.name + ' · ' + result.files.length + ' files')
      for (const item of result.artifacts) console.log(item.entry)
    } else console.log(JSON.stringify(result, null, v.json ? undefined : 2))
  }
} catch (error) {
  if (argv.includes('--json')) console.error(JSON.stringify({ ok: false, error: error.message }))
  else console.error(error.message)
  process.exitCode = 1
}
