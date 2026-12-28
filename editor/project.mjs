// An explicit, in-memory project. Only open tabs the user picked can
// contribute code. Never enumerate a directory or resolve a source URI.
export function documentName(doc) {
  return String(doc.uri.path ?? doc.uri.fsPath ?? '')
    .split(/[\\/]/)
    .at(-1)
}
export function linkedDocuments(docs) {
  const files = new Map()
  for (const doc of docs) {
    const name = documentName(doc)
    if (!name?.trim() || /[\x00-\x1f\x7f]/.test(name) || files.has(name))
      throw Error(
        'Link documents with distinct file names. Rename duplicate or unnamed tabs first.',
      )
    files.set(name, doc)
  }
  return {
    docs,
    files,
    entry: docs.at(-1),
    snapshot: () => Array.from(files, ([name, doc]) => ({ name, source: doc.getText() })),
  }
}
export async function chooseProject(editor, doc, eligible, valid) {
  const options = editor.workspace.textDocuments
    .filter(d => d !== doc && eligible(d))
    .map(d => ({
      label: documentName(d),
      description: editor.workspace.asRelativePath?.(d.uri) ?? d.uri.scheme,
      doc: d,
    }))
  if (!options.length)
    throw Error('Open the earlier Veyra files and return to the main document first.')
  const earlier = []
  for (;;) {
    const labels = [...earlier, doc].map(documentName)
    const finish = { label: 'Link these files', description: labels.join(' → ') }
    const item = await editor.window.showQuickPick(
      earlier.length ? [finish, ...options] : options,
      {
        title: 'Choose dependencies in order. ' + documentName(doc) + ' will be last.',
        placeHolder: earlier.length ? labels.join(' → ') : 'Choose the first dependency',
        matchOnDescription: true,
      },
    )
    if (!item || !valid()) return
    if (earlier.some(d => !eligible(d)) || (item.doc && !eligible(item.doc)))
      throw Error('An open document changed. Choose the files again.')
    if (item === finish) return linkedDocuments([...earlier, doc])
    const position = options.indexOf(item)
    if (position < 0) return
    earlier.push(item.doc)
    options.splice(position, 1)
  }
}

export function unchangedDependencies(left, right) {
  return (
    left.length === right.length &&
    left.every((f, i) => f.name === right[i].name && f.source === right[i].source)
  )
}

export function baselineName(units = []) {
  const names = new Set(units.map(f => f.name))
  let label = 'original.vey'
  for (let i = 1; names.has(label); i++) label = 'original-' + i + '.vey'
  return label
}
