import { chromium, webkit } from 'playwright-core'
import { spawn, execFileSync } from 'node:child_process'
import { createInterface } from 'node:readline'
import {
  mkdtempSync,
  rmSync,
  readFileSync as read,
  writeFileSync as write,
  mkdirSync,
} from 'node:fs'
import { once } from 'node:events'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { create } from '../src/create.mjs'
import { load } from '../src/index.mjs'

const root = mkdtempSync(join(tmpdir(), 'veyra-test-new-'))
const issues = []
mkdirSync('.tmp/starter', { recursive: true })
const run = (file, args, dir) =>
  execFileSync(file, args, { cwd: dir, encoding: 'utf8', timeout: 120000, stdio: 'pipe' })
try {
  for (const name of ['game', 'service', 'model', 'voxel', 'kiln', 'last-snow', 'pantry']) {
    let spec
    const target = join(root, name)
    create([target, '--template', name], info => (spec = info))
    const source = read(join(target, 'main.vey'), 'utf8')
    const cfg = JSON.parse(read(join(target, 'project.json'), 'utf8'))
    const max = load(source).call('main', cfg.max)
    if (process.argv.includes('--install')) {
      const manifest = JSON.parse(read('dist/npm/manifest.json'))
      const pkg = resolve('dist/npm', manifest.find(v => v.name === '@veyra-lang/veyra').archive)
      const projectGuide = read(join(target, 'README.md'), 'utf8')
      const file = manifest.find(v => v.name === '@veyra-lang/veyra').archive
      assert.ok(
        projectGuide.includes(
          'npm install --save-dev https://veyra-lang.github.io/veyra/downloads/' + file,
        ),
      )
      run(
        'npm',
        [
          'install',
          '--save-dev',
          '--offline',
          '--registry=https://registry.npmjs.org/',
          '--ignore-scripts',
          '--no-fund',
          '--no-audit',
          pkg,
        ],
        target,
      )
      const wasm = read(join(target, 'app.wasm'))
      for (const script of ['test', 'review', 'build']) run('npm', ['run', script], target)
      assert.deepEqual(read(join(target, 'app.wasm')), wasm)
      if (name === 'game') {
        for (const incorrect of [
          'pub fn main(t:int=0)->int=1',
          source.replace('hits += 1', 'hits += 2'),
        ]) {
          write(join(target, 'main.vey'), incorrect)
          assert.throws(
            () => run('npm', ['run', 'build'], target),
            err => /previous app.wasm is unchanged/.test(err.stderr),
          )
          assert.deepEqual(read(join(target, 'app.wasm')), wasm)
        }
        write(join(target, 'main.vey'), source)
      }
    }
    const child = spawn(process.execPath, ['server.mjs', '0'], {
      cwd: target,
      stdio: ['ignore', 'pipe', 'inherit'],
    })
    const lines = createInterface({ input: child.stdout })
    try {
      const [url] = await once(lines, 'line', { signal: AbortSignal.timeout(6000) })
      const endpoint = url + 'api/run?value='
      assert.deepEqual(await (await fetch(endpoint + spec.input)).json(), {
        input: spec.input,
        result: spec.result,
      })
      assert.equal((await fetch(endpoint + cfg.max)).status, 200)
      for (const x of ['', '9.0', 'NaN', '0&value=2', String(cfg.max + 1)])
        assert.equal((await fetch(endpoint + x)).status, 400)
      assert.equal((await fetch(url + 'main.vey')).status, 404)
      assert.equal((await fetch(url + 'index.html', { method: 'PUT' })).status, 405)
      for (const engine of [chromium, webkit]) {
        const mobile = engine === webkit
        const browser = await engine.launch({ headless: true })
        try {
          const page = await browser.newPage({
            viewport: { width: mobile ? 390 : 1080, height: mobile ? 844 : 800 },
            hasTouch: mobile,
            isMobile: mobile,
          })
          page.setDefaultTimeout(7500)
          page.on('pageerror', err => issues.push([name, engine.name(), err.message]))
          await page.goto(url)
          await page.locator('#title').getByText(cfg.name).count()
          await page.waitForFunction(() => document.getElementById('answer').textContent !== '')
          const answer = () => page.locator('#answer').textContent()
          await page.screenshot({ path: '.tmp/starter/' + engine.name() + '-' + name + '.png' })
          assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
          if (name === 'game') {
            if (mobile) await page.locator('#play').tap()
            else await page.locator('#play').click()
            await page.keyboard.down('Space')
            await page.waitForTimeout(560)
            if (mobile) await page.keyboard.up('Space')
            await page.waitForFunction(
              () => document.getElementById('play').textContent === 'Fly again',
              null,
              { timeout: 21000 },
            )
            assert.match(await answer(), /^[0-6] \/ 6$/)
            if (!mobile) {
              // A held Space continues sending keydowns on real keyboards.
              // Only releasing it and pressing again can start another run.
              const note = await page.locator('#note').textContent()
              assert.match(note, /of 6 rings/)
              for (let i = 0; i < 5; i++) await page.keyboard.down('Space')
              assert.equal(await page.locator('#play').textContent(), 'Fly again')
              assert.equal(await page.locator('#note').textContent(), note)
              await page.keyboard.up('Space')
              await page.keyboard.press('Space')
              assert.equal(await page.locator('#play').textContent(), 'In flight')
            }
          } else {
            assert.equal(await answer(), String(+spec.result.toPrecision(7)))
            await page.locator('#control').press('End')
            assert.equal(await answer(), String(+max.toPrecision(7)))
            await page.locator('#note').filter({ hasText: 'agree' }).waitFor()
            if (name === 'voxel') {
              const box = await page.locator('#scene').boundingBox()
              if (mobile)
                await page.touchscreen.tap(box.x + box.width * 0.5, box.y + box.height * 0.47)
              else await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.47)
              assert.equal(await answer(), String(max - 1))
            }
          }
        } finally {
          await browser.close()
        }
      }
      console.log(name, '· HTTP, browser and local compiler outputs match')
    } finally {
      lines.close()
      child.kill()
    }
  }
  assert.deepEqual(issues, [])
} finally {
  rmSync(root, { recursive: true, force: true })
}
