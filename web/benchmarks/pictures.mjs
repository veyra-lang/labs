// Native captures come from an explicit file selection. Keep the File
// objects and read just one frame at a time, even while the cursor moves.
const imageName = tick => String(tick).padStart(6, '0') + '.png'

export function indexPictures(report, files) {
  const images = new Map()
  if (!files.length) return images
  if (!report.images) throw Error('Use run.json from --capture to match pictures to their timings.')
  const names = new Set(report.samples.map(row => imageName(row.tick)))
  for (const file of files) {
    if (!names.has(file.name)) throw Error('Choose only the PNG files from this capture folder.')
    if (images.has(file.name))
      throw Error('Two pictures have the same tick. Select one capture folder.')
    if (file.size < 33 || file.size > 80 * 1024 * 1024) throw Error('Each PNG must fit in 80 MiB.')
    images.set(file.name, file)
  }
  return images
}

export async function pictureBlob(report, images, i) {
  const name = imageName(report.samples[i].tick)
  const file = images.get(name)
  if (!file) throw Error('Open run.json together with ' + name + ' to see this frame.')
  if (!globalThis.crypto?.subtle)
    throw Error('Open this page over HTTPS or on localhost to check the PNG files.')
  const bytes = await file.arrayBuffer()
  const view = new DataView(bytes)
  if (
    view.getUint32(0) !== 0x89504e47 ||
    view.getUint32(4) !== 0x0d0a1a0a ||
    view.getUint32(8) !== 13 ||
    view.getUint32(12) !== 0x49484452 ||
    view.getUint32(16) !== report.width ||
    view.getUint32(20) !== report.height
  )
    throw Error('Expected a ' + report.width + ' × ' + report.height + ' PNG for this tick.')
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  const hex = Array.from(digest, x => x.toString(16).padStart(2, '0')).join('')
  if (hex !== report.images[i])
    throw Error(name + ' does not match run.json. Choose the files from the same capture.')
  return new Blob([bytes], { type: 'image/png' })
}

export function previewFrames(target, notice) {
  let link,
    busy = false,
    next,
    current
  let cancel
  function load(url) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => finish(false), 12000)
      function finish(ok) {
        clearTimeout(timer)
        target.onload = target.onerror = cancel = null
        if (ok) resolve()
        else reject(Error('Could not decode this picture. Select its original PNG again.'))
      }
      cancel = () => finish(true)
      target.onload = () => finish(true)
      target.onerror = () => finish(false)
      target.src = url
    })
  }
  const clear = () => {
    cancel?.()
    target.hidden = true
    target.removeAttribute('src')
    if (link) URL.revokeObjectURL(link)
    link = null
  }
  function message(text) {
    notice.textContent = text
    notice.hidden = false
  }
  async function pump() {
    if (busy) return
    busy = true
    try {
      while (next) {
        const { report, images, i } = next
        next = null
        const check = current
        try {
          const data = await pictureBlob(report, images, i)
          if (check !== current) continue
          link = URL.createObjectURL(data)
          await load(link)
          if (check !== current) continue
          target.alt = 'Native capture at tick ' + report.samples[i].tick
          target.hidden = false
          notice.hidden = true
        } catch (e) {
          if (check !== current) continue
          clear()
          message(
            e instanceof DOMException
              ? 'Cannot open this picture. Select the capture files again.'
              : e.message,
          )
        }
      }
    } finally {
      busy = false
    }
  }
  return {
    show(report, images, i) {
      if (current?.report === report && current.i === i) return
      clear()
      current = next = { report, images, i }
      message('Reading tick ' + report.samples[i].tick + '…')
      pump()
    },
    close() {
      current = next = null
      clear()
    },
  }
}
