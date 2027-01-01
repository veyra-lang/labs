'use strict'
const path = require('node:path')
const { mkdirSync } = require('node:fs')
const { app, BrowserWindow, dialog, Menu, protocol, screen, session } = require('electron')
const { createBridge } = require('./bridge.cjs')
const { START, FIRST, settings, localGame, shortcut } = require('./policy.cjs')

app.enableSandbox()
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'rover',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
])

function fail(message) {
  if (app.isReady()) dialog.showErrorBox('Rover Rally', message)
  else console.error(message)
  app.exit(1)
}
function secure(ses, game, current) {
  ses.protocol.handle('rover', game.serve)
  ses.webRequest.onBeforeRequest((request, done) => done({ cancel: !game.allowed(request) }))
  const own = contents =>
    !!contents && contents === current()?.webContents && contents.getURL() === START
  const grant = (contents, type) =>
    own(contents) && ['fullscreen', 'clipboard-sanitized-write'].includes(type)
  ses.setPermissionCheckHandler(grant)
  ses.setPermissionRequestHandler((contents, type, done, details) =>
    done(details.isMainFrame !== false && grant(contents, type)),
  )
  ses.setDevicePermissionHandler(() => false)
  // Only interactive exports produced by this renderer can open a save
  // dialog. The game never gets a native path or a filesystem API.
  ses.on('will-download', (event, item, contents) => {
    const filename = item.getFilename()
    if (
      !own(contents) ||
      !item.getURL().startsWith('blob:' + FIRST) ||
      !/^[^\\/:*?"<>|\x00-\x1f]{1,160}\.(?:mp4|webm|png|jpe?g|json)$/i.test(filename)
    )
      return event.preventDefault()
    item.setSaveDialogOptions({ title: 'Save Rover Rally export', defaultPath: filename })
  })
}
function toggle(win) {
  if (process.platform === 'darwin') win.setSimpleFullScreen(!win.isSimpleFullScreen())
  else win.setFullScreen(!win.isFullScreen())
}
function boot() {
  const config = settings(require('./package.json').rover)
  const { preview, appId } = config
  const name = preview ? 'Rover Rally Preview' : 'Rover Rally'
  app.setName(name)
  const data =
    preview && app.commandLine.hasSwitch('user-data-dir')
      ? app.getPath('userData')
      : path.join(app.getPath('appData'), name)
  mkdirSync(data, { recursive: true })
  app.setPath('userData', data)
  app.setPath('sessionData', data)
  if (!app.requestSingleInstanceLock()) return app.quit()
  if (preview) app.commandLine.appendSwitch('disable-background-networking')
  const steam = createBridge({ appId, preview, argv: process.argv })
  if (steam.restarting) return app.quit()
  let win
  app.on('before-quit', () => steam.close())
  app.on('second-instance', (_event, argv) => {
    if (win?.isMinimized()) win.restore()
    win?.focus()
    steam.route(argv)
  })
  app.on('window-all-closed', () => app.quit())
  app
    .whenReady()
    .then(async () => {
      app.setAppUserModelId(preview ? 'io.veyra.rover.preview' : 'io.veyra.rover')
      const game = await localGame(path.join(__dirname, 'game'), config)
      secure(session.defaultSession, game, () => win)
      const { width, height } = screen.getPrimaryDisplay().workAreaSize
      const onMac = process.platform === 'darwin'
      // Native display scale remains intact. The game applies its existing
      // adaptive pixel budget, low-power mode and gamepad mappings.
      win = new BrowserWindow({
        title: name,
        show: false,
        resizable: true,
        fullscreenable: true,
        width: Math.min(width, 1440),
        height: Math.min(height, 900),
        minWidth: Math.min(width, 640),
        minHeight: Math.min(height, 400),
        backgroundColor: '#101314',
        icon: path.join(__dirname, 'game/pack/rover-512.png'),
        autoHideMenuBar: true,
        webPreferences: {
          preload: path.join(__dirname, 'preload.cjs'),
          contextIsolation: true,
          sandbox: true,
          nodeIntegration: false,
          nodeIntegrationInWorker: false,
          nodeIntegrationInSubFrames: false,
          webSecurity: true,
          allowRunningInsecureContent: false,
          webviewTag: false,
          experimentalFeatures: false,
          devTools: false,
          spellcheck: false,
          backgroundThrottling: true,
          webgl: true,
        },
      })
      const local = win,
        contents = win.webContents
      const reject = event => event.preventDefault()
      for (const key of [
        'will-navigate',
        'will-frame-navigate',
        'will-redirect',
        'will-attach-webview',
      ])
        contents.on(key, reject)
      contents.setWindowOpenHandler(() => ({ action: 'deny' }))
      contents.on('page-title-updated', reject)
      contents.on('before-input-event', (event, input) => {
        if (shortcut(input)) {
          event.preventDefault()
          toggle(local)
        }
      })
      contents.on('render-process-gone', (_event, details) => {
        if (!local.isDestroyed() && details.reason !== 'clean-exit')
          fail('The game stopped. Reopen Rover Rally and select Auto or Low in Graphics.')
      })
      Menu.setApplicationMenu(
        onMac
          ? Menu.buildFromTemplate([
              { label: name, submenu: [{ role: 'hide' }, { role: 'quit' }] },
              { role: 'editMenu' },
              {
                label: 'View',
                submenu: [{ label: 'Toggle Full Screen', click: () => toggle(local) }],
              },
            ])
          : null,
      )
      steam.attach(win)
      win.once('closed', () => {
        win = null
      })
      await win.loadURL(START)
      if (!local.isDestroyed()) local.show()
    })
    .catch(() => fail('Could not load Rover Rally. Verify the game files and restart.'))
}
try {
  boot()
} catch (e) {
  fail(
    e.message?.includes('AppID')
      ? 'Rover Rally requires a registered Steam AppID. Use the offline preview before registration.'
      : 'Start Rover Rally from your Steam Library or open its separate local preview.',
  )
}
