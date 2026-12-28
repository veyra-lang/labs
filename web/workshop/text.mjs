import { useMemo, useState } from 'react'
import { textIndex } from '../../packages/tools/text.mjs'
import { terms } from '../../packages/tools/runtime.mjs'
import { catalog } from '../../gallery/catalog.mjs'
import { h, metric, row, btn, box, details, fmt, note, json, warning } from './ui.mjs'

const sample = catalog.map(item => item.name + ' — ' + item.pitch).join('\n')
const words = /([\p{L}\p{N}\p{M}]+)/u
const common = new Set([
  'a',
  'the',
  'is',
  'are',
  'and',
  'with',
  'from',
  'your',
  'you',
  'that',
  'this',
  'into',
  'their',
  'they',
  'when',
  'then',
  'what',
  'without',
  'before',
  'after',
  'through',
])

export function prepareCorpus(source) {
  const documents = source
    .split(/\r\n?|\n/)
    .map(s => s.trim())
    .filter(Boolean)
  if (documents.length > 1024) throw Error('Use up to 1,024 non-empty documents.')
  const index = documents.length ? textIndex(documents) : null
  const frequency = new Map()
  for (const text of documents)
    for (const term of new Set(terms(text))) {
      if (term.length > 2 && !common.has(term)) frequency.set(term, (frequency.get(term) ?? 0) + 1)
    }
  const keywords = [...frequency]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'en'))
    .map(([word]) => word)
  return { documents, index, keywords, keywordSet: new Set(keywords) }
}

// Curated pivots are suggestions only. The Veyra index must contain the
// suggested word. The displayed search results always use the exact query.
const topics = [
  ['orbit', 'stars', 'space', 'gravity', 'galactic', 'planet', 'tidal', 'moon'],
  ['pilot', 'wind', 'flight', 'wingman', 'aviation', 'plane', 'air', 'sky', 'fly', 'ocean'],
  ['train', 'station', 'rail', 'track', 'railway', 'switches', 'travel', 'transit'],
  ['sketch', 'drawing', 'draw', 'handwriting', 'picture', 'paint', 'photography', 'photo', 'image'],
  ['learn', 'model', 'neural', 'network', 'training', 'transformer', 'classification'],
  ['garden', 'tree', 'forest', 'plant', 'seed', 'leaves', 'grow'],
  ['code', 'compiler', 'program', 'script', 'functions', 'module', 'type'],
]
export function alternatives(db, query) {
  const requested = terms(query)
  const prefix = requested[0]?.slice(0, 3)
  const targeted = topics.filter(group => group.some(word => requested.includes(word))).flat()
  const similar = prefix ? db.keywords.filter(word => word.startsWith(prefix)) : []
  const candidates = [...new Set([...targeted, ...similar, ...db.keywords])]
  return candidates.filter(word => !requested.includes(word) && db.keywordSet.has(word)).slice(0, 4)
}

function highlighted(text, query) {
  const hits = new Set(terms(query))
  let excerpt = text
  if (text.length > 420) {
    let start = 0
    for (const word of text.matchAll(/[\p{L}\p{N}\p{M}]+/gu)) {
      if (!hits.has(terms(word[0])[0])) continue
      start = Math.min(Math.max(0, word.index - 100), text.length - 420)
      break
    }
    excerpt =
      (start ? '…' : '') + text.slice(start, start + 420) + (start + 420 < text.length ? '…' : '')
  }
  return excerpt
    .split(words)
    .map((token, i) => (hits.has(terms(token)[0]) ? h('mark', { key: i }, token) : token))
}

export function TextSearch() {
  const [corpus, change] = useState(sample)
  const [draft, edit] = useState(sample)
  const [needle, search] = useState('train')
  const [error, setError] = useState('')
  const db = useMemo(() => prepareCorpus(corpus), [corpus])
  const hits = db.index?.search(needle, 12) ?? []
  const picks = alternatives(db, needle)
  const mode = corpus === sample
  function save(source) {
    if (source.split(/\r\n?|\n/).filter(s => s.trim()).length > 1024) {
      setError('Use up to 1,024 non-empty documents. Your previous index is still available.')
      return
    }
    change(source)
    edit(source)
    setError('')
  }
  return h(
    'div',
    null,
    row(
      h(
        'label',
        { className: 'words-query' },
        'Query',
        h('input', {
          type: 'search',
          value: needle,
          maxLength: 500,
          onChange: e => search(e.target.value),
        }),
      ),
      metric('Documents', fmt(db.documents.length)),
      metric('Indexed words', fmt(db.index?.vocabulary ?? 0)),
      metric('Postings', fmt(db.index?.postings ?? 0)),
    ),
    note(
      !db.index
        ? 'There are no documents. Paste some lines below.'
        : !terms(needle).length
          ? 'Enter a word or select a suggestion.'
          : !hits.length
            ? 'No exact word matched. Try a word that occurs in these documents.'
            : 'Showing ' +
              hits.length +
              (hits.length === 12 ? ' top' : '') +
              (hits.length === 1 ? ' result.' : ' results.'),
    ),
    picks.length > 0 &&
      row(
        h('span', { className: 'tool-kicker' }, 'Try'),
        picks.map(word =>
          btn(word, () => search(word), { key: word, className: 'btn secondary word-choice' }),
        ),
      ),
    h(
      'ol',
      { className: 'results' },
      hits.map(({ index, score }) =>
        h(
          'li',
          { key: index },
          h('code', { 'aria-label': 'Score ' + score.toFixed(3) }, score.toFixed(3)),
          h(
            'span',
            null,
            ...highlighted(db.documents[index], needle),
            mode &&
              h(
                'a',
                { className: 'open-demo', href: '../' + catalog[index].url + 'index.html' },
                'Open demo →',
              ),
          ),
        ),
      ),
    ),
    details(
      'Words are matched after case and Unicode normalization. Suggestions combine topic groups and words present in this index. The scores compare documents within this search.',
    ),
    btn('Save matches JSON', () =>
      json('matches.json', {
        query: needle,
        documents: db.documents.length,
        matches: hits.map(({ index, score }) => ({
          document: index + 1,
          score,
          text: db.documents[index],
        })),
        suggestions: picks,
      }),
    ),
    h(
      'details',
      null,
      h('summary', null, 'Replace the corpus'),
      box('One document per line', draft, edit),
      details(
        'Blank lines are ignored. Up to 1,024 documents and 32,000 characters, processed in this tab.',
      ),
      row(
        btn('Index documents', () => save(draft)),
        btn('Reset documents', () => {
          save(sample)
          search('train')
        }),
      ),
      warning(error),
    ),
  )
}
