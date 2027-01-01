// Paint, pictures and stickers on every side of the rover.
// Called once, after the hooks in pack.mjs exist. It may add hooks and wrap old ones.
import {
  LIMITS,
  fromDecal,
  openPaint,
  pack as shorten,
  picsOf,
  stillWebp,
  tidy,
} from './paint/art.mjs'
import { closet, shrink } from './paint/closet.mjs'
import { useDigits } from './paint/draw.mjs'
import { editor } from './paint/editor.mjs'
import { fromLink } from './paint/maker.mjs'
import { forRoom, fromRoom } from './paint/room.mjs'
import { SIX, shellOf, wrap } from './paint/shell.mjs'
import { WIDTH, base, makeSheet } from './paint/sheet.mjs'
import { NUMBERS } from './plates.mjs'
import { tail } from './tail.mjs'

/** A part of a sheet as a canvas `width` pixels wide. */
function cut(sheet, x, y, w, scale, width) {
  const c = document.createElement('canvas')
  c.width = width
  c.height = Math.round(width * 0.64)
  const ctx = c.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(sheet, x * scale, y * scale, w * scale, w * 0.64 * scale, 0, 0, c.width, c.height)
  return c
}

export function paint(host, pack) {
  const at = host.paint3d
  useDigits(at.digits)
  const store = closet(host, pack)
  // Every part of a body goes through here and learns its place on the sheet.
  pack.tail = tail
  pack.vinyl = (mesh, kind) => wrap(mesh, shellOf(kind))

  let pit = null // the sheet of the rover in the garage
  // The number at the back makes room for turbines. In the garage parts change without a new rover.
  const jetsOf = build => Math.min(2, build?.turbine | 0)
  let latest = null // the sheet of the rover that is being built
  let fit = null
  function listen() {
    if (fit || !pack.fit) return
    fit = pack.fit
    pack.fit = rover => {
      const sheet = latest
      latest = null
      const kit = fit(rover)
      const wear = kit?.wear
      if (!sheet || !wear) return kit
      kit.wear = (build, how) => {
        wear(build, how)
        const jets = jetsOf(build)
        if (jets !== sheet.look.jets && sheet.canvas.width) sheet.draw({ ...sheet.look, jets })
      }
      return kit
    }
  }
  const lookOf = art => ({ design: art?.design, pics: art?.pics, room: art?.room })
  /** The paint of one rover. The game makes it with the rover. */
  pack.sheet = ({ skin, plate, kind, build, hero, quality, art }) => {
    listen()
    const use = !hero ? 'rival' : host.race() || host.screen() === 'loading' ? 'hero' : 'pit'
    // High-resolution stickers for the foreground without multiplying
    // canvas memory across thirty rivals.
    const width = pack.inspecting
      ? 1792
      : pack.perf?.full && hero
        ? use === 'pit'
          ? 3584
          : 2560
        : WIDTH[use][Math.min(2, Math.max(0, quality))]
    const sheet = makeSheet(at, width, {
      skin,
      text: plate ?? NUMBERS[skin] ?? NUMBERS[0],
      shell: shellOf(kind),
      jets: jetsOf(build),
      ...lookOf(art),
    })
    if (pack.perf?.full && hero) sheet.map.anisotropy = 12
    if (art?.atlas) {
      sheet.canvas
        .getContext('2d')
        .drawImage(art.atlas, 0, 0, sheet.canvas.width, sheet.canvas.height)
      sheet.map.needsUpdate = true
    }
    if (use === 'pit' && !pack.inspecting) pit = sheet
    latest = use === 'pit' && !pack.inspecting ? sheet : null
    let worn = art
    return {
      map: sheet.map,
      uniform: { paintSheet: { value: sheet.map } },
      setDecal(next) {
        if (next === worn) return
        worn = next
        sheet.draw(lookOf(next))
      },
      dispose() {
        sheet.map.dispose()
        sheet.canvas.width = sheet.canvas.height = 0
        if (pit === sheet) pit = null
      },
    }
  }
  /** Whether a rover goes without the number plate on its lid. */
  pack.bare = art => !!art?.design?.bare

  const small = new Map()
  const paint3d = (pack.paint3d = {
    store,
    get pit() {
      return pit
    },
    /** The picture of a livery: its side. */
    thumb(skin, width) {
      if (!small.has(skin)) {
        const sheet = document.createElement('canvas')
        const { scale } = base(sheet, 1024, { skin, text: NUMBERS[skin] })
        const cell = SIX.cell.right
        small.set(skin, cut(sheet, cell.x + 0.002, cell.y + 0.045, 0.535, scale, 480))
        sheet.width = sheet.height = 0
      }
      const from = small.get(skin)
      return cut(from, 0, 0, from.width, 1, width)
    },
    load: store.load,
    design: () => at.worn()?.design ?? null,
    async list() {
      const we = host.profile()
      const out = []
      for (const id of we.choices) {
        const art = await store.load(id)
        if (art) out.push({ id, worn: we.selected === id, picture: art.image, art })
      }
      return out
    },
    async wear(id) {
      const art = id ? await store.load(id) : null
      host.profile().selected = art ? id : ''
      at.wear(art)
      at.save()
      return art
    },
    /** What the rover wears, for a server that knows paint. */
    async share(art = at.worn()) {
      if (!art?.design) return null
      const pics = []
      let left = LIMITS.pics_all
      const keys = picsOf(art.design)
      for (const [i, key] of keys.entries()) {
        const most = Math.min(LIMITS.pic, Math.floor(left / (keys.length - i)))
        const pic = art.pics[key] && (await squeeze(art.pics[key], most))
        pics.push(pic?.src ?? null)
        left -= pic?.bytes ?? 0
      }
      return { code: shorten(art.design), pics }
    },
    /** The other way: what came from such a server, ready for a rover. */
    async receive(any) {
      const design = openPaint(any)
      if (!design) return null
      const pics = {}
      for (const [key, src] of Object.entries(design.pics ?? {}))
        pics[key] = await at.load(src).catch(() => null)
      return { design, pics }
    },
    /** Today's server: one decal for everything. */
    forRoom: art => forRoom(art, at),
    fromRoom(decal, image) {
      const room = fromRoom(decal, image)
      if (room) return { room, image }
      const design = tidy({
        items: fromDecal(decal, '#0', image.naturalWidth, image.naturalHeight),
        bare: decal.side === 'lid',
      })
      return design && { design, pics: { 0: image }, image }
    },
  })
  async function squeeze(image, most) {
    for (const side of [512, 400, 320, 256, 192, 128, 80]) {
      const canvas = shrink(image, side)
      for (const q of [0.85, 0.65]) {
        const url = canvas.toDataURL('image/webp', q)
        const src = url.startsWith('data:image/webp') ? url : at.lossless(canvas)
        const pic = stillWebp(src, most)
        if (pic) return pic
      }
    }
    return null
  }
  paint3d.open = editor(host, pack, store)

  // A link with a sticker in it: '#sticker=…'. It opens the paint shop, which asks first.
  const boot = pack.boot
  pack.boot = () => {
    boot?.()
    if (!location.hash.includes('sticker=')) return
    const src = fromLink(location.hash)
    history.replaceState(null, '', location.pathname + location.search)
    if (src) paint3d.open({ gift: src })
    else host.notice('This sticker link is broken.', 4500)
  }
}
