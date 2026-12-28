import { parse } from 'parse5'
import { fileURLToPath } from 'node:url'
import { markup } from '../../packages/build/lib/markup.mjs'
import { example } from '../../packages/build/lib/template.mjs'
import { strict as assert } from 'node:assert'

// The builder needs tag names in document order, exact attributes,
// locations for edits and diagnostics, and one head insertion point.
const project = doc => {
  const rows = []
  function walk(node) {
    if (node.tagName) {
      const attrs = node.attrs.map(a => [
        a.name,
        a.value,
        node.sourceCodeLocation.attrs[a.name].startOffset,
        node.sourceCodeLocation.attrs[a.name].endOffset,
      ])
      rows.push([
        node.tagName,
        node.sourceCodeLocation.startOffset,
        attrs,
        node.tagName === 'head'
          ? node.sourceCodeLocation.endTag.startOffset
          : node.tagName === 'body'
            ? node.sourceCodeLocation.startTag.startOffset
            : 0,
      ])
    }
    for (const child of node.childNodes || []) walk(child)
  }
  walk(doc)
  return rows
}
// An accepted page must match every part of the parse5 projection.
// Rejected pages take the full parser through lib/html.mjs.
export function markupCheck(samples = 32000, observe) {
  let state = 0x9be39
  const n = x => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return Math.floor((state / 4294967296) * x)
  }
  const pick = a => a[n(a.length)]
  const gaps = ['', '\n', ' \t', '\r\n', '\r', ' ', '\t  \t ']
  const ws = () => pick(gaps)
  const val = () =>
    pick([
      'hello',
      'مرحبا',
      '🌧',
      '雪',
      '🚀🧭ë😀',
      'x y',
      './a.js',
      'src="./q.js"',
      '\u0085',
      'ms',
      'a#b',
      'colon:x',
      '&',
      '?',
      '#',
      '/a/b',
      'a',
      '',
    ])
  const attr = (key, value) => {
    const q = pick(['"', "'"])
    return (ws() || ' ') + key + ws() + '=' + ws() + q + value.replaceAll(q, '') + q
  }
  let accepted = 0,
    all = 0
  function check(source, force) {
    all++
    const fast = markup(source)
    if (force === true) assert(fast)
    if (force === false) assert(!fast, source.slice(0, 200))
    if (!fast) return
    accepted++
    const actual = project(fast)
    assert.deepEqual(
      actual,
      project(parse(source, { sourceCodeLocationInfo: true })),
      'Case ' + all + ' differs near ' + JSON.stringify(source.slice(0, 245)),
    )
    observe?.(source, actual)
  }
  const wrap = body =>
    '<!doctype html><html><head><title>Results</title></head><body>' + body + '</body></html>'
  for (const value of [
    '<script type=module src="./app.ts"></script>',
    '<script src="first" src="second"></script>',
    '<img src="a&amp;b">',
    '<svg><script href="entry.js"/></svg>',
    '<template><base href="/">',
    '<!-- <script src="x.js"></script> -->',
    '<base href="bad">',
    '<p><p>oops</p></p>',
    '<script>document.write("x")</script>',
    '<script type="module"> </script bogus>',
    '<script src=""></script>ignored&',
    '<html></html>',
    '</body><body>',
    '<img/>',
    '<span>NUL\0</span>',
    '<div>'.repeat(40) + '</div>'.repeat(40),
    'a'.repeat(65536),
    '<img>'.repeat(2800),
    '<div' + Array.from({ length: 17 }, (_, i) => ' data-' + i + '=""').join('') + '></div>',
    '<script type="module" src="x\ry"></script>',
    '<img src="first" src="second">',
    '<title><b>script</b></title>',
    '<button><button>go</button></button>',
    '<p><div>text</div></p>',
  ])
    check(wrap(value), false)
  const main = example['index.html']
  check(main, true)
  check(wrap('a'.repeat(65536 - wrap('').length)), true)
  check(
    wrap('<main lang="fr"><h1 id="🌧">é</h1><p>Text <span>雪</span></p><img src="雪.png"></main>'),
    true,
  )
  check(wrap('<button constructor="x" data-sub-name="✓">save</button>'), true)
  check(
    wrap(
      '<span' + Array.from({ length: 16 }, (_, i) => ' data-' + i + '=""').join('') + '></span>',
    ),
    true,
  )
  check(wrap('<div>'.repeat(30) + '</div>'.repeat(30)), true)
  check(wrap('<main id="result"></main><script type="module" src="./main.js"></script>'), true)
  for (let i = 0; i < samples; i++) {
    let text =
      (i % 2 ? '<!doctype html>' : '<!DOCTYPE html>') +
      ws() +
      '<html' +
      attr('lang', val()) +
      '>' +
      ws() +
      '<head>' +
      ws() +
      '<meta' +
      attr('charset', 'UTF-8') +
      '>' +
      ws() +
      '<title>' +
      val() +
      '</title>' +
      ws() +
      '<link' +
      attr('href', './style.css') +
      attr('rel', 'stylesheet') +
      '>' +
      ws() +
      '</head>' +
      ws() +
      '<body>' +
      ws() +
      '<main' +
      attr('id', 'result') +
      '>' +
      val() +
      '<p><output' +
      attr('aria-live', val()) +
      '>' +
      val() +
      '</output>' +
      val() +
      '</p><button' +
      attr('name', val()) +
      '>OK</button><img' +
      attr('src', val()) +
      '></main>' +
      ws() +
      '<script' +
      attr('type', 'module') +
      attr('src', './main.ts') +
      '>' +
      ws() +
      '</script>' +
      ws() +
      '</body>' +
      ws() +
      '</html>' +
      ws()
    if (i % 4 !== 0) {
      if (n(2)) text = main
      const j = n(text.length + 1)
      text =
        text.slice(0, j) +
        pick([
          '',
          '<',
          '>',
          '/',
          '"',
          "'",
          '&quot;',
          '/',
          '!',
          '//',
          '#',
          '\n',
          '\0',
          ' ',
          '\f',
          '🚀',
          '\u0085',
          '\u2028',
          'α',
          '\ud800',
          'src',
          ' id="a"',
          '</head>',
          '<base>',
          '&',
          '--',
        ]) +
        text.slice(j + n(5))
    }
    check(text)
  }
  return { all, accepted, delegated: all - accepted }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(markupCheck())
