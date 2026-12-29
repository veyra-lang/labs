import assert from 'node:assert/strict'
import test from 'node:test'
import { openSurface, serveSurface } from '../packages/engine/render/index.mjs'

function container(support = true) {
  const children = [],
    transfers = [],
    canvases = []
  const host = {
    children,
    transfers,
    canvases,
    append(canvas) {
      children.push(canvas)
    },
    ownerDocument: {
      createElement(tag) {
        assert.equal(tag, 'canvas')
        const id = canvases.length
        const canvas = {
          id,
          remove() {
            const i = children.indexOf(canvas)
            if (i >= 0) children.splice(i, 1)
          },
        }
        if (support)
          canvas.transferControlToOffscreen = () => {
            assert.ok(!transfers.includes(id))
            transfers.push(id)
            return { id, remote: true }
          }
        canvases.push(canvas)
        return canvas
      },
    },
  }
  return host
}
// An ordered in-memory channel with the same one-way notifications as a
// dedicated worker. The browser test exercises a real transferable canvas.
function endpoint(factory) {
  const scope = new EventTarget()
  const messages = []
  const thread = {
    stopped: 0,
    messages,
    postMessage(data, transfer) {
      if (data.kind === 'open') assert.deepEqual(transfer, [data.canvas])
      messages.push(data)
      const clone = structuredClone(data)
      queueMicrotask(() => scope.dispatchEvent(new MessageEvent('message', { data: clone })))
    },
    terminate() {
      thread.stopped++
      close()
    },
  }
  scope.postMessage = value => {
    const data = structuredClone(value)
    queueMicrotask(() => thread.onmessage?.({ data }))
  }
  const close = serveSurface(factory, scope)
  return thread
}
test('a failed context after irreversible transfer falls back on a new surface', async () => {
  const host = container()
  const thread = endpoint(() => {
    throw Error('No WebGL 2 here')
  })
  const surface = await openSurface(host, {
    worker: () => thread,
    create: canvas => ({ frame: () => canvas.id }),
  })
  assert.equal(thread.stopped, 1)
  assert.equal(surface.backend, 'main')
  assert.equal(surface.reason, 'No WebGL 2 here')
  assert.equal(surface.canvas.id, 1)
  assert.deepEqual(host.children, [surface.canvas])
  assert.deepEqual(host.transfers, [0])
  assert.equal(await surface.frame({}), 1)
  surface.dispose()
  assert.deepEqual(host.children, [])
})
test('a missing API permits local drawing but strict worker mode fails visibly', async () => {
  const host = container(false)
  let calls = 0
  const config = {
    worker: () => {
      calls++
    },
    create: () => ({ frame: x => x }),
  }
  const surface = await openSurface(host, config)
  assert.equal(surface.backend, 'main')
  assert.match(surface.reason, /transfer/)
  assert.equal(await surface.frame('first'), 'first')
  surface.dispose()
  await assert.rejects(openSurface(host, { ...config, mode: 'worker' }), /transfer/)
  assert.equal(calls, 0)
  assert.equal(host.children.length, 0)
})
test('each request is applied once, with bounded outstanding work and no silent retry', async () => {
  const host = container()
  const commands = []
  let primary = 0
  const thread = endpoint((canvas, { score }) => {
    assert.equal(canvas.remote, true)
    return {
      frame(n) {
        commands.push(n)
        if (n === 0) throw Error('Draw failed')
        return (score += n)
      },
    }
  })
  const surface = await openSurface(host, {
    worker: () => thread,
    options: { score: 7 },
    create: () => {
      primary++
    },
  })
  assert.equal(surface.backend, 'worker')
  assert.equal(surface.reason, null)
  const shot = surface.frame(5)
  assert.equal(surface.busy, true)
  await assert.rejects(surface.frame(9), /Wait for/)
  assert.equal(await shot, 12)
  assert.equal(surface.busy, false)
  assert.equal(await surface.frame(3), 15)
  await assert.rejects(surface.frame(0), /Draw failed/)
  await assert.rejects(surface.frame(12), /Draw failed/)
  assert.deepEqual(commands, [5, 3, 0])
  assert.equal(primary, 0)
  assert.equal(surface.closed, true)
  assert.equal(host.children.length, 0)
  assert.equal(thread.stopped, 1)
  surface.dispose()
  assert.equal(thread.stopped, 1)
})
test('late replies cannot settle a new frame', async () => {
  const host = container(),
    thread = endpoint(() => ({ frame: n => n + 1 }))
  const surface = await openSurface(host, { worker: () => thread, mode: 'worker' })
  const first = await surface.frame(5)
  assert.equal(first, 6)
  const second = surface.frame(7)
  const { channel, id } = thread.messages.at(-1)
  thread.onmessage({ data: { channel, id: id - 1, ok: true, result: 567 } })
  thread.onmessage({ data: { channel: 'unrelated', id, ok: true, result: 765 } })
  assert.equal(await second, 8)
  surface.dispose()
  assert.equal(surface.closed, true)
})
test('abort closes an outstanding frame and a late local initializer is disposed', async () => {
  const host = container()
  let complete,
    released = 0
  const controller = new AbortController()
  const creating = openSurface(host, {
    signal: controller.signal,
    create: () =>
      new Promise(resolve => {
        complete = resolve
      }),
  })
  controller.abort()
  await assert.rejects(creating, { name: 'AbortError' })
  complete({
    frame: () => 0,
    dispose() {
      released++
    },
  })
  await Promise.resolve()
  assert.equal(released, 1)
  const surface = await openSurface(host, {
    create: () => ({
      frame: () => new Promise(() => {}),
      dispose() {
        released++
      },
    }),
  })
  const drawing = surface.frame(null)
  surface.dispose()
  await assert.rejects(drawing, { name: 'AbortError' })
  surface.dispose()
  assert.equal(released, 2)
  assert.equal(surface.busy, false)
  assert.equal(host.children.length, 0)
})
test('worker startup timeout and frame timeout are different failures', async () => {
  const host = container()
  const never = () => new Promise(() => {})
  const bad = endpoint(never)
  await assert.rejects(
    openSurface(host, { mode: 'worker', worker: () => bad, timeout: 25 }),
    /startup/,
  )
  assert.equal(bad.stopped, 1)
  const thread = endpoint(() => ({ frame: never }))
  const surface = await openSurface(host, {
    worker: () => thread,
    create: () => assert.fail(),
    timeout: 25,
  })
  await assert.rejects(surface.frame(null), /finish the frame/)
  assert.equal(thread.stopped, 1)
  assert.equal(host.children.length, 0)
})
test('invalid input or a disabled worker does not start a new thread', async () => {
  const host = container()
  await assert.rejects(openSurface(host, { mode: 'fast' }), /Choose/)
  await assert.rejects(openSurface(host, { mode: 'worker', worker: null }), /factory/)
  await assert.rejects(openSurface(host, { mode: 'main' }), /create/)
  const c = new AbortController()
  c.abort()
  await assert.rejects(
    openSurface(host, { mode: 'worker', worker: () => assert.fail(), signal: c.signal }),
    { name: 'AbortError' },
  )
  assert.equal(host.canvases.length, 0)
  const s = await openSurface(host, {
    mode: 'main',
    worker: () => assert.fail(),
    create: () => ({ frame: v => v }),
  })
  assert.equal(await s.frame(1), 1)
  s.dispose()
})
