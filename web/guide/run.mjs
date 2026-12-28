import { instantiate } from '../../src/index.mjs'
import { captureViews, mountViews, viewsHTML } from '../../src/views.mjs'
import { runData } from '../runs/data.mjs'
import { runViewer } from '../runs/client.mjs'
import { torchControls } from './torch.mjs'
import { download } from '../../gallery/paint.mjs'
const cleanup = new WeakMap()

// Execute only prebuilt, checked examples linked by this page. Each click
// creates fresh state, including the default values from the same build.
document.addEventListener('click', async event => {
  const button = event.target.closest('.run-program')
  if (!button || button.disabled) return
  const sample = button.closest('.listing'),
    out = sample.querySelector('output')
  const link = sample.querySelector('.compiled-file')
  const { entry, values, type, expected } = JSON.parse(button.dataset.call)
  button.disabled = true
  out.textContent = 'Loading ' + link.download + '…'
  try {
    const response = await fetch(link.href, { credentials: 'omit', redirect: 'error' })
    if (!response.ok) throw Error('HTTP ' + response.status)
    const machine = instantiate(await response.arrayBuffer())
    const raw = machine.call(entry, ...values)
    const torch =
      sample.dataset.example === 'voxels-2' &&
      typeof machine.exports.place === 'function' &&
      typeof machine.exports.remove === 'function'
    const host = sample.querySelector('.listing-view')
    cleanup.get(host)?.()
    const close = () => {
      cleanup.get(host)?.()
      host.hidden = true
      button.focus({ preventScroll: true })
    }
    if (machine.manifest?.views?.length) {
      host.hidden = false
      const report = captureViews(machine)
      cleanup.set(
        host,
        mountViews(host, report, {
          onClose: close,
          async save(snapshot, focus) {
            download(await viewsHTML(snapshot, { focus }), 'example.views.html', 'text/html')
          },
        }),
      )
    } else if (!machine.manifest?.volumes?.length) {
      const viewer = runViewer(host, { onClose: () => button.focus() })
      const data = runData(machine, '', raw)
      viewer.show(data, torch ? torchControls(machine, data) : undefined)
      cleanup.set(host, viewer.clear)
    }
    if (!host.hidden && host.getBoundingClientRect().bottom > innerHeight)
      button.scrollIntoView({ block: 'start' })
    const shown = type === 'bool' ? String(!!raw) : raw === undefined ? 'void' : String(raw)
    out.textContent = torch
      ? 'main() placed the torch at height y = ' + shown
      : 'Returned · ' + shown
    out.classList.toggle('different', shown !== expected)
    if (shown !== expected) out.textContent += ' · Build machine returned ' + expected
  } catch (error) {
    out.textContent = 'Could not run the module. ' + error.message
  } finally {
    button.disabled = false
  }
})
