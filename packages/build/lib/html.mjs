import { readFileSync, realpathSync } from 'node:fs'
import { extname } from 'node:path'
import { markup } from './markup.mjs'
import { assets, sourcePath, errorAt, remote, publicName, scriptTypes } from './project.mjs'

// parse5 remains the authority for anything outside the scanner's narrow
// grammar. Loading it lazily saves start-up work even on an empty cache.
let parse
async function documentFor(source) {
  const spans = markup(source)
  if (spans) return spans
  parse ??= (await import('parse5')).parse
  return parse(source, { sourceCodeLocationInfo: true })
}

const encode = value =>
  String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')
export function applyEdits(text, spans) {
  let end = text.length
  const chunks = []
  for (const [start, stop, replacement] of spans.sort((a, b) => b[0] - a[0])) {
    if (stop > end || start > stop) throw Error('Overlapping module edits')
    chunks.push(text.slice(stop, end), replacement)
    end = start
  }
  chunks.push(text.slice(0, end))
  return chunks.reverse().join('')
}

// Keep original HTML and whitespace. Both parsers feed the same validation
// and URL rewriting. Re-resolve even unchanged HTML since a file can appear
// at a higher priority than its previous .ts or .tsx fallback.
export async function readHtml(config, previous) {
  const { root, index } = config
  if (realpathSync(index) !== index) throw Error('The HTML entry cannot be a symbolic link.')
  const source = readFileSync(index, 'utf8')
  if (previous?.source === source) {
    let current = true
    for (const ref of previous.references) {
      try {
        if (sourcePath(root, index, ref.raw) !== ref.file) {
          current = false
          break
        }
      } catch (error) {
        throw errorAt(error, 'index.html', source, ref.start)
      }
    }
    if (current) return previous
  }
  const doc = await documentFor(source)
  const references = []
  const watch = []
  let headEnd = null,
    bodyStart = 0
  function visit(node) {
    const { tagName: tag, sourceCodeLocation: loc } = node
    const attrs = Object.fromEntries((node.attrs || []).map(a => [a.name, a.value]))
    if (tag === 'head' && loc?.endTag) headEnd = loc.endTag.startOffset
    if (tag === 'body' && loc?.startTag) bodyStart = loc.startTag.startOffset
    if (node.nodeName === '#documentType' && loc) bodyStart = loc.endOffset
    const invalid = message => {
      throw errorAt(Error(message), 'index.html', source, loc?.startOffset ?? 0)
    }
    if (tag === 'base') invalid('Remove the base element and use project-relative file paths.')
    let key, kind
    if (tag === 'script' && attrs.type?.toLowerCase() === 'module') {
      key = 'src'
      kind = 'script'
      if (!attrs.src) invalid('Move this module into a .js or .ts file and set its src attribute.')
    } else if (tag === 'script' && attrs.src && !remote(attrs.src)) {
      invalid('Local scripts need type="module".')
    } else if (tag === 'link' && attrs.href) {
      const rel = attrs.rel?.toLowerCase().split(/\s+/) ?? []
      if (rel.includes('stylesheet')) {
        key = 'href'
        kind = 'style'
      } else if (rel.includes('icon')) {
        key = 'href'
        kind = 'asset'
      }
    } else if (['img', 'source', 'audio', 'video', 'track'].includes(tag) && attrs.src) {
      key = 'src'
      kind = 'asset'
    }
    if (attrs.srcset && !remote(attrs.srcset))
      invalid('Use a single local src in this version of Veyra Build.')
    if (key && attrs[key] && !remote(attrs[key])) {
      const attr = loc.attrs[key]
      const raw = attrs[key]
      let file
      try {
        file = sourcePath(root, index, raw, watch)
      } catch (error) {
        throw errorAt(error, 'index.html', source, attr.startOffset)
      }
      const ext = extname(file).toLowerCase()
      if (kind === 'style' && ext !== '.css') invalid('A stylesheet link must point to a CSS file.')
      if (kind === 'script' && !Object.hasOwn(scriptTypes, ext))
        invalid('A module script must point to JavaScript or TypeScript.')
      if (kind === 'asset' && !Object.hasOwn(assets, ext)) invalid('Unsupported HTML asset ' + raw)
      references.push({
        kind,
        raw,
        key,
        file,
        name: publicName(root, file),
        start: attr.startOffset,
        end: attr.endOffset,
      })
    }
    for (const child of node.childNodes || []) visit(child)
  }
  visit(doc)
  if (!references.some(ref => ref.kind === 'script'))
    throw Error('Add a local <script type="module" src="./main.js"> to index.html.')
  return { source, references, watch, headEnd: headEnd ?? bodyStart }
}

export function writeHtml(doc, resolve, extra = '') {
  const spans = doc.references.map(ref => {
    const { url, mark = '' } = resolve(ref)
    if (!url) throw Error('Missing output for ' + ref.name)
    return [ref.start, ref.end, ref.key + '="' + encode(url) + '"' + mark]
  })
  if (extra) spans.push([doc.headEnd, doc.headEnd, extra + '\n'])
  return applyEdits(doc.source, spans)
}
