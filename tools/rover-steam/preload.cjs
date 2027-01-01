'use strict'
// This file runs sandboxed. Do not expose ipcRenderer, Node or Steam objects.
const { contextBridge, ipcRenderer } = require('electron')
if (process.isMainFrame) {
  const mode = ipcRenderer.sendSync('rr:platform')
  if (mode === 'steam') {
    const invoke = (name, ...args) => ipcRenderer.invoke('rr:' + name, ...args)
    const listeners = new Set()
    let last = ''
    ipcRenderer.on('rr:join', (_, code) => {
      if (typeof code !== 'string' || !/^[A-Z2-9]{5}$/.test(code)) return
      if (!listeners.size) last = code
      for (const f of listeners) f(code)
    })
    contextBridge.exposeInMainWorld(
      'RoverSteam',
      Object.freeze({
        login: (print, rules) => invoke('login', print, rules),
        friends: () => invoke('friends'),
        invite: code => invoke('invite', code),
        presence: (name, code = '') => invoke('presence', name, code),
        achieve: id => invoke('achieve', id),
        onInvite(fn) {
          if (typeof fn !== 'function') return () => {}
          listeners.add(fn)
          if (last) {
            const code = last
            last = ''
            queueMicrotask(() => {
              if (listeners.has(fn)) fn(code)
            })
          }
          return () => listeners.delete(fn)
        },
      }),
    )
  } else if (mode === 'preview') {
    contextBridge.exposeInMainWorld('RoverLocalPreview', true)
  } else {
    // A failed production bridge is never mistaken for a browser profile.
    contextBridge.exposeInMainWorld(
      'RoverSteam',
      Object.freeze({ login: async () => ({ ok: false, why: 'login' }) }),
    )
  }
}
