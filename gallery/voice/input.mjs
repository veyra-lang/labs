import { paintFrame } from './films.mjs'

const clamp = (x, lo, hi) => Math.max(lo, Math.min(x, hi))
function waitFor(video, kind, ready, signal) {
  if (ready()) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const timer = setTimeout(fail, 9000)
    function remove() {
      clearTimeout(timer)
      video.removeEventListener(kind, ok)
      video.removeEventListener('error', fail)
      signal.removeEventListener('abort', fail)
    }
    function ok() {
      remove()
      resolve()
    }
    function fail() {
      remove()
      reject(Error('video'))
    }
    video.addEventListener(kind, ok)
    video.addEventListener('error', fail)
    signal.addEventListener('abort', fail, { once: true })
  })
}

export function source(onEnded) {
  let element,
    controller,
    stream,
    url,
    type = 'demo'
  let centerX = 0.5,
    centerY = 0.5,
    zoom = 1
  // File playback clocks may tick more slowly than the video. Track the
  // presentation time of decoded frames when the browser supplies it.
  let frameId, frameTime
  function stopFrames() {
    if (frameId != null) element?.cancelVideoFrameCallback?.(frameId)
    frameId = frameTime = undefined
  }
  function followFrames(video) {
    stopFrames()
    if (!video.requestVideoFrameCallback) return
    const next = (_, frame) => {
      if (video !== element || frameId == null) return
      frameTime = frame.mediaTime
      frameId = video.requestVideoFrameCallback(next)
    }
    frameId = video.requestVideoFrameCallback(next)
  }
  function close() {
    stopFrames()
    controller?.abort()
    if (element) {
      element.pause()
      element.srcObject = null
      element.removeAttribute('src')
      element.load()
      element.remove()
    }
    if (stream) for (const track of stream.getTracks()) track.stop()
    if (url) URL.revokeObjectURL(url)
    element = stream = url = controller = null
    type = 'demo'
  }
  async function open(mode, file) {
    close()
    type = file ? 'file' : 'camera'
    const video = document.createElement('video')
    element = video
    video.muted = true
    video.defaultMuted = true
    video.volume = 0
    video.playsInline = true
    video.preload = 'auto'
    video.hidden = true
    document.body.append(video)
    const ctrl = (controller = new AbortController())
    try {
      if (file) {
        if (!/^video\/(mp4|webm|quicktime|ogg)$/i.test(file.type) || file.size > 268435456)
          throw Error('file')
        // Only local binary video containers are accepted, never a URL or playlist.
        const first = new Uint8Array(await file.slice(0, 12).arrayBuffer())
        const bytes = String.fromCharCode(...first)
        if (
          !bytes.startsWith('OggS') &&
          !bytes.startsWith('\x1aE\xdf\xa3') &&
          bytes.slice(4, 8) !== 'ftyp'
        )
          throw Error('file')
        if (ctrl.signal.aborted) return false
        url = URL.createObjectURL(file)
        video.src = url
      } else {
        if (!navigator.mediaDevices?.getUserMedia) throw Error('camera')
        const input = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode ? 'environment' : 'user' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
            frameRate: { ideal: 30 },
          },
          audio: false,
        })
        if (ctrl.signal.aborted) {
          for (const track of input.getTracks()) track.stop()
          return false
        }
        stream = input
        const first = stream.getVideoTracks()[0]
        if (!first || first.readyState === 'ended') throw Error('camera')
        first.addEventListener(
          'ended',
          () => {
            if (!ctrl.signal.aborted) onEnded()
          },
          { once: true },
        )
        video.srcObject = input
        await video.play()
      }
      await waitFor(video, 'loadeddata', () => video.readyState >= 2, ctrl.signal)
      if (ctrl.signal.aborted) return false
      if (!video.videoWidth || !video.videoHeight) throw Error('video')
      if (file) {
        if (video.duration === Infinity) {
          // MediaRecorder WebM files can omit duration until the final cue.
          video.currentTime = 1e7
          await waitFor(video, 'durationchange', () => Number.isFinite(video.duration), ctrl.signal)
          await seek(0)
        }
        if (!Number.isFinite(video.duration) || video.duration < 0.5 || video.duration > 600)
          throw Error('duration')
      }
      if (ctrl.signal.aborted) return false
      centerX = 0.5
      centerY = file || mode ? 0.5 : 0.58
      zoom = file || mode ? 1 : 1.75
      return true
    } catch (error) {
      if (ctrl.signal.aborted) return false
      close()
      throw error
    }
  }
  async function seek(time) {
    if (type !== 'file' || !element) return
    const video = element
    video.pause()
    video.currentTime = clamp(time, 0, Math.max(0, video.duration - 0.01))
    await waitFor(video, 'seeked', () => !video.seeking && video.readyState >= 2, controller.signal)
  }
  function box() {
    const w = element.videoWidth,
      h = element.videoHeight
    const sw = Math.min(w, h * 1.6) / zoom,
      sh = sw / 1.6
    const x = clamp(w * centerX - sw / 2, 0, w - sw)
    const y = clamp(h * centerY - sh / 2, 0, h - sh)
    return { x, y, sw, sh, w, h }
  }
  function pan(dx, dy) {
    if (!element?.videoWidth) return
    const { x, y, sw, sh, w, h } = box()
    centerX = clamp(x + sw * (0.5 - dx), sw / 2, w - sw / 2) / w
    centerY = clamp(y + sh * (0.5 - dy), sh / 2, h - sh / 2) / h
  }
  function draw(ctx) {
    if (!element?.videoWidth || element.readyState < 2 || element.seeking) return false
    const { x, y, sw, sh } = box()
    ctx.drawImage(element, x, y, sw, sh, 0, 0, ctx.canvas.width, ctx.canvas.height)
    return true
  }
  return {
    open,
    close,
    draw,
    pan,
    seek,
    center() {
      centerX = centerY = 0.5
    },
    get kind() {
      return type
    },
    get zoom() {
      return zoom
    },
    set zoom(value) {
      zoom = clamp(value, 1, 4)
    },
    get time() {
      const clock = element?.currentTime ?? 0
      return Math.abs(clock - frameTime) <= 0.25 ? frameTime : clock
    },
    get duration() {
      return element?.duration ?? 0
    },
    get ended() {
      return !!element?.ended
    },
    async play() {
      if (type === 'file') {
        followFrames(element)
        await element.play()
      }
    },
    pause() {
      if (type === 'file') {
        stopFrames()
        element.pause()
      }
    },
  }
}

export function exportFormat() {
  if (!globalThis.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) return ''
  return (
    ['video/webm;codecs=vp8', 'video/mp4'].find(type => MediaRecorder.isTypeSupported(type)) ?? ''
  )
}

// Export only generated drawings. Camera streams and files never flow here.
export function exportClip(mode, clip, variation, ink, signal, progress) {
  const mimeType = exportFormat()
  if (!mimeType) return Promise.reject(Error('unsupported'))
  const canvas = document.createElement('canvas')
  canvas.width = 768
  canvas.height = 480
  const ctx = canvas.getContext('2d', { alpha: false })
  paintFrame(ctx, mode, clip, variation, 0, ink)
  const stream = canvas.captureStream(25)
  return new Promise((resolve, reject) => {
    let record,
      timer,
      failed = false
    const parts = []
    function clean() {
      clearInterval(timer)
      for (const track of stream.getTracks()) track.stop()
      signal.removeEventListener('abort', fail)
    }
    function fail() {
      if (failed) return
      failed = true
      if (record?.state === 'recording') record.stop()
      clean()
      reject(Error('export'))
    }
    try {
      record = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 3000000 })
      record.ondataavailable = event => {
        if (event.data.size) parts.push(event.data)
      }
      record.onerror = fail
      record.onstop = () => {
        clean()
        if (!failed && parts.length) resolve(new Blob(parts, { type: mimeType.split(';')[0] }))
        else fail()
      }
      signal.addEventListener('abort', fail, { once: true })
      record.start()
      const start = performance.now()
      timer = setInterval(() => {
        const t = Math.min(1, (performance.now() - start) / 2600)
        // MediaRecorder may omit the first and last painted frames. Hold
        // both endpoints so a complete motion survives the encoder delay.
        paintFrame(ctx, mode, clip, variation, clamp((t - 0.065) / 0.84, 0, 1), ink)
        progress(t)
        if (t === 1) {
          clearInterval(timer)
          record.stop()
        }
      }, 40)
    } catch {
      fail()
    }
  })
}
