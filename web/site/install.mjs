import { fileURLToPath } from 'node:url'
import { bundle, text } from '../../tools/build.mjs'
import { installationInfo } from '../../tools/npm/choices.mjs'
import { page, html } from './base.mjs'
import { plan } from './selection.mjs'

const apps = [
  [
    'veyra',
    'Compiler and starters',
    'Write your first game or service. Build for WebAssembly or your computer.',
    'first-project',
    'npx veyra new courier --template game\ncd courier\nnpm start',
  ],
  [
    'mcp',
    'Coding agents',
    'Check a proposed edit and replay the first difference from a local MCP client.',
    'mcp',
    'npx veyra-mcp --self-test',
  ],
  [
    'studio',
    'Game editor',
    'Build a scene, play it, rewind and save a game that opens offline.',
    'studio',
    'npx veyra-studio',
  ],
  [
    'engine',
    'Game runtime',
    'Use the scene tree, motion, collision solver or 3D terrain in your own app.',
    'studio',
  ],
  [
    'build',
    'Web builder',
    'Start a dev server with hot updates and produce static files.',
    'builder',
    'npx veyra-build init scorekeeper\nnpx veyra-build dev scorekeeper',
  ],
  [
    'typescript',
    'TypeScript',
    'Run a .ts file and check a project with its installed TypeScript.',
    'typescript',
    'npx veyra-tsc --noEmit',
  ],
  [
    'vite',
    'Vite plugin',
    'Import .vey files and opt individual numeric loops into compilation.',
    'typescript',
  ],
  [
    'react',
    'React',
    'Use a Veyra module in React, render a large list or plot an accessible chart.',
    'react',
  ],
  [
    'tools',
    'Data and graphics',
    'Search, join tables, pack sprites or inspect a CPU profile.',
    'tools',
  ],
  ['shader', 'WebGL shaders', 'Turn a typed function into GLSL to run for each pixel.', 'fractals'],
  [
    'net',
    'Packets and replay',
    'Try TCP, UDP, WebSocket and HTTP on the same machine.',
    'network',
    'npx veyra-net --json > local.json',
  ],
  [
    'relay',
    'RPC and rooms',
    'Serve a video room and compare binary requests with JSON.',
    'relay',
    'npx veyra-relay serve',
  ],
]
export async function buildInstall() {
  const info = installationInfo()
  if (
    apps.length !== Object.keys(info.items).length ||
    apps.some(([id]) => !info.items[id]) ||
    new Set(apps.map(([id]) => id)).size !== apps.length
  )
    throw Error('Missing package on the install page')
  const compiler = info.items.veyra
  const js = await bundle('web/site/install-app.mjs', { __MODULES__: JSON.stringify(info) })
  const p = plan(info, ['veyra'])
  const choices = apps
    .map(
      ([id, label, desc]) => `<label class="module" id="${id}">
    <input type="checkbox" data-module value="${id}" ${id === 'veyra' ? 'checked' : ''}>
    <span><strong>${html(label)}</strong><small hidden>Required</small><code>${info.items[id].name}</code><span>${html(desc)}</span></span></label>`,
    )
    .join('')
  const after = apps
    .map(
      ([
        id,
        label,
        ,
        guide,
        cmd,
      ]) => `<section class="follow-up" data-next="${id}" ${id === 'veyra' ? '' : 'hidden'}>
    <p>${id === 'typescript' ? 'In a project with a tsconfig.json file, check types with the installed compiler.' : cmd ? 'Run this in your project folder.' : 'Open the examples to connect the package to your code.'}</p>
    ${cmd ? block('Terminal', id + '-next', cmd) : ''}
    <a class="text-link" href="../guide/${guide}.html">${html(label)} guide</a></section>`,
    )
    .join('')
  const body = `<article class="setup frame">
    <h1>Install Veyra</h1>
    <p class="intro">Choose a native command for a terminal, or select integrations for your project.</p>
    <details class="native-only" id="native"><summary>Standalone compiler for macOS, Linux and Windows</summary>
      <p>The compiler is written in Veyra. The native command runs without Node.js. Use a C11 toolchain when you need to link a native binary. You can <a class="text-link" href="https://github.com/veyra-lang/veyra#try-it">build from source today</a>.</p>
      <p>Download <a class="text-link" href="https://github.com/veyra-lang/veyra/releases/tag/v${info.kit}">Veyra ${info.kit} for your platform</a>. Check the archive against the published SHA-256 list and extract it to a new folder.</p>
      ${
        info.nativeRegistry
          ? `<p>For npm, choose the package for your operating system and CPU. The six platform packages contain no install scripts.</p>
      ${[
        ['darwin-arm64', 'macOS · Apple silicon'],
        ['darwin-x64', 'macOS · Intel'],
        ['linux-x64', 'Linux · x86-64'],
        ['linux-arm64', 'Linux · ARM64'],
        ['win32-x64', 'Windows · x86-64'],
        ['win32-arm64', 'Windows · ARM64'],
      ]
        .map(([id, label]) =>
          block(
            label,
            'native-' + id,
            'npm install -g --ignore-scripts @veyra-lang/cli-' + id + '@' + info.kit,
          ),
        )
        .join('')}
      <p>Check the installed command with <code>veyra --version</code>.</p>`
          : `<p id="native-pending">The native packages are awaiting npm verification. Run <code>./veyra --version</code> from the extracted folder, or <code>.\\veyra.exe --version</code> on Windows.</p>`
      }
    </details>
    <noscript><p>This preview shows the compiler only. ${info.registry ? 'Select the command text to copy it.' : 'The npm packages are awaiting publication. Use the native release above.'}</p></noscript>
    <div class="setup-layout">
      <section id="choose" aria-labelledby="what"><div class="package-head"><h2 id="what">Packages</h2><button class="text-link" id="all">Select all</button><button class="text-link" id="clear">Clear</button></div>
        ${choices}
      </section>
      <section class="setup-current" aria-labelledby="count">
        <div class="package-head"><h2 id="count" aria-live="polite">1 Veyra package</h2><strong>${info.kit}</strong></div>
        <p id="empty" hidden>Select a package to get the installation command.</p>
        <div id="result">
          <p id="also"></p>
          <div id="prefs">
            <label id="peer-option" hidden><input type="checkbox" id="peers" checked><span>Include <span id="peer-list"></span> for a new project</span></label>
            <label><input type="checkbox" id="dev">Save as development dependencies</label>
          </div>
          <p class="registry-note">${info.registry ? 'Verified on npm. This command installs the packages you picked.' : 'Version ' + info.kit + ' is awaiting publication on npm. You can try the examples in the playground now.'}</p>
          ${block(info.registry ? 'Terminal' : 'After publication', 'command', p.command)}
          <details id="config"><summary>Use package.json instead</summary>
            <p>Merge these entries into the matching section and run <code>npm install</code>. If a compatible peer library is already installed, keep its existing version.</p>
            ${block('package.json', 'json', p.fragment)}
          </details>
          ${after}
        </div>
      </section>
    </div>
    <section class="setup-foot">
      <h2>Before you build</h2>
      <p>Use Node.js 22.18 or newer. Run <code>npm init -y</code> in an empty folder to create a project. Native builds also require a C11 compiler and linker. For a first look, the <a href="../lab/index.html">playground</a> and <a href="../studio/index.html">game editor</a> work without an installation.</p>
      <details id="upgrade"><summary>Update an existing project</summary>
        ${block('Preview an update', 'upgrade-command', 'npx --package=' + compiler.name + '@' + compiler.version + ' veyra upgrade --to ' + compiler.version)}
        <p>The preview leaves project files alone. Read <a href="../guide/upgrading.html">upgrading a project</a> before applying changes.</p>
      </details>
      <nav class="row" aria-label="Release"><a class="text-link" href="https://www.npmjs.com/org/veyra-lang">Veyra on npm</a><a class="text-link" href="../LICENSE.txt">MITNC licence</a></nav>
    </section>
  </article>`
  page('install/index.html', {
    title: 'Install Veyra',
    description:
      'Select Veyra packages and copy one npm command or a package.json fragment for your project.',
    body,
    styles: text('web/site/install.css'),
    js,
  })
}
function block(label, id, code) {
  return `<div class="snippet"><div class="snippet-top"><span>${label}</span><button type="button" data-copy aria-label="Copy ${label}">Copy</button></div><pre tabindex="0"><code id="${id}">${html(code)}</code></pre></div>`
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await buildInstall()
