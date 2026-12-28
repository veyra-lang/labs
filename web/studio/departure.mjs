import { workingCopy } from './library.mjs'

// A project replacement is one operation. Keep the current document, VM,
// undo history, pending code and library slot intact until the last write
// commits, or the author explicitly decides to leave without it.
export function departure({ root, shelf, tr, pause, project, draft, download }) {
  const box = document.createElement('dialog')
  box.id = 'unsaved'
  box.setAttribute('aria-labelledby', 'unsavedTitle')
  box.setAttribute('aria-describedby', 'unsavedBody')
  box.innerHTML =
    '<h2 id="unsavedTitle"></h2><p id="unsavedBody"></p><p id="backupNotice" role="status" hidden></p><div><button id="keepEditing" autofocus></button><button id="backupWork"></button><button id="leaveProject"></button></div>'
  document.body.append(box)
  const $ = id => box.querySelector('#' + id)
  const leave = $('leaveProject'),
    stay = $('keepEditing'),
    backup = $('backupWork'),
    notice = $('backupNotice')
  let pending = null,
    allowed = null
  function display(state) {
    box.dataset.state = state
    const slow = state === 'slow'
    const saved = state === 'saved'
    const failed = state === 'failed'
    $('unsavedTitle').textContent = tr(
      saved
        ? 'Saved locally|Проект сохранён'
        : failed
          ? 'Local save failed|Не удалось сохранить проект'
          : slow
            ? 'Saving is taking longer|Сохранение занимает больше времени'
            : 'Saving this project…|Сохраняю текущий проект…',
    )
    $('unsavedBody').textContent = tr(
      saved
        ? 'Your project is saved on this device. You can continue.|Проект сохранён на устройстве. Можно продолжить.'
        : slow
          ? 'The write may still finish. Download a backup before leaving or wait here for confirmation.|Запись ещё может завершиться. Дождись подтверждения или скачай резервную копию перед переходом.'
          : failed
            ? 'Changing projects can lose your work. The backup includes your current project and any unfinished code.|При переходе можно потерять изменения. В резервную копию войдут текущий проект и черновик кода.'
            : 'Waiting for the local write before switching. A backup includes the project and any unfinished code.|Дожидаюсь сохранения перед переходом. В резервную копию войдут проект и черновик кода.',
    )
    stay.textContent = tr('Keep editing|Продолжить правку')
    backup.textContent = tr('Download backup|Скачать копию')
    leave.hidden = state === 'saving'
    leave.textContent = tr(
      saved
        ? 'Continue|Продолжить'
        : slow
          ? 'Leave without waiting|Перейти, не дожидаясь записи'
          : 'Leave without saving|Перейти без сохранения',
    )
  }
  function finish(ok) {
    const job = pending
    if (!job) return
    pending = null
    job.cancel.abort()
    clearTimeout(job.timer)
    if (box.open) box.close()
    // Never let an old completion replace a freshly edited document.
    if (!ok || job.generation !== shelf.generation) {
      const menu = document.getElementById('modal')
      if (menu?.open) menu.close()
      job.resolve(false)
      return
    }
    try {
      job.resolve(job.run())
    } catch (error) {
      job.reject(error)
    }
  }
  stay.onclick = () => finish(false)
  box.oncancel = event => {
    event.preventDefault()
    finish(false)
  }
  box.onclose = () => {
    if (!box.open) finish(false)
  }
  box.onkeydown = event => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey || event.repeat))
      event.preventDefault()
    event.stopPropagation()
  }
  leave.onclick = () => {
    if (!leave.hidden) finish(true)
  }
  backup.onclick = () => {
    if (!pending) return
    pending.backup = true
    try {
      const data = project(),
        code = draft()
      const value = typeof code === 'string' ? workingCopy(data, code) : data
      download(
        JSON.stringify(value) + '\n',
        typeof code === 'string' ? 'working-copy.json' : 'project-backup.json',
        'application/json',
      )
      notice.textContent = tr(
        'Check the downloaded file before leaving. The project is still open.|Проверь скачанный файл перед переходом. Проект пока открыт.',
      )
    } catch {
      notice.textContent = tr(
        'The backup could not be downloaded. Keep this project open.|Не удалось скачать резервную копию. Оставь проект открытым.',
      )
    }
    notice.hidden = false
  }

  function protect(run) {
    if (pending) return false
    if (!shelf.unsaved) return run()
    pause()
    return new Promise((resolve, reject) => {
      const job = (pending = {
        generation: shelf.generation,
        run,
        resolve,
        reject,
        cancel: new AbortController(),
        backup: false,
      })
      notice.hidden = true
      display(shelf.saving ? 'saving' : 'failed')
      box.showModal()
      stay.focus()
      if (!shelf.saving) return
      // An unavailable or blocked storage provider must not trap a visitor.
      job.timer = setTimeout(() => {
        if (pending === job) display('slow')
      }, 4000)
      shelf.flush(job.cancel.signal).then(ok => {
        if (job !== pending) return
        clearTimeout(job.timer)
        if (job.generation !== shelf.generation) return finish(false)
        if (!ok || shelf.unsaved) display('failed')
        else if (job.backup) display('saved')
        else finish(true)
      })
    })
  }
  // The Mac host asks the editor for the same decision before replacing a
  // page or closing a window. An in-page file uses protect() directly.
  root.prepareDeparture = () => protect(() => true)
  document.addEventListener(
    'click',
    event => {
      if (
        !shelf.unsaved ||
        event.defaultPrevented ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        event.button !== 0
      )
        return
      const link = event.target.closest?.('a[href]')
      if (!link || link.hasAttribute('download') || link.target === '_blank') return
      const destination = link.href
      event.preventDefault()
      protect(() => {
        allowed = shelf.generation
        location.assign(destination)
        setTimeout(() => {
          allowed = null
        }, 1000)
        return true
      })
    },
    true,
  )
  window.addEventListener('beforeunload', event => {
    if (shelf.unsaved && allowed !== shelf.generation) {
      event.preventDefault()
      event.returnValue = true
    }
    allowed = null
  })
  window.addEventListener('pageshow', () => {
    allowed = null
  })
  return protect
}
