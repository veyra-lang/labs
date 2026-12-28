import { build } from 'esbuild'
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate'
import { readFileSync as read, writeFileSync as write, mkdirSync, existsSync } from 'node:fs'
import { resolve, dirname, basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const root = fileURLToPath(new URL('../', import.meta.url))
const source = name => read(resolve(root, name))
const xml = value =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const release = JSON.parse(source('package.json')).version
const pkg = JSON.parse(source('editor/package.json'))
assert.equal(pkg.version, release)
export const version = release
export const files = [
  '[Content_Types].xml',
  'extension.vsixmanifest',
  'extension/LICENSE.txt',
  'extension/readme.md',
  'extension/package.json',
  'extension/extension.cjs',
  'extension/worker.cjs',
  'extension/syntax.json',
  'extension/language.json',
]

function manifest() {
  const url = pkg.repository.url
  const properties = {
    'Microsoft.VisualStudio.Code.Engine': pkg.engines.vscode,
    'Microsoft.VisualStudio.Code.ExtensionDependencies': '',
    'Microsoft.VisualStudio.Code.ExtensionPack': '',
    'Microsoft.VisualStudio.Code.ExtensionKind': pkg.extensionKind.join(','),
    'Microsoft.VisualStudio.Code.LocalizedLanguages': '',
    'Microsoft.VisualStudio.Code.EnabledApiProposals': '',
    'Microsoft.VisualStudio.Code.ExecutesCode': 'true',
    'Microsoft.VisualStudio.Services.Links.Source': url,
    'Microsoft.VisualStudio.Services.Links.Getstarted': url,
    'Microsoft.VisualStudio.Services.Links.GitHub': url,
    'Microsoft.VisualStudio.Services.Links.Support': url.replace(/\.git$/, '') + '/issues',
    'Microsoft.VisualStudio.Services.Links.Learn': url.replace(/\.git$/, '') + '#readme',
    'Microsoft.VisualStudio.Services.GitHubFlavoredMarkdown': 'true',
    'Microsoft.VisualStudio.Services.Content.Pricing': 'Free',
  }
  return `<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011" xmlns:d="http://schemas.microsoft.com/developer/vsx-schema-design/2011">
  <Metadata>
    <Identity Language="en-US" Id="${xml(pkg.name)}" Version="${xml(release)}" Publisher="${xml(pkg.publisher)}" />
    <DisplayName>${xml(pkg.displayName)}</DisplayName>
    <Description xml:space="preserve">${xml(pkg.description)}</Description>
    <Tags>veyra,Veyra,__ext_vey</Tags>
    <Categories>${xml(pkg.categories.join(','))}</Categories>
    <GalleryFlags>Public</GalleryFlags>
    <Properties>
      ${Object.entries(properties)
        .map(([id, value]) => '<Property Id="' + id + '" Value="' + xml(value) + '" />')
        .join('\n      ')}
    </Properties>
    <License>extension/LICENSE.txt</License>
  </Metadata>
  <Installation><InstallationTarget Id="Microsoft.VisualStudio.Code" /></Installation>
  <Dependencies/>
  <Assets>
    <Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true" />
    <Asset Type="Microsoft.VisualStudio.Services.Content.Details" Path="extension/readme.md" Addressable="true" />
    <Asset Type="Microsoft.VisualStudio.Services.Content.License" Path="extension/LICENSE.txt" Addressable="true" />
  </Assets>
</PackageManifest>`
}

const types = `<?xml version="1.0" encoding="utf-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="cjs" ContentType="application/octet-stream" />
  <Default Extension="json" ContentType="application/json" />
  <Default Extension="md" ContentType="text/markdown" />
  <Default Extension="txt" ContentType="text/plain" />
  <Default Extension="vsixmanifest" ContentType="text/xml" />
</Types>`

export async function makeVSIX() {
  const result = await build({
    absWorkingDir: root,
    entryPoints: ['editor/extension.mjs', 'editor/worker.mjs'],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    external: ['vscode'],
    write: false,
    outdir: 'extension',
    outExtension: { '.js': '.cjs' },
    minify: true,
    legalComments: 'none',
    metafile: true,
  })
  for (const name of Object.keys(result.metafile.inputs))
    assert.ok(
      name === 'compiler/browser.mjs' || /^(editor|src)\/[a-zA-Z0-9._/-]+$/.test(name),
      'Unexpected editor source ' + name,
    )
  const data = {
    '[Content_Types].xml': strToU8(types),
    'extension.vsixmanifest': strToU8(manifest()),
    'extension/LICENSE.txt': source('LICENSE'),
    'extension/readme.md': source('editor/README.md'),
    'extension/package.json': source('editor/package.json'),
    'extension/syntax.json': source('editor/syntax.json'),
    'extension/language.json': source('editor/language.json'),
  }
  for (const output of result.outputFiles)
    data['extension/' + basename(output.path)] = output.contents
  assert.deepEqual(Object.keys(data).sort(), [...files].sort())
  const archive = zipSync(data, { level: 9, mtime: new Date(2020, 0, 1, 0, 0, 0) })
  const check = unzipSync(archive)
  for (const file of files) assert.ok(Buffer.from(check[file]).equals(data[file]), file)
  assert.equal(JSON.parse(strFromU8(check['extension/package.json'])).version, release)
  return archive
}

export async function buildEditor({ check = false } = {}) {
  const archive = await makeVSIX()
  const names = ['veyra-' + release + '.vsix', 'veyra.vsix']
  for (const name of names) {
    const target = resolve(root, 'web/static/downloads', name)
    if (check) {
      assert.ok(
        existsSync(target) && read(target).equals(archive),
        name + ' does not match the editor sources',
      )
    } else {
      // The unversioned alias follows main. Older versioned artifacts are immutable.
      assert.ok(!/^0\.1\./.test(release), 'Older public downloads cannot be rebuilt in place')
      for (const path of [target, resolve(root, 'docs/downloads', name)]) {
        mkdirSync(dirname(path), { recursive: true })
        write(path, archive)
      }
    }
  }
  console.log(
    'Veyra VSIX',
    release,
    archive.byteLength,
    'bytes ·',
    files.length,
    'entries ·',
    check ? 'verified' : 'built',
  )
}
