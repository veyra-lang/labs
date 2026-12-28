// A revision belongs to a single project, never to the last tab opened.
// A stale writer gets another ID in the same transaction. The first tab's
// work remains available even when both were opened with the same link.
const stores = ['shelf', 'projects', 'pending']
const ident = /^[0-9a-f]{32}$/
function key() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), b =>
    b.toString(16).padStart(2, '0'),
  ).join('')
}
function attach() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('veyra-studio', 1)
    req.onupgradeneeded = () => {
      for (const name of stores) req.result.createObjectStore(name)
    }
    req.onerror = () => reject(req.error)
    req.onblocked = () => reject(Error('Close other editor windows and reload.'))
    req.onsuccess = () => {
      const db = req.result
      db.onversionchange = () => db.close()
      resolve(db)
    }
  })
}
function access(db, mode, body) {
  return new Promise((resolve, reject) => {
    if (!db) throw Error('Local project storage is unavailable.')
    const tx = db.transaction(stores, mode)
    let result, failure
    tx.oncomplete = () => resolve(result)
    tx.onabort = () => reject(failure || tx.error || Error('The project could not be saved.'))
    const objects = Object.fromEntries(stores.map(s => [s, tx.objectStore(s)]))
    const stop = error => {
      failure = error
      tx.abort()
    }
    try {
      body(
        objects,
        v => {
          result = v
        },
        stop,
      )
    } catch (error) {
      stop(error)
    }
  })
}
async function load(db, id) {
  if (!ident.test(id)) throw Error('The saved project address is invalid.')
  const record = await access(db, 'readonly', ({ shelf, projects, pending }, done) => {
    const value = {}
    for (const [name, store] of Object.entries({ info: shelf, data: projects, draft: pending })) {
      const req = store.get(id)
      req.onsuccess = () => {
        value[name] = req.result
      }
    }
    done(value)
  })
  if (!record.info || record.data === undefined)
    throw Error('This project is not saved in this browser.')
  return record
}

export async function library(kind, onSave = () => {}) {
  if (!['stage', 'game'].includes(kind)) throw TypeError('Unknown editor.')
  const db = await attach().catch(() => null)
  const create = info => ({
    id: info?.id ?? null,
    revision: info?.revision ?? 0,
    previous: null,
    hasChange: false,
    busy: false,
    update: null,
    waiting: new Set(),
  })
  let current = create(),
    generation = 0
  const send = (slot, state, other = {}) => {
    if (current === slot) onSave({ state, id: slot.id, ...other })
  }
  async function commit(slot) {
    slot.busy = true
    send(slot, 'saving')
    let branched = false
    let failure
    while (slot.update) {
      const { project, draft } = slot.update
      slot.update = null
      try {
        const result = await access(db, 'readwrite', ({ shelf, projects, pending }, done, stop) => {
          const read = shelf.get(slot.id ?? '')
          read.onsuccess = () => {
            try {
              const copy = slot.id !== null && read.result?.revision !== slot.revision
              const id = copy || !slot.id ? key() : slot.id
              const model = project.format === 'veyra.scene-project.1' ? project.level : project
              const name = model.name
              const info = {
                id,
                kind,
                name,
                time: Date.now(),
                revision: copy ? 1 : slot.revision + 1,
                count: model.nodes?.length ?? model.objects?.length ?? 0,
                draft: typeof draft === 'string',
              }
              if (slot.id !== id || project !== slot.previous) projects.put(project, id)
              if (info.draft) pending.put(draft, id)
              else pending.delete(id)
              if (slot.id === id) shelf.put(info, id)
              else shelf.add(info, id)
              done({ copy, id, revision: info.revision })
            } catch (error) {
              stop(error)
            }
          }
        })
        slot.id = result.id
        slot.revision = result.revision
        slot.previous = project
        branched ||= result.copy
        failure = null
      } catch (error) {
        failure = error
      }
    }
    slot.busy = false
    slot.hasChange = !!failure
    if (failure) send(slot, 'failed', { error: failure })
    else send(slot, 'saved', { branched })
    for (const resolve of slot.waiting) resolve(!failure)
    slot.waiting.clear()
  }
  function flush(signal) {
    const slot = current
    if (!slot.busy) return Promise.resolve(!slot.hasChange)
    if (signal?.aborted) return Promise.resolve(false)
    return new Promise(resolve => {
      const finish = ok => {
        signal?.removeEventListener('abort', cancel)
        resolve(ok)
      }
      const cancel = () => {
        slot.waiting.delete(finish)
        finish(false)
      }
      signal?.addEventListener('abort', cancel, { once: true })
      slot.waiting.add(finish)
    })
  }
  async function list() {
    if (!db) return []
    return access(db, 'readonly', ({ shelf }, done) => {
      const req = shelf.getAll()
      req.onsuccess = () =>
        done(
          req.result
            .filter(r => ident.test(r?.id) && r.kind === kind)
            .sort((a, b) => b.time - a.time),
        )
    })
  }
  return {
    get available() {
      return !!db
    },
    get id() {
      return current.id
    },
    get generation() {
      return generation
    },
    get saving() {
      return current.busy
    },
    get unsaved() {
      return current.hasChange || current.busy
    },
    activate(info) {
      if (info && (!ident.test(info.id) || info.kind !== kind))
        throw Error('This file needs a different editor.')
      current = create(info)
      generation++
    },
    save(project, draft = null) {
      generation++
      current.hasChange = true
      current.update = { project, draft }
      if (!current.busy) commit(current)
    },
    flush,
    list,
    async open(id) {
      if (!id) {
        id = (await list())[0]?.id
        if (!id) return null
      }
      const record = await load(db, id)
      if (record.info.kind !== kind) throw Error('Select this project in the other editor.')
      return record
    },
    async remove(info) {
      if (info.id === current.id) throw Error('A project is still open.')
      return access(db, 'readwrite', ({ shelf, pending, projects }, done, stop) => {
        const req = shelf.get(info.id)
        req.onsuccess = () => {
          if (req.result?.kind !== kind || req.result.revision !== info.revision)
            return stop(Error('The project changed. Open the list again.'))
          shelf.delete(info.id)
          projects.delete(info.id)
          pending.delete(info.id)
          done(true)
        }
      })
    },
  }
}

export function projectLink(id, ru) {
  if (!ident.test(id)) return
  try {
    history.replaceState(null, '', '#draft/' + id + '/' + (ru ? 'ru' : 'en'))
  } catch {}
}

export function projectMenu(container, { shelf, tr, open, clone, issue, name }) {
  const element = (tag, label) => {
    const el = document.createElement(tag)
    if (label) el.textContent = label
    return el
  }
  const action = (title, fn) => {
    const b = element('button', title)
    b.type = 'button'
    b.addEventListener('click', async () => {
      if (b.dataset.busy) return
      b.dataset.busy = '1'
      try {
        await fn(b)
      } catch (e) {
        issue(e)
      } finally {
        delete b.dataset.busy
      }
    })
    return b
  }
  if (!shelf.available) {
    container.append(
      element(
        'p',
        tr(
          'Local storage is unavailable. Download your file before closing this tab.|Нет доступа к хранилищу. Скачай файл перед закрытием.',
        ),
      ),
    )
    return
  }
  const list = element('div')
  list.className = 'local-projects'
  list.id = 'localProjects'
  const title = element('h3', tr('On this device|На этом устройстве'))
  const copy = action(tr('Save a copy|Сделать копию'), async () => clone(name))
  copy.id = 'duplicateProject'
  copy.className = 'bordered'
  const head = element('div')
  head.className = 'row'
  head.append(title, copy)
  container.append(head, list)
  async function paint() {
    await shelf.flush()
    const items = await shelf.list()
    if (!list.isConnected) return
    list.replaceChildren()
    if (!items.length)
      list.append(
        element(
          'p',
          tr(
            'The first edit starts a local draft. Templates open as separate projects.|Первая правка создаст локальный черновик. Каждый шаблон открывается отдельно.',
          ),
        ),
      )
    for (const item of items) {
      const row = element('div')
      row.className = 'project-record'
      const current = shelf.id === item.id
      const select = action('', async button => {
        const generation = shelf.generation
        const data = await shelf.open(item.id)
        if (
          !button.isConnected ||
          !button.closest('dialog[open]') ||
          generation !== shelf.generation
        )
          return
        await open(data)
      })
      select.className = 'project-open'
      select.dataset.local = item.id
      if (current) select.disabled = true
      const time = new Date(item.time).toLocaleString(tr('en|ru'), {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
      select.append(
        element('strong', tr(item.name)),
        element(
          'small',
          time +
            ' · ' +
            item.id.slice(0, 6) +
            ' · ' +
            item.count +
            tr(' objects| объектов') +
            (item.draft ? tr(' · code draft| · черновик кода') : '') +
            (current ? tr(' · open| · открыт') : ''),
        ),
      )
      row.append(select)
      if (!current) {
        const remove = action(tr('Remove|Убрать'), async b => {
          if (!b.dataset.again) {
            b.dataset.again = 'yes'
            b.textContent = tr('Delete locally?|Удалить здесь?')
            b.classList.add('danger')
            b.onblur = () => {
              b.dataset.again = ''
              b.classList.remove('danger')
              b.textContent = tr('Remove|Убрать')
            }
            return
          }
          await shelf.remove(item)
          await paint()
        })
        remove.setAttribute(
          'aria-label',
          tr('Remove local copy of |Убрать локальную копию ') + item.name,
        )
        row.append(remove)
      }
      list.append(row)
    }
  }
  paint().catch(issue)
}

// A working copy can include unfinished source. Keep that text outside
// the executable project. Only the editor offers to apply the draft.
export function workingCopy(data, draft) {
  const limit = data?.format === 'veyra.game.1' ? 196608 : 32768
  if (
    !['veyra.game.1', 'veyra.scene.1', 'veyra.scene-project.1'].includes(data?.format) ||
    typeof draft !== 'string' ||
    draft.length > limit
  )
    throw Error('Invalid Studio working copy.')
  return { format: 'veyra.workspace.1', data, draft }
}
export function unpackCopy(input) {
  if (input?.format !== 'veyra.workspace.1') return { data: input, draft: null }
  return workingCopy(input.data, input.draft)
}
