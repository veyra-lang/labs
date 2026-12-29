// An application owns the container. Each attempt owns a new canvas so a
// failed transfer never strands the main-thread renderer on a detached one.
const channel = 'veyra.surface/1'
const stopped = () => new DOMException('The rendering surface was disposed.', 'AbortError')
const valid = instance => {
  if (!instance || typeof instance.frame !== 'function')
    throw TypeError('Return a renderer with a frame(input) method.')
  return instance
}

export async function openSurface(
  host,
  { create, worker, mode = 'auto', options, signal, timeout = 10000 } = {},
) {
  if (!host?.ownerDocument?.createElement || typeof host.append !== 'function')
    throw TypeError('Supply a container for the rendering surface.')
  if (!['worker', 'main', 'auto'].includes(mode)) throw RangeError('Choose auto, worker or main.')
  if (mode !== 'worker' && typeof create !== 'function')
    throw TypeError('Supply create(canvas, options) for main-thread drawing.')
  if (mode === 'worker' && typeof worker !== 'function')
    throw TypeError('Supply a dedicated worker factory.')
  if (!Number.isFinite(timeout) || timeout < 1 || timeout > 2147483647)
    throw RangeError('Check the frame timeout.')
  if (
    signal &&
    (typeof signal.addEventListener !== 'function' ||
      typeof signal.removeEventListener !== 'function')
  )
    throw TypeError('Supply an AbortSignal.')
  if (signal?.aborted) throw signal.reason || stopped()
  let reason = null
  function newCanvas() {
    const node = host.ownerDocument.createElement('canvas')
    node.width = node.height = 1
    return node
  }
  async function attempt(backend) {
    const canvas = newCanvas()
    let thread = null,
      renderer = null,
      pending = null,
      error = null,
      serial = 0
    function release() {
      const outgoing = renderer
      renderer = null
      try {
        if (thread) {
          thread.onmessage = thread.onmessageerror = thread.onerror = null
          thread.terminate()
          thread = null
        }
        outgoing?.dispose?.()
      } finally {
        signal?.removeEventListener('abort', cancel)
        canvas.remove()
      }
    }
    function finish(id, value) {
      if (!pending || id !== pending.id) return
      const item = pending
      pending = null
      clearTimeout(item.timer)
      item.resolve(value)
    }
    function fail(cause) {
      if (error) return
      error = cause instanceof Error ? cause : new Error(String(cause))
      if (pending) {
        const item = pending
        pending = null
        clearTimeout(item.timer)
        item.reject(error)
      }
      release()
    }
    function cancel() {
      fail(signal?.reason ?? stopped())
    }
    function send(kind, data) {
      if (error) return Promise.reject(error)
      if (pending)
        return Promise.reject(new Error('Wait for the previous frame before submitting another.'))
      const id = ++serial
      return new Promise((resolve, reject) => {
        pending = {
          id,
          resolve,
          reject,
          timer: setTimeout(
            () =>
              fail(
                new Error(
                  kind === 'open'
                    ? 'Renderer startup timed out.'
                    : 'Renderer did not finish the frame.',
                ),
              ),
            timeout,
          ),
        }
        try {
          if (thread) {
            if (kind === 'open') {
              const surface = canvas.transferControlToOffscreen()
              thread.postMessage({ channel, id, kind, canvas: surface, data }, [surface])
            } else thread.postMessage({ channel, id, kind, data })
          } else if (kind === 'open') {
            Promise.resolve(create(canvas, data))
              .then(value => {
                if (error) {
                  value?.dispose?.()
                  return
                }
                renderer = valid(value)
                finish(id)
              })
              .catch(fail)
          } else {
            Promise.resolve(renderer.frame(data)).then(value => finish(id, value), fail)
          }
        } catch (e) {
          fail(e)
        }
      })
    }
    try {
      if (signal?.aborted) throw signal.reason || stopped()
      signal?.addEventListener('abort', cancel, { once: true })
      if (backend === 'worker') {
        if (typeof canvas.transferControlToOffscreen !== 'function')
          throw new Error('Canvas transfer is unavailable.')
        thread = worker()
        if (error) {
          thread?.terminate?.()
          thread = null
          throw error
        }
        if (
          !thread ||
          typeof thread.postMessage !== 'function' ||
          typeof thread.terminate !== 'function'
        ) {
          thread = null
          throw TypeError('The factory must return a new dedicated Worker.')
        }
        thread.onmessage = event => {
          const reply = event.data
          if (!reply || reply.channel !== channel || !pending || reply.id !== pending.id) return
          if (reply.ok === true) finish(reply.id, reply.result)
          else fail(new Error(reply.message || 'The renderer failed.'))
        }
        thread.onerror = event => {
          event.preventDefault?.()
          fail(new Error(event.message || 'Could not run the rendering worker.'))
        }
        thread.onmessageerror = () => fail(new Error('Could not read the rendering result.'))
      }
      await send('open', options)
      if (error) throw error
      host.append(canvas)
      if (error) throw error
      return Object.freeze({
        canvas,
        backend,
        reason,
        get busy() {
          return !!pending
        },
        get closed() {
          return !!error
        },
        frame: input => send('frame', input),
        dispose: () => fail(stopped()),
      })
    } catch (e) {
      fail(e)
      throw e
    }
  }
  if (mode !== 'main' && worker) {
    if (typeof worker !== 'function') throw TypeError('Supply a new worker factory.')
    try {
      return await attempt('worker')
    } catch (e) {
      if (mode === 'worker' || signal?.aborted) throw e
      reason = e.message || String(e)
    }
  }
  // Automatic fallback is limited to startup. Replaying a failed game step
  // on a second instance could apply an input or award a point twice.
  return attempt('main')
}

// Call once in a dedicated rendering worker. The canvas and the running
// simulation stay on this side. Only commands and compact results cross.
export function serveSurface(create, scope = globalThis) {
  if (
    typeof create !== 'function' ||
    scope.document ||
    typeof scope.postMessage !== 'function' ||
    typeof scope.addEventListener !== 'function'
  )
    throw TypeError('Use serveSurface in a dedicated worker.')
  let renderer = null,
    last = 0,
    busy = false,
    closed = false
  async function handle({ data: request }) {
    if (closed || !request || request.channel !== channel) return
    const { id, kind, data } = request
    if (!Number.isSafeInteger(id) || id <= last || busy) return
    last = id
    busy = true
    try {
      let result
      if (kind === 'open' && !renderer) {
        const value = await create(request.canvas, data)
        if (closed) {
          value?.dispose?.()
          return
        }
        renderer = valid(value)
      } else if (kind === 'frame' && renderer) result = await renderer.frame(data)
      else throw Error('Rendering surface is out of sequence.')
      if (!closed) scope.postMessage({ channel, id, ok: true, result })
    } catch (e) {
      if (!closed)
        scope.postMessage({
          channel,
          id,
          ok: false,
          message: e?.message || 'Could not render the scene.',
        })
    } finally {
      busy = false
    }
  }
  scope.addEventListener('message', handle)
  return () => {
    if (closed) return
    closed = true
    scope.removeEventListener('message', handle)
    renderer?.dispose?.()
    renderer = null
  }
}
