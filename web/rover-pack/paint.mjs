// Paint, pictures and stickers on every side of the rover.
// Called once, after the hooks in pack.mjs exist. It may add hooks and wrap old ones.
import { useDigits } from './paint/draw.mjs'
import { wrap } from './paint/shell.mjs'
import { WIDTH, makeSheet } from './paint/sheet.mjs'

const NUMBERS = ['07', '22', '31', '68', '12', '54', '16', '93']

export function paint(host, pack) {
  const T = host.paint3d
  useDigits(T.digits)
  const lower = pack.lower
  pack.lower = mesh => lower(wrap(mesh))

  /** The paint of one rover. The game makes it with the rover. */
  pack.sheet = ({ skin, plate, hero, quality, art }) => {
    void art
    const kind = !hero ? 'rival' : host.race() || host.screen() === 'loading' ? 'hero' : 'pit'
    const { map } = makeSheet(T, WIDTH[kind][Math.max(0, quality)], {
      skin,
      text: plate ?? NUMBERS[skin] ?? NUMBERS[0],
    })
    return {
      map,
      uniform: { paintSheet: { value: map } },
      setDecal() {},
      dispose: () => map.dispose(),
    }
  }
  pack.bare = art => art?.side === 'lid'
  pack.paint3d = {
    thumb(skin, width) {
      const c = document.createElement('canvas')
      c.width = width
      c.height = Math.round(width * 0.64)
      return c
    },
  }
}
