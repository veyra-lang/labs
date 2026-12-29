import { deflateSync, inflateSync } from 'fflate'
import { bindIsland } from '../../packages/engine/island/index.mjs'
import { createScene, cameraDefaults } from './scene.mjs'
import { builder } from './editor.mjs'
import { recipes } from './recipes.mjs'
import {
  topBar,
  editBar,
  contextual,
  handles,
  walkBar,
  updateWalk,
  photoBar,
  panel,
  timeLabel,
  keys,
} from './panels.mjs'
const $ = id => document.getElementById(id)
const query = new URLSearchParams(location.search)
const detail = query.get('detail') === '1'
const preview = query.get('cover') === '1' || detail
const hasRecipe = id => recipes.some(item => item.id === id)
const root = 'cala-luma.1.'
const storage = {
  get(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem(root + key)) ?? fallback
    } catch {
      return fallback
    }
  },
  set(key, data) {
    try {
      localStorage.setItem(root + key, JSON.stringify(data))
      return true
    } catch {
      return false
    }
  },
}
const encode = bytes =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
const decode = code =>
  Uint8Array.from(atob(code.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0))
const coordKeys = ['x', 'y', 'z', 'yaw', 'tilt', 'distance', 'lens', 'hour']
const cleanPose = p => p && coordKeys.every(k => Number.isFinite(p[k]))
const safeBookmark = b =>
  cleanPose(b?.pose) &&
  typeof b.thumbnail === 'string' &&
  b.thumbnail.length < 85000 &&
  /^data:image\/jpeg;base64,[A-Za-z0-9+\\/=]+$/.test(b.thumbnail)
function main() {
  const canvas = $('cala')
  const program = new WebAssembly.Module(Uint8Array.from(atob(__CALA__), c => c.charCodeAt(0)))
  const vm = bindIsland(program)
  const { api: e, s, a } = vm
  vm.reset()
  const low = matchMedia('(pointer:coarse)').matches || navigator.hardwareConcurrency <= 4
  const profile = query.get('quality')
  const quality = ['auto', 'fast', 'sharp', 'capture'].includes(profile) ? profile : 'auto'
  const view = createScene(canvas, vm, { low, detail, quality })
  const m = matchMedia('(prefers-reduced-motion: reduce)')
  const saveList = storage.get('views', [])
  const c = {
    mode: preview ? 'cover' : 'edit',
    tool: 'house',
    style: 0,
    tree: 0,
    radius: 0,
    vm,
    view,
    dialog: '',
    recipe: '',
    showTips: storage.get('tips', true),
    saved: Array.isArray(saveList) ? saveList.filter(safeBookmark).slice(0, 6) : [],
  }
  const pending = new URLSearchParams(location.hash.slice(1))
  const shared = pending.get('island')
  let frame = 0,
    stamp = 0,
    elapsed = 0,
    runner = 0,
    hidden = false,
    paused = false,
    alive = true,
    posted = false,
    lastActive = 0
  let localHour = s.sunHour,
    returnMode = 'edit',
    timer,
    linkValue = '',
    opener = null
  const canPost = window.parent !== window && location.origin !== 'null'
  function send(type, extra = {}) {
    if (canPost)
      window.parent.postMessage(
        {
          channel: 'veyra-island',
          version: 1,
          type,
          mode: c.mode,
          recipe: c.recipe,
          revision: s.revision,
          ...extra,
        },
        location.origin,
      )
  }
  function notify(text) {
    if (c.mode === 'cover') return
    clearTimeout(timer)
    $('notice').textContent = text
    timer = setTimeout(() => {
      $('notice').textContent = ''
    }, 2600)
  }
  function plan() {
    return encode(deflateSync(vm.save(), { level: 6 }))
  }
  function open(code) {
    if (typeof code !== 'string' || code.length > 8000 || !/^[a-zA-Z0-9_-]+$/.test(code))
      return false
    try {
      const bytes = inflateSync(decode(code), { out: new Uint8Array(vm.planBytes + 1) })
      return vm.restore(bytes)
    } catch {
      return false
    }
  }
  function changed() {
    if (!storage.set('world', plan()))
      notify('Storage unavailable. Copy an island link to keep this world.')
    send('changed', { homes: s.homes, bridges: s.spans })
    if (s.overflow) notify('The village is full. Remove a few decorations.')
  }
  function contextualUI(decorate = true) {
    if (c.mode !== 'edit' || !$('floater')) return
    if (decorate) {
      $('floater').innerHTML = contextual(c)
      $('manipulators').innerHTML = handles(c)
      edit.decorate()
    }
    const back = $('controls').querySelector('[data-action="undo"]')
    const forward = $('controls').querySelector('[data-action="redo"]')
    if (back) back.disabled = s.cursor <= s.depth
    if (forward) forward.disabled = s.cursor >= s.tip
  }
  const edit = builder(c, changed, contextualUI, notify)
  function ui() {
    document.body.dataset.mode = c.mode
    document.body.dataset.tool = c.tool
    canvas.tabIndex = c.mode === 'cover' ? -1 : 0
    $('ui').innerHTML = c.mode === 'cover' ? '' : topBar(c)
    $('controls').innerHTML =
      c.mode === 'edit'
        ? editBar(c)
        : c.mode === 'walk'
          ? walkBar(c)
          : c.mode === 'photo'
            ? photoBar(c)
            : ''
    if (c.mode === 'walk') updateWalk(c)
    contextualUI()
  }
  function dialog(name = '') {
    if (name && !c.dialog) opener = document.activeElement
    c.dialog = name
    edit.keys.clear()
    for (const node of [canvas, $('ui'), $('controls')]) node.inert = !!name
    $('overlay').innerHTML = name ? panel(c, name) : ''
    if (name === 'recipes') {
      for (const item of recipes) $('source-' + item.id).textContent = item.source
    }
    if (name === 'link') {
      $('copyText').value = linkValue
      $('copyText').select()
    } else if (name) $('overlay').querySelector('button')?.focus({ preventScroll: true })
    else if (opener) {
      opener.focus({ preventScroll: true })
      opener = null
    }
  }
  function activate(mode) {
    if (!['edit', 'cover', 'walk', 'photo'].includes(mode)) return
    edit.reset()
    dialog()
    clearTimeout(timer)
    $('notice').textContent = ''
    if (c.mode === 'cover' && mode !== 'cover') {
      e.setSun(localHour)
      paused = false
    }
    if (mode === 'cover' && c.mode !== 'cover') localHour = s.sunHour
    if (mode === 'photo' && c.mode !== 'photo') {
      returnMode = c.mode === 'walk' ? 'walk' : 'edit'
    }
    if (mode === 'walk') {
      if (!e.startWalk()) {
        notify('Leave a patch of open land.')
        return
      }
      if (s.visit === 1 || returnMode !== 'walk') {
        view.playerView.yaw = -0.34
        view.playerView.pitch = 0.273
        view.playerView.distance = 3.72
      }
    } else if (mode !== 'photo' || c.mode !== 'walk') e.stopWalk()
    if (c.mode === 'walk' && mode === 'photo') {
      view.setView(view.getView())
    }
    if (mode !== 'edit') e.selectHouse(-1)
    if (c.mode === 'photo' && mode === 'edit' && view.cameraState.distance < 8)
      view.setView(cameraDefaults())
    c.mode = mode
    view.setMode(mode)
    ui()
    stamp = 0
    send('mode')
    schedule()
  }
  function refreshTime() {
    const time = $('clock')
    if (time) {
      time.textContent = timeLabel(s.sunHour)
      $('hours').value = String(s.sunHour)
    }
  }
  // Change the whole plan as one undoable edit. The scratch instance isolates
  // village() and emptyIsland(), which intentionally start a new history.
  function replace(id, store = false) {
    const example = bindIsland(program)
    if (id === 'reset') example.reset()
    else if (id === 'empty') example.clear()
    else if (hasRecipe(id)) example.api[id]()
    else return
    edit.reset()
    if (!vm.restore(example.save())) return
    e.restartWalk()
    c.recipe = hasRecipe(id) ? id : ''
    c.tool = 'house'
    c.style = 0
    localHour = example.s.sunHour
    view.setView({ ...cameraDefaults(), hour: localHour })
    if (c.mode !== 'cover') activate('edit')
    if (store) changed()
    else send('changed', { homes: s.homes, bridges: s.spans })
    restart()
  }
  function link() {
    const url = new URL(location.href)
    url.search = ''
    const p = view.getView()
    url.hash = 'island=' + plan() + '&view=' + coordKeys.map(k => +p[k].toFixed(4)).join(',')
    linkValue = url.href
    dialog('link')
    if (navigator.clipboard)
      navigator.clipboard
        .writeText(linkValue)
        .then(() => notify('Link copied'))
        .catch(() => {})
  }
  function readView() {
    const numbers = (pending.get('view') ?? '').split(',').map(Number)
    if (numbers.length === coordKeys.length && numbers.every(Number.isFinite)) {
      view.setView(Object.fromEntries(coordKeys.map((k, i) => [k, numbers[i]])))
      c.mode = 'photo'
    }
  }
  function render(t) {
    edit.decorate()
    view.draw(t)
  }
  function bookmark() {
    dialog()
    const tiny = document.createElement('canvas')
    tiny.width = 184
    tiny.height = 112
    render(elapsed)
    tiny.getContext('2d').drawImage(canvas, 0, 0, tiny.width, tiny.height)
    c.saved.unshift({ pose: view.getView(), thumbnail: tiny.toDataURL('image/jpeg', 0.72) })
    c.saved = c.saved.slice(0, 6)
    const ok = storage.set('views', c.saved)
    notify(ok ? 'View saved' : 'View saved for this session')
  }
  function snapshot() {
    const size = Math.min(
      2.4,
      Math.sqrt(4e6 / Math.max(1, canvas.clientWidth * canvas.clientHeight)),
    )
    view.draw(elapsed, size)
    canvas.toBlob(blob => {
      if (!blob) {
        notify('Cannot save photo')
        return
      }
      const url = URL.createObjectURL(blob),
        tag = document.createElement('a')
      tag.href = url
      tag.download = 'Cala-Luma-' + timeLabel(s.sunHour).replace(':', '-') + '.png'
      tag.click()
      setTimeout(() => URL.revokeObjectURL(url), 2000)
      notify('Photo saved')
    }, 'image/png')
  }
  function act(action) {
    if (c.mode === 'cover') return
    const [key, id] = action.split('-'),
      n = Number(id)
    if (key === 'close') {
      dialog()
      return
    }
    if (
      key === 'menu' ||
      key === 'guide' ||
      key === 'bookmarks' ||
      key === 'recipes' ||
      key === 'resetAsk' ||
      key === 'emptyAsk'
    ) {
      dialog(key)
      return
    }
    if (key === 'recipe' && hasRecipe(id)) {
      replace(id)
      return
    }
    if (key === 'tips') {
      c.showTips = !c.showTips
      storage.set('tips', c.showTips)
      dialog()
      ui()
      return
    }
    if (key === 'link') {
      link()
      return
    }
    if (key === 'bookmark') {
      bookmark()
      return
    }
    if (key === 'capture') {
      snapshot()
      return
    }
    if (key === 'visit' && c.saved[n]) {
      const pose = c.saved[n].pose
      activate('photo')
      view.setView(pose)
      refreshTime()
      return
    }
    if (key === 'forget') {
      c.saved.splice(n, 1)
      storage.set('views', c.saved)
      dialog('bookmarks')
      return
    }
    if (key === 'reset' || key === 'empty') {
      replace(key, true)
      return
    }
    if (key === 'walk' || key === 'edit' || key === 'photo') {
      activate(key)
      return
    }
    if (key === 'return') {
      activate(returnMode)
      return
    }
    if (key === 'sun') {
      const h = s.sunHour
      e.setSun(h < 7 ? 12 : h < 14 ? 16 : h < 17.3 ? 17.8 : h < 19 ? 21 : 6.7)
      refreshTime()
      return
    }
    if (key === 'tool' && keys.includes(id)) {
      edit.reset()
      e.selectHouse(-1)
      c.tool = id
      c.radius = id === 'river' ? 1 : 0
      ui()
      return
    }
    if (key === 'style') {
      c.style = n
      if (s.selected >= 0) {
        edit.change('style', n)
      } else contextualUI()
      return
    }
    if (key === 'size') {
      c.radius = n
      contextualUI()
      return
    }
    if (key === 'tree') {
      c.tree = n
      contextualUI()
      return
    }
    if (key === 'done') {
      edit.choose(-1)
      return
    }
    if (key === 'rotate' && s.selected >= 0) {
      edit.change('angle', (a.house.angle[s.selected] + 1) % 4)
      return
    }
    if (key === 'remove' && s.selected >= 0) {
      if (vm.edit(e => e.removeHouse(s.selected))) changed()
      edit.choose(-1)
      return
    }
    if (key === 'frame') {
      const pose = cameraDefaults()
      if (c.mode === 'photo') pose.distance *= Math.max(1, innerHeight / innerWidth)
      view.setView(pose)
      refreshTime()
      return
    }
    if (key === 'out' || key === 'in') {
      edit.zoom(key === 'in' ? 0.83 : 1.2)
      return
    }
    if (key === 'undo' || key === 'redo') {
      if (vm[key]()) changed()
      edit.choose(s.selected)
      return
    }
    if (key === 'jump') edit.jump()
    if (key === 'track') {
      const x = s.mission === 1 && s.nextPoint === 0 ? 9.18 : s.catX
      const z = s.mission === 1 && s.nextPoint === 0 ? 4.1 : s.catZ
      view.playerView.yaw = Math.atan2(s.playerX - x, s.playerZ - z)
    }
    if (key === 'interact') {
      const now = e.interact()
      if (now === 2) {
        e.setSun(18.86)
        refreshTime()
        send('lit')
      }
      if (now === 1) send('pet')
    }
  }
  document.addEventListener('click', ev => {
    const button = ev.target.closest('[data-action]')
    if (button) act(button.dataset.action)
    else if (ev.target.classList.contains('shade')) dialog()
  })
  document.addEventListener('input', ev => {
    if (ev.target.id === 'hours') {
      e.setSun(Number(ev.target.value))
      refreshTime()
    }
    if (ev.target.id === 'focus') view.setView({ lens: Number(ev.target.value) })
  })
  document.addEventListener('keydown', ev => {
    if (c.mode === 'cover') return
    if (ev.code === 'Escape') {
      if (c.dialog) {
        dialog()
        return
      }
      if (c.mode === 'edit') {
        edit.reset()
        edit.choose(-1)
      } else act(c.mode === 'photo' ? 'return' : 'edit')
      return
    }
    if (c.dialog || ev.target.tagName === 'TEXTAREA' || ev.target.tagName === 'INPUT') return
    if ((ev.metaKey || ev.ctrlKey) && ev.code === 'KeyZ') {
      ev.preventDefault()
      act(ev.shiftKey ? 'redo' : 'undo')
      return
    }
    if (ev.ctrlKey || ev.metaKey) return
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(ev.code))
      ev.preventDefault()
    edit.keys.add(ev.code)
    if (ev.repeat) return
    if (c.mode === 'walk' && ev.code === 'Space') act('jump')
    if (c.mode === 'walk' && ev.code === 'KeyE') act('interact')
    if (c.mode === 'photo' && ev.code === 'Space') snapshot()
    if (c.mode === 'edit' && (ev.code === 'Backspace' || ev.code === 'Delete')) act('remove')
    if (c.mode === 'edit' && /^Digit[1-8]$/.test(ev.code))
      act('tool-' + keys[Number(ev.code[5]) - 1])
  })
  document.addEventListener('keyup', ev => edit.keys.delete(ev.code))
  function tick(now) {
    runner = 0
    if (!alive || hidden || paused || document.hidden) return
    const cap =
      c.mode === 'cover' ? (low ? 21 : 30) : c.mode === 'walk' || edit.active ? 60 : low ? 30 : 45
    if (stamp > 0 && now - stamp < 1000 / cap - 1) {
      schedule()
      return
    }
    const dt = stamp === 0 ? 0 : Math.min(0.1, (now - stamp) / 1000)
    stamp = now
    const quiet = m.matches
    view.playerView.quiet = quiet
    const cover = c.mode === 'cover'
    if (!quiet) elapsed += dt
    if (cover) {
      const base = detail || c.recipe ? localHour : 15.72
      e.setSun(quiet ? base : base + (detail || c.recipe ? 0.12 : 1.24) * Math.sin(elapsed * 0.112))
    }
    edit.update()
    if (!c.dialog) {
      lastActive += dt
      while (lastActive >= 1 / 60) {
        edit.steer(1 / 60)
        lastActive -= 1 / 60
      }
    }
    const lensTime = quiet ? 3.5 : elapsed
    view.display.budget = 1000 / cap
    view.display.begin(now, !document.hidden)
    try {
      render(lensTime)
    } finally {
      view.display.end()
    }
    if (c.mode === 'walk') updateWalk(c)
    if (c.mode === 'photo') {
      const p = view.getView()
      const metrics = $('metrics')
      const label =
        'X ' +
        p.x.toFixed(1) +
        '  Z ' +
        p.z.toFixed(1) +
        '   ·   ' +
        Math.round(((((p.yaw * 180) / Math.PI) % 360) + 360) % 360) +
        '°  ·  ' +
        p.distance.toFixed(1) +
        ' m'
      if (metrics && metrics.textContent !== label) metrics.textContent = label
    }
    if (!posted) {
      posted = true
      send('ready', { width: canvas.width, height: canvas.height })
    }
    frame++
    if (!cover || !quiet) schedule()
  }
  function schedule() {
    if (alive && !runner && !hidden && !paused && !document.hidden)
      runner = requestAnimationFrame(tick)
  }
  function restart() {
    if (hidden || paused || document.hidden) view.display.pause()
    stamp = 0
    schedule()
  }
  document.addEventListener('visibilitychange', restart)
  window.addEventListener('resize', restart)
  m.addEventListener?.('change', restart)
  const observer = new IntersectionObserver(items => {
    hidden = !items[0].isIntersecting
    restart()
  })
  observer.observe(canvas)
  window.addEventListener('message', ev => {
    if (!canPost || ev.source !== window.parent || ev.origin !== location.origin) return
    const d = ev.data
    if (!d || d.channel !== 'veyra-island' || d.version !== 1 || typeof d.type !== 'string') return
    if (d.type === 'recipe' && hasRecipe(d.id)) {
      replace(d.id)
      return
    }
    if (['edit', 'cover', 'walk', 'photo'].includes(d.type)) {
      activate(d.type)
      return
    }
    if (d.type === 'state') send('ready')
    if (d.type === 'pause') {
      paused = true
      view.display.pause()
      send('paused')
    }
    if (d.type === 'resume') {
      paused = false
      restart()
      send('resumed')
    }
  })
  window.addEventListener('pagehide', event => {
    if (!event.persisted) {
      alive = false
      observer.disconnect()
      edit.dispose()
      view.dispose()
    }
  })
  const initial = query.get('recipe')
  if (hasRecipe(initial) && !(shared && !preview)) replace(initial)
  else if (!preview) {
    if (shared) {
      if (open(shared)) readView()
      else notify('This island link is incomplete.')
    } else {
      const data = storage.get('world', null)
      if (data) open(data)
    }
  }
  if (!preview && query.get('walk') === '1') activate('walk')
  else {
    view.setMode(c.mode)
    ui()
    schedule()
  }
  if (__ISLAND_INSPECT__)
    window.cala = {
      vm,
      view,
      c,
      act,
      activate,
      edit,
      get frame() {
        return frame
      },
    }
}
try {
  main()
} catch (err) {
  console.error(err)
  $('notice').textContent = 'Enable WebGL 2 to explore the island.'
}
