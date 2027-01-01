// The circuit editor: build a circuit on a map, drive it, send it as a link.
// Called once, after the hooks in pack.mjs exist. It may add hooks and wrap old ones.
//
//   editor-line.mjs    from points to a road          editor-desk.mjs    the screen
//   editor-sketch.mjs  the circuit as it is kept      editor-drive.mjs   driving it, the bot
//   editor-edits.mjs   everything a hand can do       editor-pages.mjs   my circuits, sharing
//   editor-link.mjs    a circuit as a short text      editor-shelf.mjs   where they are kept
//   editor-map.mjs     the drawing                    editor-shapes.mjs, editor-starts.mjs
import { build } from './course/build.mjs'
import { decode } from './editor-link.mjs'
import { idOf, planOf, roadOf } from './editor-sketch.mjs'
import { begin } from './editor-starts.mjs'
import { desk as makeDesk } from './editor-desk.mjs'
import { drives as makeDrives } from './editor-drive.mjs'
import { pages as makePages } from './editor-pages.mjs'
import { shelf as makeShelf } from './editor-shelf.mjs'

export function editor(host, pack) {
  let store = null
  try {
    store = pack.garage?.store ?? localStorage
  } catch {
    // Without storage circuits last until the page closes.
    const all = new Map()
    store = { getItem: k => all.get(k) ?? null, setItem: (k, v) => void all.set(k, v) }
  }
  const shelf = makeShelf(store)
  const drives = makeDrives(host, pack, shelf)
  const desk = makeDesk(host, pack, { shelf, drives })
  const pages = makePages(host, pack, { shelf, drives, desk })

  pack.editor = {
    /** Open a circuit of the shelf by its key, or begin a new one. */
    open(key) {
      const record = key ? shelf.find(key) : null
      desk.open(record ?? shelf.make(begin(shelf.list.length)))
    },
    /** What the menus show: { id, name, time }. */
    list: () => shelf.list.map(r => ({ id: r.key, name: r.sketch.name, time: shelf.best(r) })),
    /** The page of one circuit. */
    drive(key) {
      const record = shelf.find(key)
      if (record) pages.circuit(record)
    },
    // An empty shelf opens the editor, so the way out of it leads to the page itself.
    home: record => (record ? pages.circuit(record) : pages.home()),
    share: pages.share,
    revisit: pages.back,
    shelf,
    desk,
  }
  /** For races with others on a circuit of a player. */
  pack.buildCircuit ??= build
  // An empty shelf has nothing to show: go and build.
  pack.screens.workshop = () => (shelf.list.length ? pages.home() : pack.editor.open())

  /** A link with a circuit: show it, whoever sent it. */
  function arrive(first) {
    const text = /[#&]circuit=([\w-]+)/.exec(location.hash)?.[1]
    // A circuit that the server has: its number is enough.
    const number = Number(/[#&]world=(\d{4,13})(?!\d)/.exec(location.hash)?.[1] ?? 0)
    if (!text && !number) return false
    history.replaceState(null, '', location.pathname + location.search)
    if (number) {
      if (first === true) boot()
      host.leaveRace()
      pages.world(number)
      return true
    }
    try {
      const { sketch, best } = decode(text)
      const id = idOf(planOf(sketch, roadOf(sketch)))
      const record = shelf.same(id) ?? shelf.make(sketch, { mine: false, claimed: best })
      host.leaveRace()
      pages.circuit(record)
    } catch (error) {
      host.notice(error.message, 5000)
      return false
    }
    return true
  }
  const boot = pack.boot
  pack.boot = () => {
    if (!arrive(true)) boot()
  }
  addEventListener('hashchange', arrive)
}
