import { compile } from '../../src/index.mjs'
import { fileURLToPath } from 'node:url'
import { guideListings } from './listings.mjs'
import { Marked, Renderer } from 'marked'
import { chapters } from './catalog.mjs'
import { demos, demoWindow, launchers } from './demos.mjs'
import { page, html, code, slug, repo, file, url } from '../site/base.mjs'
import { bundle, text } from '../../tools/build.mjs'
import { guide } from '../../src/guide.mjs'
import { copyFileSync as copy } from 'node:fs'

const names = new Set(chapters.map(c => c[0]))
function render(id) {
  const renderer = new Renderer(),
    toc = []
  const raw = text('manual/' + id + '.md')
  const md = raw
    .replace(/\]\(([a-z-]+)\.md([#\w-]*)\)/g, (_, name, fragment) => {
      if (!names.has(name)) throw Error('Missing guide ' + name)
      return '](' + name + '.html' + fragment + ')'
    })
    .replaceAll('](' + url, '](../')
    .replace(
      /\]\(\.\.\/([^#)]*\/)(#[^)]*)?\)/g,
      (_, base, frag) => '](../' + base + 'index.html' + (frag || '') + ')',
    )
    .replaceAll('](../#', '](../index.html#')
  renderer.heading = function ({ text, tokens, depth }) {
    const tag = slug(text),
      content = this.parser.parseInline(tokens)
    if (depth === 2) toc.push([tag, text])
    return `<h${depth} id="${tag}">${content}</h${depth}>`
  }
  renderer.table = function (token) {
    return (
      '<div class="wide-table" tabindex="0">' +
      Renderer.prototype.table.call(this, token) +
      '</div>'
    )
  }
  renderer.code = guideListings(id)
  let content = new Marked({ renderer, gfm: true }).parse(md)
  if (id === 'volume') {
    content = content.replace('</p>', () => '</p>' + text('web/guide/arch.html'))
    toc.unshift(['sculpt', 'Try the sculpture'])
  }
  if (id === 'offsets') {
    if (!raw.includes(text('examples/offsets.vey').trim()))
      throw Error('Synchronize the sensor listing with examples/offsets.vey.')
    content = content.replace('</p>', () => '</p>' + text('web/guide/offsets.html'))
    toc.unshift(['detector', 'Try the detector'])
  }
  if (demos[id]) content = content.replace('</h1>', () => '</h1>' + launchers(id, html))
  return { content, toc, raw }
}
export async function buildGuide() {
  const pages = chapters.map(([id, title, category, summary]) => ({
    id,
    title,
    category,
    summary,
    ...render(id),
  }))
  const search = []
  for (const { id, title, raw } of pages) {
    for (const s of raw.split(/^## /m)) {
      const [heading, ...paragraphs] = s.trim().split('\n')
      const section = heading.startsWith('# ') ? heading.slice(2) : heading
      const href = id + '.html' + (heading.startsWith('# ') ? '' : '#' + slug(heading))
      search.push({ title, section, text: paragraphs.join(' ').replace(/\s+/g, ' '), href })
    }
  }
  file('guide/offsets.js', await bundle('web/guide/offsets.mjs'))
  file('guide/measure-offsets.js', await bundle('web/guide/offsets-worker.mjs'))
  file(
    'guide/programs/offsets/scalar.wasm',
    compile([{ name: 'offsets.vey', source: text('examples/offsets.vey') }], { simd: false }).bytes,
  )
  file('guide/arch.js', await bundle('web/guide/arch.mjs'))
  file('guide/arch-notices.txt', text('node_modules/three/LICENSE'))
  file('guide/run.js', await bundle('web/guide/run.mjs'))
  file('guide/open-demo.js', await bundle('web/guide/open-demo.mjs'))
  file(
    'guide/search.js',
    await bundle('web/guide/client.mjs', { __SEARCH__: JSON.stringify(search) }),
  )
  for (const [i, { id, title, category, summary, content, toc }] of pages.entries()) {
    const prev = pages[i - 1],
      next = pages[i + 1]
    const links = pages
      .map(
        (c, j) =>
          (c.category !== pages[j - 1]?.category ? `<h2>${c.category}</h2>` : '') +
          `<a href="${c.id}.html" ${c.id === id ? 'aria-current="page"' : ''}>${html(c.title)}</a>`,
      )
      .join('')
    const body = `<div class="frame book">
      <aside class="side" id="sidebar"><div class="searchbar"><input id="search-docs" type="search" aria-label="Search the guide" placeholder="Search the guide   /" maxlength="160" autocomplete="off"><button type="button" id="open-docs" aria-controls="directory" aria-expanded="false">Chapters</button></div>
        <div class="directory" id="directory"><nav id="matches" aria-label="Search results" aria-live="polite"></nav>
          <nav id="chapters" aria-label="Chapters">${links}</nav></div></aside>
      <article class="prose">${content}
        <nav class="paging" aria-label="Continue reading">
          ${prev ? `<a href="${prev.id}.html"><small>Previous</small>${prev.title}</a>` : ''}
          ${next ? `<a href="${next.id}.html"><small>Next</small>${next.title}</a>` : ''}
        </nav>
      </article>
      <aside class="onpage"><h2>On this page</h2><nav aria-label="Sections">${toc.map(([k, label]) => `<a href="#${k}">${html(label)}</a>`).join('')}</nav>
        ${demos[id]?.map(([title, path]) => `<a href="../${html(path)}" class="try-chapter" data-guide-demo aria-haspopup="dialog">${html(title)}</a>`).join('') || ''}
        <a class="edit" href="${repo}/blob/main/manual/${id}.md">Read Markdown</a></aside>
      </div>${demos[id] ? demoWindow : ''}`
    page('guide/' + id + '.html', {
      title: title + ' · Guide',
      active: 'Guide',
      body,
      description: summary,
      localFrames: !!demos[id],
      styles:
        text('web/guide/style.css') +
        text('web/runs/style.css') +
        (demos[id] ? text('web/guide/demos.css') : '') +
        (id === 'offsets' ? text('web/guide/offsets.css') : '') +
        (id === 'volume' ? text('web/guide/arch.css') : ''),
      head:
        '<script defer src="search.js"></script><script defer src="run.js"></script>' +
        (demos[id] ? '<script defer src="open-demo.js"></script>' : '') +
        (id === 'offsets' ? '<script defer src="offsets.js"></script>' : '') +
        (id === 'volume' ? '<script defer src="arch.js"></script>' : ''),
    })
  }
  const notice = `Veyra 0.2.0 is an AI-native programming language for games, numerical kernels and local models. Use veyra check --json to inspect diagnostics and declared memory before running a program. The MITNC-1.0 licence includes a NO CLAUDE exclusion. Review ${url}LICENSE.txt before use.`
  file(
    'llms.txt',
    `# Veyra

> ${notice}

## Learn the language

- [Short primer](${url}primer.txt): Independent programs from the offline CLI.
- [Complete manual](${url}llms-full.txt): All chapters in one file.

## Chapters

${pages.map(p => `- [${p.title}](${url}guide/${p.id}.html): ${p.summary}`).join('\n')}

## Examples and results

- [Language source](https://github.com/veyra-lang/veyra) contains the native compiler and standard library.\n- [Veyra Labs](${repo}) contains the demos, editor, packages and benchmarks.
- [Playground](${url}lab/): Run and step through Veyra.
- [Train the pilot](${url}#teach) records a flight and compares the trained pilot with a replay in new wind.
- [Performance](${url}benchmarks/atlas.json): 120 measured tasks with samples and toolchain metadata.
`,
  )
  file('primer.txt', notice + '\n\n' + guide().text + '\n')
  file(
    'llms-full.txt',
    notice +
      '\n\n' +
      pages
        .map(p =>
          p.raw
            .replace(/\]\(([a-z-]+)\.md([#\w-]*)\)/g, '](' + url + 'guide/$1.html$2)')
            .replace(/\]\((#[\w-]+)\)/g, '](' + url + 'guide/' + p.id + '.html$1)'),
        )
        .join('\n\n'),
  )
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await buildGuide()
