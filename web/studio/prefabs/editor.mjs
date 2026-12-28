import {
  apply,
  capture,
  detach,
  exportPrefab,
  forget,
  fork,
  importPrefab,
  inspect,
  preview,
  prefabLimits,
} from '../../../packages/engine/prefabs/index.mjs'
import { element as el } from '../panels.mjs'
import { compareFrames } from './preview.mjs'
import { describePlan, differences, bindingSummary } from './details.mjs'
import { placementForm } from './place.mjs'

const $ = id => document.getElementById(id)
const textBox = (id, value) => {
  const input = el('input')
  input.type = 'text'
  input.id = id
  input.value = value
  input.maxLength = 64
  input.required = true
  return input
}
export function field(caption, control) {
  const label = el('label', null, 'pf-field')
  label.append(el('span', caption), control)
  return label
}
export function components(api, { show, issue, close, body, modal, save, legacy }) {
  const { doc, tr } = api
  let dispose,
    serial = 0
  function clear() {
    serial++
    dispose?.()
    dispose = null
  }
  // The close event is queued. A keyboard shortcut can reopen the same
  // dialog before it arrives, with a different picker or preview.
  modal.addEventListener('close', () => {
    if (!modal.open) clear()
  })
  function run(fn) {
    $('modalError')?.remove()
    try {
      return fn()
    } catch (error) {
      issue(error)
    }
  }
  function button(id, label, fn, style = '') {
    const b = el('button', tr(label), style)
    if (id) b.id = id
    b.type = 'button'
    b.onclick = () => run(fn)
    return b
  }
  function row(...children) {
    const group = el('div', null, 'pf-actions')
    group.append(...children)
    return group
  }
  function paragraph(copy) {
    return el('p', tr(copy), 'pf-copy')
  }
  function screen(title, back) {
    clear()
    show(title)
    const host = el('div')
    host.id = 'components'
    body.append(host)
    if (back) {
      const b = button('pfBack', 'Back|Назад', back, 'pf-back')
      b.prepend(api.icon('previous'))
      host.append(b)
    }
    const heading = $('modalHeading')
    heading.tabIndex = -1
    heading.focus({ preventScroll: true })
    return host
  }
  function commit(project, id) {
    if (!api.commitProject(project, id)) return false
    $('filter').value = ''
    api.select(doc.id)
    return true
  }
  function saveComponent(template) {
    const data = exportPrefab(doc.project, template.id)
    save(JSON.stringify(data), template.id + '.prefab.json', 'application/json')
  }
  function partName(n) {
    return n.name + ' · ' + n.id
  }
  function mark() {
    const control = $('prefabs')
    if (!control) return
    const names = new Map((doc.linked?.templates ?? []).map(t => [t.id, t.name]))
    const roots = new Map((doc.linked?.instances ?? []).map(c => [c.root, names.get(c.template)]))
    const membership = new Map()
    if (roots.size)
      for (const n of doc.objects) {
        const component = roots.get(n.id) ?? membership.get(n.parent)
        if (component) membership.set(n.id, component)
      }
    for (const node of $('objects').querySelectorAll('[data-node]')) {
      const id = node.dataset.node
      if (!membership.has(id)) continue
      node.dataset.component = roots.has(id) ? 'root' : 'part'
      node.title += ' · ' + tr('Component |Компонент ') + membership.get(id)
    }
    control.classList.toggle('pf-active', membership.has(doc.id))
    control.title = membership.has(doc.id)
      ? membership.get(doc.id) + ' · G'
      : tr('Linked components · G|Связанные компоненты · G')
  }
  function validateEditing() {
    if (api.playing) throw Error(tr('Stop play before editing components.|Сначала останови игру.'))
  }
  function addFile(data) {
    validateEditing()
    const next = importPrefab(doc.project, data)
    if (commit(next)) open(next.templates.at(-1).id)
  }
  function upload(host) {
    const picker = el('input')
    picker.id = 'pfFile'
    picker.type = 'file'
    picker.hidden = true
    picker.accept = 'application/json,.json'
    const first = serial
    let pending = 0
    picker.onchange = async () => {
      const file = picker.files[0]
      picker.value = ''
      if (!file) return
      const request = ++pending
      const active = () => first === serial && request === pending && host.isConnected && modal.open
      try {
        if (file.size > prefabLimits.fileBytes)
          throw Error(tr('Choose a component under 6 MiB.|Выбери файл компонента до 6 МиБ.'))
        const data = await file.text()
        if (active()) addFile(data)
      } catch (error) {
        if (active()) issue(error)
      }
    }
    host.append(picker)
    return button(
      'pfImport',
      'Import component|Импорт компонента',
      () => picker.click(),
      'bordered',
    )
  }
  function make(host) {
    const builder = el('form', null, 'pf-capture')
    const source = el('select')
    source.id = 'pfSource'
    const name = textBox('pfName', '')
    const current = doc.linked?.instances ?? []
    const claimed = new Set(current.map(c => c.root))
    const nodes = doc.objects
    const by = new Map(nodes.map(n => [n.id, n]))
    const nested = new Set()
    // Do not offer a branch containing a player or another linked copy.
    for (const n of nodes) {
      if (claimed.has(n.parent)) claimed.add(n.id)
      if (n.kind === 'player' || claimed.has(n.id))
        for (let v = n; v; v = by.get(v.parent)) nested.add(v.id)
    }
    const free = nodes.filter(n => !nested.has(n.id))
    if (!free.length) return
    for (const n of free) source.add(new Option(partName(n), n.id))
    source.value = (
      free.find(n => n.id === doc.id) ??
      free.find(n => n.kind === 'group') ??
      free[0]
    ).id
    source.onchange = () => {
      name.value = by.get(source.value).name
    }
    source.onchange()
    const create = button('pfCreate', 'Create component|Создать компонент', () => {}, 'primary')
    create.type = 'submit'
    builder.onsubmit = event => {
      event.preventDefault()
      run(() => {
        const next = capture(doc.project, source.value, name.value)
        if (commit(next, source.value)) open()
      })
    }
    builder.append(
      field(tr('Object and its children|Объект с дочерними деталями'), source),
      field(tr('Component name|Название компонента'), name),
      create,
    )
    host.append(builder)
  }
  function confirm(title, copy, execute) {
    const host = screen(title, open)
    host.append(
      paragraph(copy),
      row(
        button('pfCancel', 'Cancel|Отмена', open, 'bordered'),
        button(
          'pfConfirm',
          title,
          () => {
            if (commit(execute())) open()
          },
          'danger',
        ),
      ),
    )
  }
  function branch(instance, template) {
    const host = screen('Save a variant|Сохранить вариант', open)
    const name = textBox(
      'pfVariantName',
      (template.name.slice(0, 48) + tr(' variant| · вариант')).trim(),
    )
    const form = el('form', null, 'pf-variant')
    const keep = button('pfFork', 'Save variant|Сохранить вариант', () => {}, 'primary')
    keep.type = 'submit'
    form.append(field(tr('Variant name|Название варианта'), name), keep)
    form.onsubmit = event => {
      event.preventDefault()
      run(() => {
        if (commit(fork(doc.project, instance.root, name.value), instance.root)) open()
      })
    }
    host.append(
      paragraph(
        'This copy becomes the first of a separate component. Its future changes stay separate from the original.|Эта копия станет образцом нового компонента. В дальнейшем у него и исходного компонента будут независимые правки.',
      ),
      form,
    )
    name.focus()
    name.select()
  }
  function review(command, back) {
    const report = preview(doc.project, command)
    const title = {
      place: 'Place copies|Расстановка копий',
      publish: 'Update the component|Обновление компонента',
      revert: 'Restore this copy|Восстановление копии',
      bind: 'Change bindings|Изменение связей',
    }[report.kind]
    const host = screen(title, back)
    const controls = el('div', null, 'pf-actions pf-controls')
    host.append(controls)
    const pane = el('div', null, 'pf-screen')
    host.append(pane)
    dispose = compareFrames({ api, host: pane, report, controls, button })
    const notes = el('div', null, 'pf-notes')
    describePlan(notes, report, tr)
    host.append(notes)
    const accept = button(
      'pfApply',
      report.kind === 'place' ? 'Place copies|Поставить копии' : 'Apply changes|Применить',
      () => {
        const next = apply(doc.project, report)
        if (!commit(next, report.selection)) return
        close()
        api.select(report.selection, true)
        if (command.kind === 'place') api.view.recenter(doc.world(report.selection))
        api.dirty()
        api.message(
          tr(
            command.kind === 'place'
              ? 'Copies placed.|Копии добавлены.'
              : 'Changes applied.|Изменения применены.',
          ),
          false,
          1450,
        )
      },
      'primary',
    )
    const bottom = row(button('pfCancel', 'Cancel|Отмена', open, 'bordered'), accept)
    bottom.classList.add('pf-sticky')
    host.append(bottom)
  }
  function place(template, instance, bind = false) {
    const host = screen(bind ? 'Connections|Связи' : 'Place copies|Расставить копии', open)
    host.append(el('h3', template.name))
    const resume = () => {
      const placeholder = screen(bind ? 'Connections|Связи' : 'Place copies|Расставить копии', open)
      placeholder.replaceWith(host)
    }
    placementForm({
      api,
      host,
      template,
      instance,
      bind,
      button,
      field,
      review: command => run(() => review(command, resume)),
    })
  }
  function selected(host, owner) {
    const { template, instance, overrides } = owner
    const title = el('h3', template.name)
    title.append(el('small', 'v' + template.version))
    const label = el('p', tr('Selected copy |Выбрана копия ') + instance.root, 'pf-mono')
    const group = el('div', null, 'pf-owner')
    group.append(title, label)
    if (overrides.length) {
      differences(
        group,
        tr('Edits to this copy|Правки этой копии'),
        overrides,
        tr,
        overrides.length <= 2,
      )
    } else
      group.append(
        paragraph(
          'Edit any part in the inspector. Moving the root only moves this copy.|Меняй детали в панели свойств. Если перенести корневой объект, сдвинется только эта копия.',
        ),
      )
    const shared = el('input')
    shared.id = 'pfShareTargets'
    shared.type = 'checkbox'
    const share = el('label', null, 'pf-check')
    share.append(
      shared,
      document.createTextNode(
        tr('Use new external targets for every copy|Подключить все копии к новым внешним объектам'),
      ),
    )
    if (overrides.some(change => change.field === 'actions' || change.field === 'added'))
      group.append(share)
    const send = button(
      'pfPublish',
      'Update all|Обновить все',
      () => review({ kind: 'publish', root: instance.root, shareNewTargets: shared.checked }, open),
      'bordered',
    )
    const reset = button(
      'pfRevert',
      'Restore|Сбросить',
      () => review({ kind: 'revert', root: instance.root }, open),
      'bordered',
    )
    send.disabled = reset.disabled = !overrides.length
    group.append(
      row(
        button(
          'pfPlace',
          'Place copies|Расставить копии',
          () => place(template, instance),
          'primary',
        ),
        send,
        reset,
      ),
    )
    group.append(
      row(
        button('pfVariant', 'Save variant|Сохранить вариант', () => branch(instance, template)),
        button('pfDetach', 'Unlink this copy|Отвязать копию', () =>
          confirm(
            'Unlink this copy|Отвязать копию',
            'Every object stays in place. Changes to the component will no longer affect this copy.|Все объекты останутся на месте. Изменения компонента больше не затронут эту копию.',
            () => detach(doc.project, instance.root),
          ),
        ),
      ),
    )
    if (template.ports.length || instance.channels.length) {
      const connections = el('div', null, 'pf-wire')
      connections.append(
        bindingSummary(instance, doc.level.nodes, tr),
        button(
          'pfBind',
          'Edit bindings|Настроить связи',
          () => place(template, instance, true),
          'bordered',
        ),
      )
      group.append(connections)
    }
    host.append(group)
  }
  function libraryEntry(host, template, active) {
    const copies = doc.linked.instances.filter(c => c.template === template.id)
    const entry = el('section', null, 'pf-entry')
    entry.dataset.template = template.id
    if (active) entry.classList.add('pf-current')
    const heading = el('h4', template.name)
    heading.append(el('small', 'v' + template.version))
    const info = [
      tr('Parts |Детали ') + template.nodes.length,
      tr('Copies |Копии ') + copies.length,
    ]
    if (template.actions.length) info.push(tr('Rules |События ') + template.actions.length)
    entry.append(heading, el('p', info.join(' · '), 'pf-mono'))
    const placeCopy = button(null, 'Place|Вставить', () => place(template, copies[0]), 'bordered')
    placeCopy.dataset.place = template.id
    const download = button(null, 'Export JSON|Скачать JSON', () => saveComponent(template))
    download.dataset.saveComponent = template.id
    const remove = button(
      null,
      'Remove|Удалить',
      () =>
        confirm(
          'Remove component|Удалить компонент',
          'Its existing objects stay in the scene as independent copies. The component leaves this library.|Объекты останутся в сцене как независимые копии. Компонент исчезнет из библиотеки.',
          () => forget(doc.project, template.id),
        ),
      'danger',
    )
    remove.dataset.dropTemplate = template.id
    entry.append(row(placeCopy, download, remove))
    if (copies.length) {
      const select = el('select')
      select.setAttribute('aria-label', tr('Find copy of |Найти копию ') + template.name)
      select.dataset.jump = template.id
      const byId = new Map(doc.level.nodes.map(n => [n.id, n]))
      for (const copy of copies) select.add(new Option(partName(byId.get(copy.root)), copy.root))
      if (active) select.value = active
      const go = button(
        null,
        'Show in scene|На сцене',
        () => {
          close()
          $('filter').value = ''
          api.select(select.value, true)
          api.focus(select.value)
        },
        'bordered',
      )
      go.dataset.showCopy = template.id
      entry.append(row(select, go))
    }
    host.append(entry)
  }
  function open(recent) {
    if (api.playing) {
      api.message(tr('Stop play before editing components.|Сначала останови игру.'), true)
      return
    }
    const host = screen('Components|Компоненты')
    const owner = doc.linked ? inspect(doc.project, doc.id) : null
    if (owner && !recent) selected(host, owner)
    else if (!recent) {
      host.append(
        paragraph(
          'Start with a platform, a group or a single object. Place linked copies, then update them together or keep local edits.|Выбери платформу, группу или отдельный объект. Связанные копии можно обновлять вместе, сохраняя правки каждой.',
        ),
      )
      make(host)
    }
    const templates = doc.linked?.templates ?? []
    if (templates.length) host.append(el('h3', tr('Project library|Библиотека проекта')))
    const action = upload(host)
    const tools = row(action)
    if (owner || recent)
      tools.append(
        button(
          'pfNew',
          'New component|Новый компонент',
          () => {
            const page = screen('New component|Новый компонент', open)
            make(page)
            if (!page.querySelector('form'))
              page.append(
                paragraph(
                  'Add a new object outside a linked copy first.|Сначала добавь объект вне связанных копий.',
                ),
              )
          },
          'bordered',
        ),
      )
    host.append(tools)
    if (recent)
      host.append(
        el(
          'p',
          tr(
            'Imported. Place the new component where you need it.|Импорт завершён. Выбери место для нового компонента.',
          ),
          'pf-outcome',
        ),
      )
    for (const template of [...templates].reverse())
      libraryEntry(host, template, owner?.template.id === template.id ? owner.instance.root : null)
    legacy()
  }
  return { open, mark, addFile }
}
