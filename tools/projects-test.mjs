import { unzipSync } from 'fflate'
import {
  readFileSync as read,
  writeFileSync as write,
  mkdirSync,
  mkdtempSync,
  rmSync,
  existsSync,
} from 'node:fs'
import { join, basename, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { chromium, webkit } from 'playwright-core'
import assert from 'node:assert/strict'
import { createInterface } from 'node:readline'
import { createHash } from 'node:crypto'

const args = process.argv.slice(2)
const ids = args.filter(s => !s.startsWith('--'))
const records = JSON.parse(read('docs/projects/list.json', 'utf8'))
const engine = args.includes('--webkit') ? webkit : chromium
const browser = args.includes('--browser')
  ? await engine.launch({
      headless: true,
      ...(engine === chromium && process.platform === 'darwin' && !args.includes('--cpu')
        ? { channel: 'chromium', args: ['--use-angle=metal'] }
        : {}),
    })
  : null
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const issues = []
let count = 0
async function serve(dir, info) {
  const child = spawn(process.execPath, ['tools/serve.mjs', '0'], {
    cwd: dir,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const lines = createInterface({ input: child.stdout })
  let page
  try {
    const [url] = await once(lines, 'line', { signal: AbortSignal.timeout(10000) })
    assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\/$/)
    const head = await fetch(url + info.entry)
    assert.equal(head.status, 200)
    assert.equal(
      digest(new Uint8Array(await head.arrayBuffer())),
      digest(read(join(dir, 'docs', info.entry))),
    )
    if (!browser) return
    page = await browser.newPage({ viewport: { width: 980, height: 740 } })
    const errors = []
    page.on('pageerror', e => errors.push(String(e)))
    await page.route('**/*', route => {
      const u = route.request().url()
      if (u.startsWith(url) || u.startsWith('blob:') || u.startsWith('data:'))
        return route.continue()
      errors.push(u.split('?')[0])
      return route.abort()
    })
    await page.goto(url + info.entry)
    await page
      .locator(info.id === 'relay' ? '#help' : info.id === 'workshop' ? '#tool-picker' : '#code')
      .waitFor({ state: 'attached', timeout: 8000 })
    if (info.id === 'play') {
      await page.locator('#loading').waitFor({ state: 'hidden', timeout: 18000 })
      await page.locator('#code').click()
      await page.locator('#lab').waitFor({ state: 'visible' })
      assert.equal(await page.locator('#source').count(), 1)
    }
    if (info.id !== 'relay' && info.id !== 'workshop' && info.id !== 'play') {
      await page.locator('body[data-ready=true]').waitFor({ timeout: 15000 })
      await page.locator('#code').click({ timeout: 8000 })
      await page.locator('#key-lines').waitFor()
      assert.equal(await page.locator('#program').isVisible(), false)
      assert.equal(await page.locator('#program .src-line').count(), 0)
      await page.locator('#show-file').click()
      await page.locator('#program').waitFor({ state: 'visible', timeout: 8000 })
      const reference = read(join(dir, 'gallery', info.id, 'sim.vey'), 'utf8').trimEnd()
      const lines = await page.locator('#program code').allTextContents()
      assert.equal(lines.join('\n').trimEnd(), reference)
      const href = await page.locator('#saveProject').getAttribute('href')
      assert.equal(href, 'https://veyra-lang.github.io/veyra/projects/' + info.id + '.zip')
    }
    if (info.id === 'link') {
      await page.goto(url)
      await page.getByRole('link', { name: 'The missing reply' }).click()
      await page.locator('#example-loss').click()
      await page.locator('#retry').click()
      await page.locator('#skip').click()
      await page.locator('#check-trace').click()
      const back = await page.getByRole('link', { name: 'Transport lab' }).getAttribute('href')
      const expected = new URL(info.entry, url)
      assert.equal(new URL(back, page.url()).href, expected.href)
      await page.getByRole('link', { name: 'Five bytes per player' }).click()
      await page.waitForFunction(() => document.getElementById('xBytes')?.textContent === 'EC FF')
      await page.locator('[name=players]').selectOption('4096')
      await page.waitForFunction(() =>
        document.getElementById('payload')?.textContent.includes('20,480 B out'),
      )
      await page.getByRole('link', { name: 'Try a delayed packet' }).click()
      assert.equal(page.url(), url + 'network/index.html')
      await page.goto(expected.href)
      assert.equal(await page.locator('html').getAttribute('lang'), 'en')
    }
    await page.waitForTimeout(110)
    assert.deepEqual(errors, [])
  } finally {
    await page?.close()
    lines.close()
    if (child.exitCode === null && child.signalCode === null) child.kill()
  }
}
try {
  for (const [id, info] of Object.entries(records)) {
    if (ids.length && !ids.includes(id)) continue
    const base = mkdtempSync(join(tmpdir(), 'veyra-project-'))
    let stage = 'archive'
    try {
      const raw = read('docs/projects/' + id + '.zip')
      const files = unzipSync(raw)
      assert.equal(raw.length, info.bytes)
      assert.deepEqual(Object.keys(files).sort(), info.files)
      for (const path of info.files) {
        assert.match(path, /^[a-zA-Z0-9._/-]+$/)
        assert.ok(!path.split('/').some(v => !v || v.startsWith('.') || v === 'node_modules'))
        const out = join(base, path)
        mkdirSync(dirname(out), { recursive: true })
        write(out, files[path])
      }
      for (const file of info.sources) {
        assert.equal(digest(read(join(base, file.path))), digest(read(file.path)), file.path)
      }
      const run = (cmd, list) =>
        execFileSync(cmd, list, { cwd: base, encoding: 'utf8', timeout: 110000, stdio: 'pipe' })
      stage = 'test before install'
      run(process.execPath, ['project.mjs', 'test'])
      stage = 'compare with original modules'
      const instructions = read(join(base, 'README.md'), 'utf8')
      assert.ok(instructions.includes('npm run review'))
      const report = JSON.parse(run(process.execPath, ['project.mjs', 'review', '--json']))
      const properties = JSON.parse(read(join(base, 'project.json'), 'utf8'))
      assert.equal(report.reports.length, properties.inputs.length)
      for (const row of report.reports) assert.equal(row.ok, true)
      const list = run(process.execPath, ['project.mjs', 'review', '--list']).trim().split('\n')
      assert.equal(list.length, properties.inputs.length)
      for (const [i, names] of properties.inputs.entries()) {
        assert.equal(list[i], i + 1 + ' ' + names.join(' + '))
        const reference = read(join(base, properties.references[i]), 'utf8')
        assert.equal(reference, names.map(name => read(join(base, name), 'utf8')).join('\n'))
      }
      stage = 'standalone compiler before install'
      write(join(base, 'verify.vey'), 'pub fn main(n: int = 14) -> int = n * 3\n')
      const built = JSON.parse(
        run(process.execPath, ['src/cli.mjs', 'build', 'verify.vey', '--fast', '--json']),
      )
      assert.equal(built.compiler, 'veyrac')
      assert.equal(run(process.execPath, ['src/cli.mjs', 'run', 'verify.wasm']).trim(), '42')
      if (!args.includes('--quick')) {
        stage = 'fresh npm install'
        run(process.platform === 'win32' ? 'npm.cmd' : 'npm', [
          'install',
          '--registry=https://registry.npmjs.org/',
          '--ignore-scripts',
          '--no-fund',
          '--no-audit',
          '--offline',
        ])
        stage = 'rebuild'
        rmSync(join(base, 'docs', info.entry))
        if (info.id === 'link') {
          rmSync(join(base, 'docs/network/index.html'))
          rmSync(join(base, 'docs/network/positions/snapshot.wasm'))
          rmSync(join(base, 'docs/network/positions/index.html'))
        }
        // Recreate renderer code from the bundled Veyra programs so that a
        // cached binary cannot conceal a missing generator or source file.
        const kernels = properties.renderer
          ? ['space', 'quality', 'shapes'].map(
              name => 'packages/engine/render/' + name + '-bytes.mjs',
            )
          : []
        for (const name of kernels) rmSync(join(base, name))
        run(process.execPath, ['project.mjs', 'build'])
        for (const name of kernels)
          assert.equal(digest(read(join(base, name))), digest(files[name]), name)
        assert.ok(existsSync(join(base, 'docs', info.entry)))
        stage = 'serve and run'
        await serve(base, info)
      }
      console.log(id, info.files.length, 'files checked')
      count++
    } catch (error) {
      const reason = String(error.stderr || error.message)
        .replaceAll(base, '<project>')
        .slice(0, 700)
      issues.push({ id, stage, reason })
      console.log('FAILED', id, stage, reason)
    } finally {
      rmSync(base, { recursive: true, force: true })
    }
  }
} finally {
  await browser?.close()
}
console.log(count, 'projects verified,', issues.length, 'failures')
if (issues.length || !count) process.exitCode = 1
