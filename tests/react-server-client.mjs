import * as jsx from '../packages/react/dom.mjs'
import * as react from 'react'
import { hydrateRoot as hydrateReact } from 'react-dom/client'
import { createPortal as reactPortal } from 'react-dom'
import { application, activity, profile, notices } from './react-server-sample.mjs'

const mount = document.querySelector('#sample')
const ids = { identifierPrefix: 'trip-' }
const log = activity()
const problems = []
let root
window.harness = {
  log,
  problems,
  notice(mode) {
    const runtime = mode === 'react' ? react : jsx
    const portal = mode === 'react' ? reactPortal : jsx.createPortal
    const hydrate = mode === 'react' ? hydrateReact : jsx.hydrateRoot
    const App = notices(runtime, portal, log)
    const target = document.querySelector('#overlay')
    log.parentEvents = 0
    log.hostEvents = 0
    target.addEventListener('click', () => log.hostEvents++)
    root = hydrate(mount, runtime.createElement(App, { target }), {
      onRecoverableError: e => problems.push(e.message),
    })
  },
  start(mode) {
    const runtime = mode === 'react' ? react : jsx
    const hydrate = mode === 'react' ? hydrateReact : jsx.hydrateRoot
    const App = application(runtime, log)
    const node = runtime.createElement(App, { data: profile })
    root = hydrate(mount, node, {
      ...ids,
      onRecoverableError: (e, info) =>
        problems.push({
          error: e.message,
          kind: info?.kind,
          path: info?.path,
        }),
    })
  },
  report: () => root?.hydration ?? null,
  release: () => root.unmount(),
  runtime: jsx,
}
