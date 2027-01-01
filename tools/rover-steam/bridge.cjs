'use strict'
const { platform } = require('./adapter.cjs')
const { validCode } = require('./friends.cjs')
const methods = ['login', 'presence', 'friends', 'invite', 'achieve']
function firstParty(contents, frame) {
  try {
    if (!contents || contents.isDestroyed() || !frame || frame !== contents.mainFrame) return false
    const u = new URL(frame.url)
    return (
      u.protocol === 'rover:' &&
      u.host === 'app' &&
      !u.username &&
      !u.password &&
      u.pathname === '/index.html'
    )
  } catch {
    return false
  }
}
function createBridge({ appId, preview, argv }) {
  const { ipcMain } = require('electron')
  let win,
    app,
    restarting = false,
    lastPrompt = 0
  if (!preview) {
    if (!Number.isSafeInteger(appId) || appId < 1 || appId > 4294967295 || appId === 480)
      throw Error('Rover Rally needs a registered Steam AppID.')
    const steam = require('steamworks.js')
    if (steam.restartAppIfNecessary(appId)) restarting = true
    else {
      // The game already paints continuously. Do not create an extra 60 Hz timer.
      steam.electronEnableSteamOverlay(true)
      const client = steam.init(appId)
      if (client.utils.getAppId() !== appId || !client.apps.isSubscribed())
        throw Error('Start Rover Rally from your Steam Library.')
      app = platform(client, steam.SteamCallback, require('ws'), argv, code => {
        const contents = win?.webContents
        if (validCode(code) && firstParty(contents, contents?.mainFrame))
          contents.send('rr:join', code)
      })
    }
  }
  const own = e => !!win && e.sender === win.webContents && firstParty(e.sender, e.senderFrame)
  const mode = e => {
    e.returnValue = own(e) ? (preview ? 'preview' : 'steam') : 'closed'
  }
  ipcMain.on('rr:platform', mode)
  for (const op of methods)
    ipcMain.handle('rr:' + op, async (e, ...args) => {
      const failed = op === 'login' ? { ok: false, why: 'login' } : false
      if (!app || !own(e)) return failed
      if (op === 'invite' || op === 'friends') {
        const now = Date.now()
        if (now - lastPrompt < 500) return false
        lastPrompt = now
      }
      try {
        return await app[op](...args)
      } catch {
        return failed
      }
    })
  return {
    restarting,
    attach(window) {
      win = window
      win.once('closed', () => {
        if (win === window) {
          app?.detach()
          win = null
        }
      })
    },
    route: argv => app?.route(argv),
    close() {
      app?.close()
      app = null
      ipcMain.removeListener('rr:platform', mode)
      for (const op of methods) ipcMain.removeHandler('rr:' + op)
    },
  }
}
module.exports = { createBridge, firstParty }
