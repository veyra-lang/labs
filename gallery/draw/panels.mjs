import { download } from '../paint.mjs'
import { encodeProject, readProject, limit, inspectFlow } from './project.mjs'
import { svg } from './sheet.mjs'

const $ = id => document.getElementById(id)
function panel(id, title, content) {
  const dialog = document.createElement('dialog')
  dialog.className = 'page-dialog'
  dialog.id = id
  dialog.setAttribute('aria-labelledby', id + '-heading')
  dialog.innerHTML =
    '<header><h2 id="' +
    id +
    '-heading">' +
    title +
    '</h2><button aria-label="Close">×</button></header>' +
    content()

  dialog.querySelector('header button').onclick = () => dialog.close()
  dialog.onkeydown = event => event.stopPropagation()
  document.body.append(dialog)
  return dialog
}
function preview(id, text) {
  $(id).src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(text)
}
export function projectPanel(app, { capture, restore }) {
  const { vm } = app
  const box = panel(
    'project-dialog',
    'Diagram project',
    () => `
   <p>One file keeps the shapes, labels, pen strokes, arrows and trained model. Reopen it to keep editing.</p>
   <div id="file-summary"></div>
   <p class="private-note">Labels and gestures may be personal. Anyone with the file can read it. Nothing is uploaded or saved automatically.</p>
   <p id="file-error" role="alert" hidden></p>
   <div class="page-actions" id="file-actions">
     <button id="open-sheet">Open file</button>
     <button id="save-sheet" class="primary">Save JSON</button>
     <input type="file" id="input-sheet" accept=".json,application/json" hidden>
   </div>
   <div id="file-confirm" hidden>
     <img id="file-preview" alt="Preview of the new diagram">
     <p>This replaces the current sheet. Undo brings back its diagram and training state.</p>
     <div class="page-actions">
       <button id="cancel-sheet">Cancel</button>
       <button id="accept-sheet" class="primary">Replace diagram</button>
     </div>
   </div>`,
  )
  let incoming,
    version = 0
  function clear() {
    version++
    incoming = null
    $('file-preview').removeAttribute('src')
    $('file-error').hidden = true
    $('input-sheet').value = ''
  }
  function draw() {
    const data = incoming ?? capture()
    $('file-summary').textContent =
      'Blocks ' +
      data.items.length +
      ' · arrows ' +
      data.links.length +
      ' · corrections ' +
      data.model.corrections
    $('file-actions').hidden = !!incoming
    $('file-confirm').hidden = !incoming
  }
  function failed() {
    $('file-error').hidden = false
    $('file-error').textContent =
      'Choose a board JSON up to 1 MiB with valid blocks, links and model. Your current sheet is unchanged.'
  }

  $('save-sheet').onclick = () => {
    try {
      download(encodeProject(capture()), 'shape-project.json', 'application/json')
      box.close()
    } catch {
      failed()
    }
  }
  $('open-sheet').onclick = () => $('input-sheet').click()
  $('input-sheet').onchange = async event => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    clear()
    const ticket = version
    try {
      if (file.size > limit) throw RangeError()
      const bytes = new Uint8Array(await file.arrayBuffer())
      if (ticket !== version || !box.open) return
      incoming = readProject(vm, bytes)
      preview('file-preview', svg(incoming.items, incoming.links))
      draw()
      $('cancel-sheet').focus()
    } catch {
      if (ticket === version && box.open) {
        clear()
        draw()
        failed()
      }
    }
  }
  $('cancel-sheet').onclick = () => {
    clear()
    draw()
    $('open-sheet').focus()
  }
  $('accept-sheet').onclick = () => {
    if (!incoming) return
    restore(incoming)
    box.close()
    app.say('Diagram and model restored.')
  }
  box.onclose = () => {
    if (!box.open) clear()
  }
  return () => {
    clear()
    draw()
    box.showModal()
  }
}

export function pathPanel(app, { current, appendExit, highlight }) {
  const { vm } = app
  const box = panel(
    'path-dialog',
    'Check paths',
    () => `
 <p>Follow the arrows from the start. A block with no outgoing arrow is an end.</p>
 <div class="path-filters">
 <label>Start<select id="path-start"></select></label>
 <label>Destination<select id="path-end"></select></label>
 </div>
 <div class="path-view">
   <div><img id="path-preview" alt="Diagram with highlighted route">
   <p class="path-key">Green path, dashed cycle and grey unreachable blocks.</p></div>
   <div class="path-readout" role="status">
    <strong id="path-caption"></strong>
    <ol id="ordered-steps"></ol>
    <dl id="path-summary"></dl>
   </div>
 </div>
 <details id="path-info">
   <summary>Inspect all blocks</summary>
   <ol id="flow-list"></ol>
 </details>
 <div id="fix-path">
   <p>If a cycle has no exit, choose the block that should lead to a new end.</p>
   <div class="page-actions">
   <select id="exit-source" aria-label="Connect an end from"></select>
   <button id="add-exit">Add an end</button>
   </div>
   <p id="exit-error" role="alert" hidden></p>
 </div>
 <div class="page-actions">
   <button id="save-route">Marked SVG</button>
   <button id="show-route" class="primary">Show on sheet</button>
 </div>`,
  )
  let result = null,
    marked = ''
  const start = $('path-start'),
    end = $('path-end'),
    source = $('exit-source')
  function describe() {
    const { items, links } = current()
    const names = items.map((item, i) => String(i + 1) + (item.label ? ' · ' + item.label : ''))
    const origin = Number(start.value),
      goal = Number(end.value)
    result = inspectFlow(vm, links, origin, goal)
    const { nodes, reached, cycles, stranded, path, exits } = result
    marked = svg(items, links, result)
    preview('path-preview', marked)
    const title = $('path-caption')
    title.textContent = path.length
      ? 'Shortest path · ' + (path.length - 1) + (path.length === 2 ? ' step' : ' steps')
      : goal < 0
        ? 'No path to an end'
        : 'Destination unreachable'
    title.className = path.length ? '' : 'warn'
    $('ordered-steps').replaceChildren()
    for (const node of path) {
      const li = document.createElement('li')
      li.textContent = items[node].label || 'Block ' + (node + 1)
      $('ordered-steps').append(li)
    }
    $('ordered-steps').hidden = !path.length
    $('path-summary').replaceChildren()
    for (const [text, n] of [
      ['Reachable', reached + ' / ' + items.length],
      ['Blocks in cycles', cycles],
      ['No path to an end', stranded],
      ['Ends', exits],
    ]) {
      const dt = document.createElement('dt'),
        dd = document.createElement('dd')
      dt.textContent = text
      dd.textContent = String(n)
      $('path-summary').append(dt, dd)
    }
    const list = $('flow-list')
    list.replaceChildren()
    source.replaceChildren()
    let ideal = -1
    for (const [i, row] of nodes.entries()) {
      const li = document.createElement('li'),
        node = document.createElement('bdi'),
        info = document.createElement('span')
      node.textContent = names[i]
      const marks = [
        row.hops < 0 ? 'unreachable' : 'step ' + row.hops,
        row.cycle && 'in cycle',
        !row.finishes && 'no exit',
        !row.outgoing && 'end',
      ]
      info.textContent = marks.filter(Boolean).join(' · ')
      if (row.hops < 0 || !row.finishes) li.className = 'warn'
      li.append(node, info)
      list.append(li)
      if (!row.finishes) {
        source.add(new Option(names[i], String(i)))
        if (
          ideal < 0 ||
          (row.hops >= 0 && nodes[ideal].hops < 0) ||
          (row.hops >= 0 && items[ideal].k !== 2 && items[i].k === 2)
        )
          ideal = i
      }
    }
    $('fix-path').hidden = stranded === 0
    $('exit-error').hidden = true
    if (ideal >= 0) source.value = String(ideal)
  }
  function options(first, last) {
    const { items } = current()
    start.replaceChildren()
    end.replaceChildren(new Option('Nearest end', '-1'))
    for (const [i, item] of items.entries()) {
      const label = String(i + 1) + (item.label ? ' · ' + item.label : '')
      for (const select of [start, end]) select.add(new Option(label, String(i)))
    }
    start.value = String(first)
    end.value = String(last)
    describe()
  }
  start.onchange = end.onchange = describe
  $('add-exit').onclick = () => {
    const at = Number(source.value)
    const index = appendExit(at)
    if (index < 0) {
      $('exit-error').textContent = 'Make room for another ellipse and arrow first.'
      $('exit-error').hidden = false
      return
    }
    options(Number(start.value), index)
    $('show-route').focus()
  }
  $('save-route').onclick = () => download(marked, 'marked-path.svg', 'image/svg+xml')
  $('show-route').onclick = () => {
    highlight(result)
    box.close()
  }
  box.onclose = () => {
    if (box.open) return
    $('path-preview').removeAttribute('src')
    result = null
    marked = ''
  }
  return () => {
    const { items, focus } = current()
    if (!items.length) return
    $('path-info').open = false
    options(Math.max(0, focus), -1)
    box.showModal()
  }
}
