import { hydrateRoot } from 'react-dom/client'
import { createElement as h } from 'react'
import { views } from './views.mjs'
import { attachQueue } from './renderer/queue.mjs'
const container = document.getElementById('sample')
if (container.dataset.view === 'renderer') {
  const release = attachQueue(container)
  const chart = hydrateRoot(container.querySelector('#chart-root'), h(views.renderer))
  window.addEventListener('pagehide', event => {
    if (event.persisted) return
    release()
    chart.unmount()
  })
} else if (Object.hasOwn(views, container.dataset.view)) {
  hydrateRoot(container, h(views[container.dataset.view]))
}

const picker = document.getElementById('tool-picker')
if (picker) picker.addEventListener('change', () => location.assign(picker.value))
