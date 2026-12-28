import { cpus, arch, platform, release } from 'node:os'
import { fileURLToPath } from 'node:url'
import { join, resolve } from 'node:path'
import { mkdirSync, mkdtempSync, writeFileSync, renameSync, rmSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { compilerSources, description, digest } from './cases.mjs'
import { measureBuilds } from './measure.mjs'
import { measureEdits } from './live.mjs'
import { verifyTools } from './versions.mjs'
import { counts, implementationHash, implementationFiles, verifyBuilder } from './verify.mjs'

process.chdir(fileURLToPath(new URL('../../', import.meta.url)))
const quick = process.argv.includes('--quick')
if (process.argv.length > (quick ? 3 : 2)) throw Error('Use node bench/builder/run.mjs [--quick]')
const tools = verifyTools()
const corpus = await compilerSources()
const snapshot = implementationFiles()
const inputs = Object.fromEntries(
  Object.entries(corpus).map(([name, value]) => [name, digest(value)]),
)
mkdirSync('.tmp', { recursive: true })
const root = mkdtempSync(resolve('.tmp/builder-trial-'))
let browser
try {
  browser = await chromium.launch({ headless: true })
  const report = {
    schema: 'veyra-build/1',
    started: new Date().toISOString(),
    machine: {
      cpu: cpus()[0]?.model,
      arch: arch(),
      platform: platform(),
      release: release(),
      node: process.version,
      browser: browser.version(),
    },
    tools,
    implementation: implementationHash(snapshot),
    implementationFiles: snapshot,
    inputs,
    projects: description(corpus),
    rounds: quick ? 1 : 6,
    editRounds: quick ? 4 : 24,
    method: {
      production:
        'An HTML page and an ES module for the browser. Shared ES2022-compatible JavaScript inputs, no minification or source maps. Vite and Veyra Build handle HTML. The other four adapters replace the entry URL in the same HTML template.',
      cold: 'New Node process through successful exit. Includes tool imports, production build and file writes. Package installation and input generation excluded.',
      prime:
        'Separate persistent Node process for each tool and round. A first verified call warms the process. This call is recorded and excluded from charts.',
      warm: 'Unchanged inputs in a primed process. Fresh one-shot production API calls including file writes. Output directory cleared between builds.',
      edit: 'One dependency changes before the clock. Each round uses a new value. The same primed process performs a fresh production build.',
      context:
        'Separate retained-context series for Veyra Build and direct esbuild. No one-shot results are pooled with these calls.',
      live: 'Two loopback servers with default file watching. A priming update precedes alternating measured edits. Wall time from writing rule.js through a browser callback after the DOM update. Every edit targets a visible browser page. Rapid edits follow the previous acknowledgement. Paced edits add 250 ms before each timed save. Page identity, text and click count verified. Excludes screen paint.',
      validation:
        'Every emitted page, including every prime, loads in Chromium at a new loopback URL. The proof array and rendered text must both equal the independent expected values. Verification is outside the build timer.',
    },
  }
  report.builds = await measureBuilds(browser, root, corpus, report.rounds)
  console.log('Checking live edits')
  report.live = await measureEdits(browser, root, report.editRounds)
  report.finished = new Date().toISOString()
  report.counts = counts(report)
  verifyBuilder(report, { quick })
  const file = quick ? '.tmp/builder-smoke.json' : 'results/builder.json'
  const stage = join(root, 'report.json')
  writeFileSync(stage, JSON.stringify(report, null, 2) + '\n')
  renameSync(stage, file)
  console.log(file, report.counts)
} finally {
  await browser?.close()
  rmSync(root, { recursive: true, force: true })
}
