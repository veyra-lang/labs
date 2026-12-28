// Test Explorer lists only open documents. Discovery is static. A manual
// request runs selected tests in one isolated batch per document, in order.
export function testExplorer(editor, keep, launch, owner = doc => doc) {
  const groups = new Map()
  let controller
  function remove(doc) {
    const group = groups.get(doc)
    if (!group) return
    controller.items.delete(group.item.id)
    groups.delete(doc)
  }
  function update(doc, info) {
    remove(doc)
    if (
      !editor.workspace.isTrusted ||
      doc.uri.scheme === 'veyra-original' ||
      !info?.manifest?.tests.length
    )
      return
    if (!controller) {
      controller = keep(editor.tests.createTestController('veyra.tests', 'Veyra'))
      keep(
        controller.createRunProfile(
          'Veyra · debug and optimized',
          editor.TestRunProfileKind.Run,
          handle,
          true,
          undefined,
          false,
        ),
      )
    }
    const label = doc.uri.path?.split('/').at(-1) || 'Veyra document'
    const item = controller.createTestItem(doc.uri.toString(), label, doc.uri)
    const cases = info.manifest.tests.map(test => {
      const title =
        test.title.replace(/[\x00-\x1f\x7f]+/g, ' ').slice(0, 240) || 'Test on line ' + test.line
      const child = controller.createTestItem(test.name, title, doc.uri)
      child.range = new editor.Range(test.line - 1, 0, test.line - 1, 4)
      if (test.samples) child.description = test.samples.count + ' samples'
      return { id: test.name, item: child }
    })
    item.children.replace(cases.map(t => t.item))
    controller.items.add(item)
    groups.set(doc, { doc, item, cases, version: doc.version })
  }
  const valid = group =>
    groups.get(group.doc) === group && !group.doc.isClosed && group.doc.version === group.version
  async function handle(request, token) {
    const run = controller.createTestRun(request, 'Veyra', false)
    try {
      if (request.continuous || !editor.workspace.isTrusted) return
      const include = request.include ? new Set(request.include) : null
      const exclude = new Set(request.exclude ?? [])
      const queue = []
      for (const group of groups.values()) {
        if (exclude.has(group.item) || !valid(group)) continue
        const rows = group.cases.filter(
          ({ item }) =>
            !exclude.has(item) && (!include || include.has(item) || include.has(group.item)),
        )
        if (rows.length) {
          queue.push({ group, rows })
          rows.forEach(t => run.enqueued(t.item))
        }
      }
      let cancelled = false
      for (const { group, rows } of queue) {
        if (
          !valid(group) ||
          !editor.workspace.isTrusted ||
          token.isCancellationRequested ||
          cancelled
        ) {
          rows.forEach(t => run.skipped(t.item))
          continue
        }
        try {
          rows.forEach(t => run.started(t.item))
          const result = await launch(
            group.doc,
            rows.map(t => t.id),
            token,
          )
          if (
            !result ||
            !valid(group) ||
            token.isCancellationRequested ||
            !editor.workspace.isTrusted
          ) {
            rows.forEach(t => run.skipped(t.item))
            cancelled = !result
            continue
          }
          const checks = new Map(result.checks?.map(c => [c.testId, c]))
          for (const row of rows) {
            const check = checks.get(row.id)
            if (check?.ok) {
              run.passed(row.item)
              continue
            }
            const diagnostic = check?.diagnostic ?? result.diagnostic
            const message = new editor.TestMessage(
              [
                diagnostic?.message ?? 'No test result.',
                check?.replay?.summary,
                check?.replay?.source,
              ]
                .filter(Boolean)
                .join('\n\n'),
            )
            if (diagnostic?.line) {
              const line = diagnostic.line - 1,
                column = (diagnostic.column ?? 1) - 1
              message.location = new editor.Location(
                owner(group.doc, diagnostic.file).uri,
                new editor.Range(line, column, line, column + 1),
              )
            }
            if (diagnostic?.actual !== undefined) message.actualOutput = String(diagnostic.actual)
            if (diagnostic?.expected !== undefined)
              message.expectedOutput = String(diagnostic.expected)
            if (check) run.failed(row.item, message)
            else run.errored(row.item, message)
          }
        } catch (error) {
          rows.forEach(t => run.errored(t.item, new editor.TestMessage(error.message)))
        }
      }
    } finally {
      run.end()
    }
  }
  return {
    update,
    remove,
    dispose() {
      groups.clear()
    },
  }
}
