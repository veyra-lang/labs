import { download } from '../paint.mjs'

const sequence = (n, fn) => Array.from({ length: n }, (_, i) => fn(i))
export const lifted = mask => sequence(16, i => i + 1).filter(n => mask & (1 << (n - 1)))

// Rising-shed liftplan interchange. Shaft, end and pick numbers in WIF start at one.
// https://asunder.co/app/bower/articles/wif-file-specification#11-2-liftplan-mode
export function wif(a, shafts, palette) {
  if (a.collisions.some(v => v !== 0)) throw Error('Resolve conflicting lifts before export')
  const sections = {
    'COLOR PALETTE': ['Entries=2', 'Range=0,255'],
    WEAVING: ['Shafts=' + shafts, 'Treadles=0', 'Rising Shed=true'],
    WARP: ['Threads=16', 'Color=1', 'Units=Centimeters'],
    WEFT: ['Threads=16', 'Color=2', 'Units=Centimeters'],
    'COLOR TABLE': palette.map(
      (hex, i) => i + 1 + '=' + [1, 3, 5].map(j => parseInt(hex.slice(j, j + 2), 16)).join(','),
    ),
    THREADING: sequence(16, i => i + 1 + '=' + (a.threading[i] + 1)),
    LIFTPLAN: sequence(16, i => i + 1 + '=' + lifted(a.lifts[i]).join(',')),
    'WARP COLORS': sequence(16, i => i + 1 + '=1'),
    'WEFT COLORS': sequence(16, i => i + 1 + '=2'),
  }
  return [
    '[WIF]',
    'Version=1.1',
    'Date=April 20, 1997',
    'Developers=WIF Working Group',
    'Source Program=Veyra Handloom',
    '',
    '[CONTENTS]',
    ...Object.keys(sections).map(name => name + '=true'),
    ...Object.entries(sections).flatMap(([name, lines]) => ['', '[' + name + ']', ...lines]),
    '',
  ].join('\r\n')
}

export function loomPanel(app, { remember, customize, palette }) {
  const { a, e, get, tr } = app
  const dialog = document.createElement('dialog')
  dialog.id = 'draft'
  dialog.setAttribute('aria-labelledby', 'draft-title')
  app.markup(
    dialog,
    tr => `<div class="draft-controls">
    <strong id="draft-title">${tr('Заправка станка', 'Set up the loom')}</strong>
    <button id="draft-close">${tr('Готово', 'Done')}</button>
  </div>
  <div class="draft-body">
    <p>${tr('Каждая рама поднимает сразу все продетые через неё нити основы. Две нити можно поместить на одну раму, если они поднимаются в одних и тех же рядах.', 'A shaft lifts all its warp ends at once. Two ends can share a shaft when every row asks for the same lift.')}</p>
    <div class="draft-controls">
      <label>${tr('Рам на станке', 'Loom shafts')} <select id="shafts"></select></label>
      <button id="optimize">${tr('Подобрать рамы', 'Fit to pattern')}</button>
      <button id="regroup">${tr('Автозаправка', 'Auto-thread')}</button>
    </div>
    <div id="draft-warning" role="status"></div>
    <h3>${tr('Основа · слева направо', 'Threading · left to right')}</h3>
    <div id="ends"></div>
    <h3>${tr('Подъём рам · сверху вниз', 'Lift plan · top to bottom')}</h3>
    <div class="draft-controls pick-nav">
      <button id="pick-prev" aria-label="${tr('Предыдущий ряд', 'Previous pick')}">←</button>
      <b id="pick"></b>
      <button id="pick-next" aria-label="${tr('Следующий ряд', 'Next pick')}">→</button>
      <span id="lift"></span>
    </div>
    <div class="draft-overflow">
      <table id="lift-grid"><thead></thead><tbody></tbody></table>
    </div>
    <p>${tr(
      '× означает, что одна рама должна оказаться в двух положениях одновременно. Числа учитывают высоту, заданную большинством нитей. При равенстве рама остаётся внизу.',
      'An × asks one shaft to be up and down at once. Proposed lifts follow the majority on that shaft, with ties left down.',
    )}</p>
    <p id="draft-risk"></p>
  </div>
  <div class="draft-controls">
    <button id="repair"></button>
    <button id="wif" class="action">${tr('План', 'Lift plan')} ↓ WIF</button>
  </div>`,
  )
  document.body.append(dialog)
  const $ = s => dialog.querySelector(s)
  dialog.onkeydown = ev => ev.stopPropagation()
  let row = 0
  const budget = $('#shafts')
  for (let i = 2; i <= 16; i++) budget.add(new Option(String(i), i))
  const inputs = sequence(16, i => {
    const label = document.createElement('label')
    label.textContent = String(i + 1)
    const sel = document.createElement('select')
    sel.id = 'end-' + i
    app.localize(() => {
      sel.setAttribute('aria-label', tr('Нить ', 'Warp end ') + (i + 1))
    })
    sel.onchange = () => {
      remember()
      e.rethread(i, +sel.value)
      render()
    }
    label.append(sel)
    $('#ends').append(label)
    return sel
  })
  const pick = () => {
    const shafts = lifted(a.lifts[row]).join(' · ')
    const conflicting = lifted(a.collisions[row]).join(' · ')
    $('#pick').textContent = tr('Ряд ', 'Pick ') + (row + 1) + ' / 16'
    $('#lift').textContent = conflicting
      ? tr('Конфликт рам ', 'Conflicting shafts ') + conflicting
      : tr('Подними ', 'Lift ') + (shafts || '—')
    for (const [j, tr] of Array.from($('#lift-grid tbody').rows).entries()) {
      tr.classList.toggle('chosen-pick', j === row)
      tr.querySelector('button').setAttribute('aria-pressed', String(j === row))
    }
    for (const [i, sel] of inputs.entries()) {
      const bit = 1 << a.threading[i]
      sel.classList.toggle('clash', !!(a.collisions[row] & bit))
      sel.classList.toggle('up', !!(a.lifts[row] & bit))
    }
  }
  function captions() {
    const need = get('required'),
      clashes = get('clashes')
    const warn = $('#draft-warning')
    warn.classList.toggle('conflict', !!clashes)
    warn.textContent =
      tr('Минимум рам ', 'Minimum shafts ') +
      need +
      '   ·   ' +
      tr('Конфликтов ', 'Conflicts ') +
      clashes +
      '   ·   ' +
      (get('automatic') ? tr('Авто', 'Auto') : tr('Ручная заправка', 'Manual'))
    $('#draft-risk').textContent = get('full')
      ? tr(
          'Есть нить без зацепления. Измени узор перед экспортом.',
          'An unbound thread crosses the entire repeat. Change the pattern before export.',
        )
      : tr('Максимальная протяжка ', 'Longest float ') +
        get('longest') +
        tr('. Проверь натяжение на пробном образце.', '. Check the tension with a sample.')
    $('#wif').disabled = !!(clashes || get('full'))
    $('#repair').hidden = !clashes
    $('#repair').textContent = tr('Изменить пересечения · ', 'Change crossings · ') + get('edits')
  }
  function describeCell(cell) {
    cell.setAttribute(
      'aria-label',
      cell.classList.contains('clash')
        ? tr('Конфликт', 'Conflict')
        : cell.classList.contains('up')
          ? tr('Вверх', 'Lift')
          : tr('Вниз', 'Down'),
    )
  }
  app.localize(() => {
    if (!dialog.open) return
    captions()
    pick()
    for (const [j, line] of Array.from($('tbody').rows).entries()) {
      line.querySelector('button').setAttribute('aria-label', tr('Ряд ', 'Pick ') + (j + 1))
      for (const cell of [...line.cells].slice(1)) describeCell(cell)
    }
  })
  function render() {
    const n = get('shafts')
    budget.value = n
    captions()
    for (const [i, sel] of inputs.entries()) {
      if (sel.options.length !== n)
        sel.replaceChildren(...sequence(n, k => new Option(String(k + 1), k)))
      sel.value = a.threading[i]
    }
    const header = $('thead')
    const body = $('tbody')
    header.replaceChildren()
    const heading = header.insertRow()
    for (const name of ['№', ...sequence(n, i => i + 1)]) {
      const th = document.createElement('th')
      th.scope = 'col'
      th.textContent = name
      heading.append(th)
    }
    body.replaceChildren()
    for (let j = 0; j < 16; j++) {
      const line = body.insertRow()
      const button = document.createElement('button')
      button.textContent = j + 1
      button.setAttribute('aria-label', tr('Ряд ', 'Pick ') + (j + 1))
      line.insertCell().append(button)
      line.onclick = () => {
        row = j
        pick()
      }
      for (let i = 0; i < n; i++) {
        const cell = line.insertCell()
        const conflict = !!(a.collisions[j] & (1 << i))
        const up = !!(a.lifts[j] & (1 << i))
        cell.classList.toggle('clash', conflict)
        cell.classList.toggle('up', up)
        cell.textContent = conflict ? '×' : up ? '↑' : '·'
        describeCell(cell)
      }
    }
    pick()
  }
  const assign = n => {
    remember()
    e.loom(n)
    render()
  }
  budget.onchange = () => assign(+budget.value)
  $('#optimize').onclick = () => assign(get('required'))
  $('#regroup').onclick = () => assign(get('shafts'))
  $('#pick-prev').onclick = () => {
    row = (row + 15) % 16
    pick()
  }
  $('#pick-next').onclick = () => {
    row = (row + 1) % 16
    pick()
  }
  $('#repair').onclick = () => {
    remember()
    e.repair()
    customize()
    render()
  }
  $('#wif').onclick = () => download(wif(a, get('shafts'), palette()), 'handloom.wif', 'text/plain')
  $('#draft-close').onclick = () => dialog.close()
  return () => {
    row = 0
    render()
    dialog.showModal()
  }
}
