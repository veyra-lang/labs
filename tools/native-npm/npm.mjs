import { execFile } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'

const execute = promisify(execFile)

// Keep npm's project, user and system configuration out of the release test.
export function isolatedNpm(home, registry = 'http://127.0.0.1:1/') {
  mkdirSync(home, { recursive: true })
  const user = join(home, 'user.npmrc')
  const global = join(home, 'global.npmrc')
  writeFileSync(user, '')
  writeFileSync(global, '')
  return async (cwd, ...args) => {
    const { stdout } = await execute(
      'npm',
      [
        '--userconfig=' + user,
        '--globalconfig=' + global,
        '--cache=' + join(home, 'cache'),
        '--registry=' + registry,
        '--no-update-notifier',
        '--no-audit',
        '--no-fund',
        '--fetch-retries=0',
        '--logs-max=0',
        ...args,
      ],
      { cwd, env: { HOME: home, PATH: process.env.PATH }, timeout: 90000 },
    )
    return stdout.trim()
  }
}
