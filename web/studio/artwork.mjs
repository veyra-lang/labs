import {
  assetInfo,
  assetBytes,
  importAsset,
  assetLimits,
} from '../../packages/engine/assets/index.mjs'
import { preview } from '../../packages/engine/assets/raster.mjs'
import { element as el, button } from './panels.mjs'
import { save } from './export.mjs'
import { clipEditor } from './artwork-clips.mjs'
import { harbourTern } from './artwork-tern.mjs'

const $ = id => document.getElementById(id)
const accept = '.glb,.gltf,.png,image/png,model/gltf-binary,model/gltf+json'
const storage = n =>
  n < 1024
    ? n + ' B'
    : n < 1048576
      ? (n / 1024).toFixed(1) + ' KiB'
      : (n / 1048576).toFixed(2) + ' MiB'

export function artwork(api, { show, issue, close, body, modal }) {
  const { doc, tr } = api
  const configure = clipEditor(api, { show, issue, close, body, modal })
  let courier
  function animatedHero() {
    const file = (courier ??= importAsset(harbourTern(), { id: 'tern', name: 'harbour-tern.glb' }))
    const card = el('section', null, 'artCourier')
    const canvas = el('canvas')
    canvas.width = 208
    canvas.height = 192
    canvas.setAttribute('aria-hidden', 'true')
    preview(file, canvas)
    const details = el('div')
    const tryIt = button(
      tr('Try an animated hero|Пример с анимацией'),
      () => {
        const actor = doc.level.nodes.find(n => n.kind === 'player')
        configure(
          file,
          { index: 0, moving: 1, airborne: 2, face: true },
          {
            hero: true,
            assign: settings => {
              const changed = api.placeArtwork(file, true, undefined, {
                target: actor.id,
                clip: settings,
                scale: 1.28,
              })
              if (changed) {
                api.focus(actor.id)
                api.view.zoom = Math.max(api.view.zoom, 2.4)
              }
              return changed
            },
          },
        )
      },
      null,
      'bordered',
    )
    tryIt.id = 'tryTern'
    details.append(
      el('strong', tr('Harbour tern|Почтовая крачка')),
      el(
        'small',
        tr('Four clips and 14 joints in one GLB.|Четыре движения и 14 суставов в одном GLB.'),
      ),
      tryIt,
    )
    card.append(canvas, details)
    return card
  }
  function editClip() {
    if (api.playing) return
    const n = doc.selection
    const file = doc.level.assets?.find(f => f.id === n.asset)
    if (file && assetInfo(file).clips.length) configure(file, n.clip)
  }
  let importing = false,
    revision = 0
  modal.addEventListener('close', () => {
    if (modal.open) return
    revision++
    importing = false
  })

  function place(source, attach = false, point) {
    const file = typeof source === 'string' ? doc.level.assets.find(f => f.id === source) : source
    if (file && assetInfo(file).clips.length) {
      configure(
        file,
        { index: 0 },
        {
          actor: attach && doc.selection.kind === 'player',
          assign: settings => api.placeArtwork(source, attach, point, { clip: settings }),
        },
      )
    } else if (api.placeArtwork(source, attach, point) || attach) close()
  }

  async function importFile(file, { replace, attach = false, point } = {}) {
    if (!file || importing) return
    if (api.playing) {
      api.message(tr('Stop play before importing artwork.|Для импорта останови игру.'))
      return
    }
    const request = ++revision,
      version = doc.revision
    const inModal = modal.open
    const busy = el('p', tr('Reading local artwork…|Проверяем файл…'), 'note')
    if (inModal) {
      busy.setAttribute('role', 'status')
      body.prepend(busy)
    }
    importing = true
    try {
      if (!/\.(png|glb|gltf)$/i.test(file.name))
        throw Error(tr('Choose a PNG, GLB or glTF file.|Выбери файл PNG, GLB или glTF.'))
      if (file.size > assetLimits.fileBytes)
        throw Error(tr('Use a file up to 6 MiB.|Выбери файл до 6 МиБ.'))
      const data = await file.arrayBuffer()
      if (
        request !== revision ||
        (inModal && (!modal.open || !busy.isConnected)) ||
        version !== doc.revision
      )
        return
      const record = importAsset(data, { id: replace ?? 'art1', name: file.name })
      if (!/\.gltf$/i.test(file.name) && !file.name.toLowerCase().endsWith('.' + record.kind))
        throw Error(
          tr(
            'The extension does not match the file contents.|Расширение не совпадает с форматом файла.',
          ),
        )
      if (replace) {
        api.changeArtwork(() => doc.replaceAsset(replace, record))
        close()
      } else place(record, attach, point)
    } catch (error) {
      if (request !== revision) return
      if (inModal && modal.open) issue(error)
      else api.message(api.errorText(error), true)
    } finally {
      busy.remove()
      if (request === revision) importing = false
    }
  }

  function browse(options = {}) {
    if (importing) return
    body.querySelector('#assetFile')?.remove()
    const input = el('input')
    input.hidden = true
    input.id = 'assetFile'
    input.type = 'file'
    input.accept = accept
    input.onchange = () => {
      const file = input.files[0]
      input.remove()
      importFile(file, options)
    }
    input.oncancel = () => input.remove()
    body.append(input)
    input.click()
  }

  function picker(attach = false) {
    const text = attach
      ? tr('Use PNG, GLB or glTF|Назначить PNG, GLB или glTF')
      : tr('Import PNG, GLB or glTF|Добавить PNG, GLB или glTF')
    const pick = button(text, () => browse({ attach }), 'art', 'artPick bordered')
    pick.id = 'importAsset'
    return pick
  }

  function removeRow(file, total, card) {
    card.querySelector('.assetWarning')?.remove()
    const wrap = el('div', null, 'assetWarning')
    const prompt = total
      ? tr(
          'Restore the built-in appearance on these objects and remove the file?|Вернуть объектам исходный вид и убрать файл?',
        )
      : tr('Remove this file from the scene?|Убрать этот файл из сцены?')
    const confirm = button(
      tr('Remove file|Убрать файл'),
      () => {
        try {
          api.changeArtwork(() => doc.removeAsset(file.id))
          library()
        } catch (error) {
          issue(error)
        }
      },
      'delete',
      'danger bordered',
    )
    confirm.dataset.artAction = 'confirm'
    const cancel = button(tr('Cancel|Отмена'), () => wrap.remove())
    const actions = el('div', null, 'row')
    actions.append(confirm, cancel)
    wrap.append(el('p', prompt), actions)
    card.append(wrap)
    cancel.focus()
    wrap.scrollIntoView({ block: 'nearest' })
  }

  function library(attach = false) {
    const target = doc.selection
    attach = !!attach && target.kind !== 'group'
    show(attach ? 'Change appearance|Изменить вид' : 'Artwork|Файлы сцены')
    const files = doc.level.assets ?? []
    const sum = files.reduce((total, file) => total + assetInfo(file).packedBytes, 0)
    const head = el('div', null, 'artTop')
    const note = attach
      ? tr(
          'Change appearance only. Collision bounds and rules stay in place.|Изменится только внешний вид. Границы столкновений и правила сохранятся.',
        )
      : tr(
          'Import as scenery, or use a file on an existing object.|Добавь декорацию или назначь файл существующему объекту.',
        )
    head.append(picker(attach), el('p', note, 'note'))
    const limits = el(
      'small',
      tr(
        'Up to 6 MiB. Embed geometry and PNG textures. Studio packs .gltf into GLB. Sprite edges up to 2,048 px.|Файл до 6 МиБ. Встрой геометрию и текстуры PNG. Studio упакует .gltf в GLB. Сторона спрайта до 2048 пикселей.',
      ),
    )
    head.append(limits)
    body.append(head)
    const stats = el('div', null, 'artLimits')
    const label = el('span', tr('Packed into scene|В сцене после сжатия'))
    const amount = el('span', storage(sum) + ' / 2 MiB')
    const meter = el('meter')
    meter.min = 0
    meter.max = assetLimits.packedBytes
    meter.value = sum
    meter.setAttribute('aria-label', label.textContent)
    stats.append(label, amount, meter)
    body.append(stats)
    if (
      (!attach || target.kind === 'player') &&
      !files.some(item => item.name === 'harbour-tern.glb' && assetInfo(item).clips.length === 4)
    )
      body.append(animatedHero())
    for (const file of files) {
      const stat = assetInfo(file)
      const total = doc.level.nodes.filter(n => n.asset === file.id).length
      const info = el('article', null, 'artItem')
      info.dataset.art = file.id
      const summary = el('div', null, 'artSummary')
      const canvas = el('canvas')
      canvas.width = 160
      canvas.height = 148
      canvas.setAttribute('aria-label', file.name)
      canvas.setAttribute('role', 'img')
      const detail = el('div')
      const amount =
        file.kind === 'glb'
          ? stat.triangles.toLocaleString('en-US') + tr(' triangles| треугольников')
          : stat.width + ' × ' + stat.height + ' px'
      detail.append(
        el('strong', file.name),
        el('small', file.kind.toUpperCase() + ' · ' + amount),
        el('small', storage(stat.packedBytes) + ' · ' + tr('Used by |Объектов ') + total),
      )
      if (stat.clips.length)
        detail.append(
          el(
            'small',
            tr('Clips |Клипы ') + stat.clips.length + ' · ' + tr('Joints |Суставы ') + stat.joints,
          ),
        )
      const retrieve = button(
        '',
        () =>
          save(
            assetBytes(file),
            file.name.toLowerCase().endsWith('.' + file.kind)
              ? file.name
              : file.name + '.' + file.kind,
            file.kind === 'glb' ? 'model/gltf-binary' : 'image/png',
          ),
        'save',
      )
      retrieve.title = tr('Save original file|Скачать исходный файл')
      retrieve.setAttribute('aria-label', retrieve.title + ' ' + file.name)
      retrieve.dataset.artAction = 'download'
      summary.append(canvas, detail, retrieve)
      const actions = el('div', null, 'artActions')
      const task = (id, description, fn, className) => {
        const b = button(
          tr(description),
          () => {
            try {
              fn()
            } catch (err) {
              issue(err)
            }
          },
          null,
          className,
        )
        b.dataset.artAction = id
        return b
      }
      const add = task('place', 'Place|На сцену', () => place(file.id), 'bordered')
      const use = task(
        'attach',
        'Apply to selection|На объект',
        () => place(file.id, true),
        'bordered',
      )
      use.disabled = target.kind === 'group' || target.asset === file.id
      use.title =
        target.kind === 'group'
          ? tr('Select a child object first.|Выбери объект внутри группы.')
          : target.name
      const swap = task('replace', 'Replace|Заменить', () => browse({ replace: file.id }))
      const drop = task('remove', 'Remove|Убрать', () => removeRow(file, total, info), 'danger')
      actions.append(...(attach ? [use, add] : [add, use]), swap, drop)
      info.append(summary, actions)
      body.append(info)
      preview(file, canvas)
    }
    if (!files.length)
      body.append(
        el(
          'p',
          tr(
            'The game carries its own copies of these files and works offline.|Копии файлов останутся внутри игры. Она будет работать без сети.',
          ),
          'note',
        ),
      )
  }

  function handleDrop(event) {
    event.preventDefault()
    const files = event.dataTransfer?.files
    if (files?.length !== 1) {
      api.message(
        tr('Drop one local PNG, GLB or glTF.|Перетащи один локальный PNG, GLB или glTF.'),
        true,
      )
      return
    }
    const box = $('canvas').getBoundingClientRect()
    const point = api.view.point(event.clientX - box.x, event.clientY - box.y, 0)
    if (point)
      for (const axis of ['x', 'y', 'z']) point[axis] = Math.round(point[axis] * 1000) / 1000
    importFile(files[0], { point })
  }
  $('canvas').addEventListener('dragover', event => {
    event.preventDefault()
    if (event.dataTransfer) event.dataTransfer.dropEffect = api.playing ? 'none' : 'copy'
  })
  $('canvas').addEventListener('drop', handleDrop)
  return { library, picker, editClip }
}
