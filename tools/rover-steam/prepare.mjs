#!/usr/bin/env node
// Guided local packaging. No credentials, publishing or SteamCMD commands.
import { createInterface } from 'node:readline/promises'
import { stdin, stdout } from 'node:process'
import { access, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { parseArgs } from 'node:util'
import { pathToFileURL } from 'node:url'
import path from 'node:path'
import { here, repo } from './stage.mjs'
import { options } from './build.mjs'
import policy from './policy.cjs'
const labels = [
  ['win32-x64', 'win', 'Windows'],
  ['linux-x64', 'linux', 'Linux'],
  ['darwin-universal', 'mac', 'macOS'],
]
const valid = value =>
  /^\d{1,10}$/.test(value) && String(Number(value)) === value && policy.validId(Number(value))
export async function identifiers(ask) {
  const app = (await ask('AppID Rover Rally из Steamworks → ')).trim()
  if (!valid(app))
    throw Error('Нужен публичный AppID игры. Без регистрации можно использовать архив Preview.')
  const flags = ['--app-id=' + app]
  const names = []
  const taken = new Set()
  for (const [target, key, os] of labels) {
    const input = (await ask('Depot ID для ' + os + ' (Enter, чтобы пропустить) → ')).trim()
    if (!input) continue
    if (!valid(input) || taken.has(input))
      throw Error('Проверь Depot ID для ' + os + '. Для каждой платформы нужен свой номер.')
    taken.add(input)
    flags.push('--' + key + '-depot=' + input)
    names.push(target)
  }
  if (!names.length) throw Error('Выбери хотя бы одну платформу.')
  return { app, flags, names }
}
export function steps(ids, site, out) {
  const vdf = ['vdf', ...ids.flags, '--out=' + out]
  const safe = options(vdf)
  if (!site || !path.isAbsolute(site) || !path.isAbsolute(out) || safe.appId !== Number(ids.app))
    throw Error('Проверь пути и AppID.')
  return {
    builds: Object.keys(safe.depots).map(t => [
      'release',
      '--target=' + t,
      '--app-id=' + safe.appId,
      '--from=' + site,
      '--out=' + out,
    ]),
    preview: vdf,
    upload: [...vdf, '--emit-upload'],
  }
}
const run = args =>
  execFileSync(process.execPath, [path.join(here, 'build.mjs'), ...args], {
    cwd: repo,
    stdio: 'inherit',
  })
async function main() {
  const args = parseArgs({
    options: { from: { type: 'string' }, manifests: { type: 'string' } },
  }).values
  if (args.manifests) {
    const out = path.resolve(args.manifests)
    const loaded = JSON.parse(await readFile(path.join(out, 'depots.json'), 'utf8'))
    const { preview, upload } = steps(loaded, repo, out)
    for (const command of [preview, upload]) {
      const dir = command === preview ? 'preview-scripts' : 'upload-scripts'
      try {
        await access(path.join(out, 'steam', dir, 'app_build_' + loaded.app + '.vdf'))
      } catch {
        run(command)
      }
    }
    console.log(
      'Локальные VDF готовы. Проверка SteamPipe использует preview-scripts. Файлы не отправлялись.',
    )
    console.log(path.join(out, 'steam'))
    return
  }
  const site = path.resolve(args.from || process.env.VEYRA_SITE || '')
  try {
    await access(path.join(site, 'rover', 'index.html'))
  } catch {
    throw Error('Укажи --from=/путь/к/исходной/версии/сайта с rover/index.html.')
  }
  console.log(
    'Локальная сборка для Steam. Понадобятся только публичные номера приложения и хранилищ. Пароль и ключи сюда вводить нельзя.',
  )
  const io = createInterface({ input: stdin, output: stdout })
  let ids
  try {
    ids = await identifiers(s => io.question(s))
  } finally {
    io.close()
  }
  const root = path.join(repo, '.tmp', 'rover-steam')
  await mkdir(root, { recursive: true })
  const out = await mkdtemp(path.join(root, 'release-' + ids.app + '-'))
  await writeFile(path.join(out, 'depots.json'), JSON.stringify(ids, null, 2))
  const { builds } = steps(ids, site, out)
  for (const cmd of builds) run(cmd)
  console.log('Готово. Файлы лежат в ' + path.join(out, 'steam', 'content'))
  if (ids.names.includes('darwin-universal'))
    console.log('До создания VDF подпиши и нотарифицируй приложение Mac.')
  console.log('Для подготовки двух комплектов VDF после подписания выполни следующую команду.')
  console.log('node tools/rover-steam/prepare.mjs --manifests=' + JSON.stringify(out))
}
if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url)
  main().catch(e => {
    console.error(e.message)
    process.exitCode = 1
  })
