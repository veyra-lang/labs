// Loading a project is an explicit action. Closing drops the whole frame,
// including camera streams, workers and a game loop if the project has one.
const dialog = document.querySelector('#guide-preview')
if (dialog && typeof dialog.showModal === 'function' && top === self) {
  const host = document.getElementById('preview-host')
  const close = document.getElementById('preview-close')
  const tab = document.getElementById('preview-link')
  const title = document.getElementById('preview-title')
  let opener
  for (const a of document.querySelectorAll('a[data-guide-demo]')) {
    a.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.button !== 0)
        return
      if (a.origin !== location.origin || !['http:', 'https:'].includes(a.protocol)) return
      event.preventDefault()
      opener = a
      title.textContent = a.dataset.title || a.textContent
      tab.href = a.href
      const media = /\/(d\/voice|meet)\/index\.html$/.test(a.pathname)
      tab.textContent = media ? 'Open for camera' : 'Open in a new tab'
      tab.title = media
        ? 'Use a separate tab for the camera or microphone. You choose whether to enable each device.'
        : ''
      const frame = document.createElement('iframe')
      frame.title = title.textContent
      frame.referrerPolicy = 'no-referrer'
      frame.allowFullscreen = true
      frame.src = a.href
      host.replaceChildren(frame)
      dialog.showModal()
      close.focus({ preventScroll: true })
    })
  }
  close.onclick = () => dialog.close()
  dialog.onclose = () => {
    host.replaceChildren()
    opener?.focus({ preventScroll: true })
  }
}
