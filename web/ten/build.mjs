import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { compile, instantiate } from '../../src/index.mjs'
import { review } from '../../src/review.mjs'
import { text, bundle } from '../../tools/build.mjs'
import { protect } from '../../tools/policy.mjs'
import { code, file, html, page } from '../site/base.mjs'
import { displaySource } from '../../tools/style.mjs'
import { topics } from './catalog.mjs'

const source = name => text('examples/ten/' + name + '.vey')
export const tenSamples = () =>
  topics.map(t => ({
    id: 'ten-' + t.key,
    name: 'In practice · ' + t.en[0],
    description: t.en[1] + ' ' + t.en[3],
    source: source(t.key),
  }))

function binary(program, key) {
  const artifact = compile(program, { file: key + '.vey', tests: true })
  assert.equal(artifact.engine, 'veyrac')
  return artifact
}

const bytes = artifact => Buffer.from(artifact.bytes).toString('base64')
const two = n => String(n + 1).padStart(2, '0')
const snippets = {
  lamps: 'flow frame(dt: real = 16ms, gain: real = 2.0) {\n    slide(dt)\n    light(gain)\n}',
  flight:
    'sense(step.before, step.wind, step.button)\n            Wing.target[0] = step.change\n            Wing.train(0.026, momentum: 0.25)',
  damping:
    'view "The wave over time" = heatmap(history, 48, 40)\nview "Largest displacement" = plot(peak)',
  quarry: 'Quarry.ball(15, 7, 15, r, Quarry.air)',
  arch: 'Reef.tunnel(23.0, 10.0, 0.0, 23.0, 10.0, 31.0, r)',
  samples: 'test "a byte is always in range" for value in samples(512, seed: 37)',
  wire: 'accepted = Move.unpack(next - clamp(missing, 0, next))',
  tickets: 'assert total(4) == 72',
  jump: 'let won = clears(press, release)\n            results[row * 9 + col] = real(won)',
  replay: 'assert main(true) == 0',
}

const hardware = `import { load, prepareFlow } from '@veyra-lang/veyra'

const source = await fetch('./lamps.vey').then(r => r.text())
const vm = load(source)
vm.call('reset')
const work = await prepareFlow(vm, 'frame', {
  backend: 'workers',
  workers: 3,
})
try {
  await work.run()
  console.log(vm.arrays['lamp.brightness'][65_538])
} finally {
  work.dispose()
}`

export async function buildTen() {
  const data = {}
  for (const item of topics) {
    const program = source(item.key)
    assert.equal(displaySource(program, item.key), program)
    assert.ok(program.includes(snippets[item.key]), 'Excerpt in ' + item.key)
    const a = binary(program, item.key)
    for (const t of a.manifest.tests) instantiate(a).call(t.name)
    const v = instantiate(a).call('main')
    assert.ok(Math.abs(v - item.test) < 1e-6, item.key + ' produced ' + v)
    data[item.key] = { binary: bytes(a), variants: item.variants }
    file('ten/' + item.key + '.vey', program)
  }
  const original = source('tickets')
  const proposal = source('tickets-wrong')
  const result = review(original, proposal)
  assert.equal(result.phase, 'original tests')
  assert.equal(result.ok, false)
  const guard =
    proposal.slice(0, proposal.indexOf('test "four tickets"')) +
    original.slice(original.indexOf('test "four tickets"'))
  data.tickets.changed = bytes(binary(proposal, 'tickets-wrong'))
  data.tickets.preserved = bytes(binary(guard, 'preserved'))
  file('ten/tickets-wrong.vey', proposal)
  const script = await bundle('web/ten/client.mjs', { __TEN__: JSON.stringify(data) })
  const title = 'Ten programs to try'
  const description =
    'Run a complete program, change one condition and check the result. Every example includes its tests.'
  const list = topics
    .map(
      (entry, i) =>
        `<a href="#${entry.key}" data-link="${entry.key}"><span>${two(i)}</span>${html(entry.en[0])}</a>`,
    )
    .join('')
  const index = topics
    .map((entry, i) => `<option value="${entry.key}">${two(i)} · ${html(entry.en[0])}</option>`)
    .join('')
  const section = (entry, i) => {
    const { key } = entry
    const [, q, b, p, limit, a, c, action] = entry.en
    const path = key + '.vey'
    const codeBlock = name =>
      code(source(name), name + '.vey', `<a download href="${name}.vey">${'Save .vey'}</a>`)
    const target = entry.go
    const simplified = snippets[key].replaceAll('\n            ', '\n')
    const before = topics[(i + 9) % 10],
      after = topics[(i + 1) % 10]
    return `<article id="${key}" class="ten-program" data-key="${key}" ${i ? 'hidden' : ''}>
        <div class="ten-start"><p class="ten-context">${two(i)} / 10 · ${i < 7 ? 'Language and compiler' : 'Tools and workflow'}</p><button class="text-link" type="button" data-entire>${'Full program'} · ${path}</button></div>
        <h2 tabindex="-1">${html(q)}</h2>
        <p class="ten-lede">${html(b)}</p>
        <pre class="ten-line"><code>${html(simplified)}</code></pre>
        <div class="ten-controls">
          <button type="button" data-option="0" aria-pressed="true">${html(a)}</button>
          <button type="button" data-option="1" aria-pressed="false">${html(c)}</button>
          ${key === 'lamps' ? '<button type="button" data-option="2" aria-pressed="false">WebGPU</button>' : ''}
        </div>
        <figure class="ten-chart">
          <div class="ten-art"></div>
          <figcaption class="ten-results" aria-live="polite"></figcaption>
        </figure>
        <div class="ten-explain">
          <div><h3>${'Check the result'}</h3><p>${html(p)}</p></div>
          <div><h3>${'What it covers'}</h3><p>${html(limit)}</p></div>
        </div>
        <div class="ten-actions"><a class="text-link" href="../${target}">${html(action)}</a><a class="text-link" href="../lab/index.html#ten-${key}">${'Edit in Playground'}</a></div>
        <h3 class="ten-file" tabindex="-1">${'Complete program and tests'}</h3>
        <pre class="ten-command"><code>veyra run ${path}
veyra test ${path}</code></pre>
        ${codeBlock(key)}
        ${key === 'lamps' ? '<h3 class="ten-file">' + 'Browser host for three workers' + '</h3>' + code(hardware, 'JavaScript · ' + 'browser host') : ''}
        ${key === 'tickets' ? '<h3 class="ten-file">' + 'Proposed change with the wrong answer' + '</h3>' + codeBlock('tickets-wrong') + '<p>' + 'From a Veyra Labs checkout, compare the two files.' + '</p><pre class="ten-command"><code>node src/cli.mjs review examples/ten/tickets.vey examples/ten/tickets-wrong.vey</code></pre>' : ''}
        <nav class="ten-turn"><a href="#${before.key}">${'Previous'} · ${html(before.en[0])}</a><a href="#${after.key}">${'Next'} · ${html(after.en[0])}</a></nav>
      </article>`
  }
  const body = `<div class="frame ten">
      <div class="ten-intro"><h1>${title}</h1></div>
      <p class="ten-summary">${description}</p>
      <div class="ten-layout">
        <nav aria-label="${'Choose a program'}" class="ten-nav">${list}</nav>
        <label class="ten-picker">${'Program'}<select id="ten-select">${index}</select></label>
        <div class="ten-chapter">${topics.map(section).join('')}</div>
      </div>
    </div>`
  const path = 'ten/index.html'
  page(path, {
    title,
    description,
    active: 'Guide',
    body,
    styles: text('web/ten/style.css'),
    js: script,
    cls: 'ten-page',
  })
  // Retain bookmarks to the earlier companion page, including its selected demo.
  file(
    'ten/ru.html',
    protect(
      '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Ten programs to try</title><link rel="canonical" href="https://veyra-lang.github.io/veyra/ten/"><meta name="robots" content="noindex"><script src="moved.js" defer></script></head><body><main><a href="./">Open Ten programs to try</a></main></body></html>',
    ),
  )
  file('ten/moved.js', "location.replace('./'+location.search+location.hash)\n")
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await buildTen()
