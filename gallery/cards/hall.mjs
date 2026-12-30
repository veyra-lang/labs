// The hall around the table: candles, dust, cards that travel, blows that
// land and the sound of them. It compares the state before and after a
// choice and never writes to the rules.
import { circle, line, rect, txt } from '../paint.mjs'
import { calm, chase, ease, sheet, Shake } from '../juice.mjs'
import { tones } from '../tones.mjs'

const seen = ['hp', 'cap', 'foe', 'maxFoe', 'block', 'armour', 'edict', 'act', 'intent', 'outcome']
const seen2 = ['roundNo', 'turns', 'skipped', 'reign', 'charter']

export function hall(app) {
  const { get } = app
  const still = calm(),
    air = sheet(app),
    shake = new Shake(8)
  const spots = { foe: [0, 0], me: [0, 0], law: [0, 0], side: 200 }
  const fire = tones.bed('candles', { type: 'lowpass', hz: 240, q: 0.7, rate: 0.5 })
  let ghosts = [],
    slash = null,
    dealt = 0,
    lunge = -9,
    hurt = -9,
    struck = -9,
    stamp = -9,
    enter = 0,
    shown = { hp: 0, foe: 0 },
    last = 0,
    now = 0,
    before = null
  const read = () => {
    const s = {}
    for (const key of [...seen, ...seen2]) s[key] = app.e[key] ? Number(get(key)) : 0
    return s
  }
  const at = ([x, y]) => [x * app.scale, y * app.scale]
  const say = (where, text, color, size = 26) => {
    const [x, y] = at(where)
    air.floats.add(x, y, text, color, size, 1.3)
  }
  const spray = (where, o) => air.sparks.burst(...at(where), o)
  function strike(id, after) {
    const old = before,
      hit = old.foe - after.foe + Math.max(0, old.armour - after.armour)
    struck = now
    shake.add(id === 3 ? 0.42 : 0.26 + hit * 0.02)
    if (id === 0) {
      tones.noise({ dur: 0.16, gain: 0.3, from: 5200, to: 1400, q: 1.6, after: 0.1, wet: 0.4 })
      tones.note(1900, { type: 'triangle', dur: 0.4, gain: 0.05, to: 1500, after: 0.16, wet: 0.7 })
    } else if (id === 3) {
      tones.note(170, { type: 'sawtooth', dur: 0.2, gain: 0.16, to: 80 })
      tones.noise({ dur: 0.22, gain: 0.26, from: 900, to: 3600, q: 1.4, after: 0.03 })
      tones.play('thud')
    } else {
      for (const k of [0, 0.12, 0.24])
        tones.note(880, { type: 'triangle', dur: 0.12, gain: 0.1, after: k, wet: 0.6 })
    }
    slash = { t: now + 0.12, kind: id }
    spray(spots.foe, {
      n: 14 + hit * 2,
      speed: 240,
      life: 0.7,
      size: 3.4,
      colors: ['#d8472c', '#ffcf7a', '#f7e5b7'],
      gravity: 260,
    })
    if (hit > 0) say(spots.foe, '−' + hit, '#ffb18b', 34)
    else say(spots.foe, 'Blocked', '#cfd8dc', 22)
  }
  return {
    air,
    spots,
    shown,
    mark: () => (before = read()),
    // A new table: nothing flies, the cards are dealt from the side.
    fresh() {
      ghosts = []
      slash = null
      dealt = now
      enter = now
      lunge = hurt = struck = stamp = -9
      shown.hp = get('hp')
      shown.foe = 0
      if (now)
        for (let i = 0; i < 4; i++)
          tones.noise({ dur: 0.05, gain: 0.09, from: 2400, to: 900, after: 0.07 * i })
    },
    // kind is play, edict, finish, appeal or seal. box is the card on the table.
    act(kind, id, box) {
      const old = before,
        after = read()
      if (!old) return
      if (kind === 'play' || kind === 'edict') {
        const target = id === 5 ? spots.law : id === 1 || id === 2 ? spots.me : spots.foe
        if (box && !still) ghosts.push({ id, box, target, t: now })
        tones.noise({ dur: 0.07, gain: 0.12, from: 1800, to: 700 })
        if (id === 1) {
          const gain = after.block - old.block
          tones.note(150, { type: 'triangle', dur: 0.16, gain: 0.3, to: 95, after: 0.16, wet: 0.3 })
          tones.noise({ dur: 0.07, gain: 0.2, from: 900, to: 300, after: 0.16 })
          say(spots.me, '+' + gain + ' guard', '#cfe3b4', 22)
          spray(spots.me, { n: 14, speed: 120, colors: ['#8fae68', '#d6ab5a'], kind: 'paper' })
        } else if (id === 2) {
          tones.chain(1, { root: 62, after: 0.12 })
          say(spots.me, '+' + (after.hp - old.hp), '#a6efc8', 28)
          spray(spots.me, {
            n: 20,
            speed: 90,
            life: 1.1,
            colors: ['#ffd98a', '#a6efc8'],
            gravity: -60,
            around: 30,
          })
        } else if (id === 5) {
          stamp = now + 0.24
          tones.note(82, { type: 'triangle', dur: 0.26, gain: 0.42, to: 48, after: 0.24, wet: 0.3 })
          tones.noise({ dur: 0.05, gain: 0.3, from: 700, after: 0.24 })
          shake.add(0.18)
        } else strike(id, after)
      }
      if (kind === 'appeal') {
        stamp = now
        tones.play('level')
      }
      if (kind === 'finish') {
        dealt = now + (old.intent === 0 ? 0.32 : 0.12)
        for (let i = 0; i < 4; i++)
          tones.noise({
            dur: 0.05,
            gain: 0.08,
            from: 2400,
            to: 900,
            after: dealt - now + 0.07 * i,
          })
        if (old.skipped) say(spots.foe, 'Skips a turn', '#e7bf73', 20)
        else if (old.intent === 0) {
          const loss = old.hp - after.hp
          lunge = now
          if (loss > 0) {
            hurt = now + 0.14
            shake.add(0.3 + loss * 0.045)
            tones.play(loss > 7 ? 'hurt' : 'thud')
            tones.note(70, { type: 'sine', dur: 0.4, gain: 0.35, to: 38, after: 0.1 })
            say(spots.me, '−' + loss, '#ff8a66', 34)
            spray(spots.me, {
              n: 10 + loss * 2,
              speed: 230,
              life: 0.7,
              colors: ['#d8472c', '#7c2419', '#ffb18b'],
              gravity: 320,
            })
          } else {
            tones.note(320, {
              type: 'triangle',
              dur: 0.2,
              gain: 0.2,
              to: 210,
              after: 0.1,
              wet: 0.6,
            })
            say(spots.me, 'Blocked', '#cfe3b4', 24)
          }
        } else if (old.intent === 1 && after.armour > old.armour)
          say(spots.foe, '+' + (after.armour - old.armour) + ' guard', '#cfd8dc', 22)
        else if (old.intent === 2 && after.foe > old.foe)
          say(spots.foe, '+' + (after.foe - old.foe), '#a6efc8', 24)
      }
      if (after.outcome > 0 && old.outcome === 0) {
        tones.play(after.outcome === 2 ? 'win' : 'level')
        spray(spots.foe, {
          n: 70,
          speed: 420,
          life: 1.6,
          size: 5,
          colors: ['#d6ab5a', '#f7e5b7', '#a03924'],
          kind: 'paper',
          gravity: 240,
          around: 80,
        })
        shake.add(0.8)
      }
      if (after.outcome < 0) tones.play('lose')
      before = after
    },
    // Candle light under everything else.
    room(g, t, w, h) {
      const dt = Math.min(0.05, Math.max(0, t - last))
      last = now = t
      shake.step(dt, t)
      fire.set(still ? 0 : 0.03 + 0.01 * Math.sin(t * 3.1), 240 + 60 * Math.sin(t * 1.7))
      shown.hp = chase(shown.hp, get('hp'), 5, dt)
      shown.foe = chase(shown.foe, get('foe'), 5, dt)
      const flame = still ? 0 : Math.sin(t * 9.1) * 0.5 + Math.sin(t * 13.7) * 0.3
      for (const [x, y, r, color] of [
        [w * 0.03, h * 0.1, h * 0.85, '#c06a1e'],
        [w * 0.97, h * 0.16, h * 0.8, '#a4551c'],
      ]) {
        const size = r * (1 + 0.035 * flame)
        const light = g.createRadialGradient(x, y, 0, x, y, size)
        light.addColorStop(0, color + '66')
        light.addColorStop(0.45, color + '24')
        light.addColorStop(1, '#0000')
        rect(g, 0, 0, w, h, light)
      }
      const edge = g.createRadialGradient(
        w / 2,
        h / 2,
        h * 0.4,
        w / 2,
        h / 2,
        Math.hypot(w, h) * 0.6,
      )
      edge.addColorStop(0, '#0000')
      edge.addColorStop(1, '#060403b8')
      rect(g, 0, 0, w, h, edge)
      if (still) return
      for (let i = 0; i < 26; i++) {
        const u = (i * 0.618 + 0.02 * Math.sin(t * 0.3 + i)) % 1,
          v = (((i * 0.377 - t * 0.011 * (1 + (i % 4) * 0.5)) % 1) + 1) % 1
        g.globalAlpha = 0.1 + 0.3 * Math.max(0, Math.sin(t * 0.8 + i * 1.7))
        circle(g, u * w, v * h, 0.9 + (i % 3) * 0.6, '#ffce7c')
      }
      g.globalAlpha = 1
    },
    // The ruler breathes, leans in to strike and flinches when hit.
    ruler(g, x, y, side, paint) {
      const age = now - lunge,
        lean = age >= 0 && age < 0.4 ? Math.sin((age / 0.4) * Math.PI) : 0,
        pain = Math.max(0, 1 - (now - struck) / 0.35),
        come = still ? 1 : ease.out(Math.min(1, (now - enter) / 0.6)),
        breath = still ? 0 : Math.sin(now * 1.5)
      spots.foe = [x + side / 2, y + side / 2]
      spots.side = side
      g.save()
      g.translate(x + side / 2 + (pain ? Math.sin(now * 70) * 6 * pain : 0), y + side / 2)
      const grow = 1 + 0.1 * lean
      g.scale(grow, grow)
      g.globalAlpha = come
      if (!still) {
        const halo = g.createRadialGradient(0, 0, side * 0.3, 0, 0, side * 0.86)
        halo.addColorStop(0, lean ? '#d8472c88' : '#d6ab5a40')
        halo.addColorStop(1, '#0000')
        rect(g, -side, -side, side * 2, side * 2, halo)
      }
      g.save()
      g.beginPath()
      g.rect(-side / 2, -side / 2, side, side)
      g.clip()
      const zoom = 1.035 + 0.012 * breath + 0.12 * (1 - come)
      g.scale(zoom, zoom)
      g.translate(0, breath * side * 0.005)
      paint(-side / 2, -side / 2, side)
      g.restore()
      if (pain) rect(g, -side / 2, -side / 2, side, side, 'rgba(255,214,170,' + 0.55 * pain + ')')
      rect(g, -side / 2 - 1, -side / 2 - 1, side + 2, side + 2, null, 0, '#d6ab5a', 1)
      rect(g, -side / 2 + 5, -side / 2 + 5, side - 10, side - 10, null, 0, '#efd59877', 1)
      g.restore()
    },
    // Where card i stands while it is being dealt.
    deal(i, w) {
      if (still) return [0, 0, 1]
      const k = ease.out(Math.max(0, Math.min(1, (now - dealt - i * 0.07) / 0.36)))
      return [(1 - k) * w * 0.35, (1 - k) * 60, k]
    },
    lift: i => (still ? 0 : Math.sin(now * 1.3 + i * 1.1) * 1.6),
    get stamp() {
      return now - stamp
    },
    offset: () => [shake.x, shake.y],
    // Flying cards, the cut across the ruler and the red edge of a wound.
    above(g, w, h, art) {
      ghosts = ghosts.filter(f => now - f.t < 0.42)
      for (const f of ghosts) {
        const k = (now - f.t) / 0.42,
          go = ease.in ? ease.in(k) : k * k,
          { box } = f,
          x = box.x + box.w / 2 + (f.target[0] - box.x - box.w / 2) * go,
          y = box.y + box.h / 2 + (f.target[1] - box.y - box.h / 2) * go - Math.sin(k * 3.1) * 30,
          s = 1 - 0.62 * go
        g.save()
        g.translate(x, y)
        g.rotate((f.target[0] < box.x ? -1 : 1) * 0.3 * k)
        g.scale(s, s)
        g.globalAlpha = 1 - go * go * 0.85
        rect(g, -box.w / 2, -box.h / 2, box.w, box.h, '#eddeb9', 4, '#1a1611', 2)
        art(f.id, -box.w / 2 + 8, -box.h / 2 + 8, box.w - 16, box.h - 16)
        g.restore()
      }
      if (slash && now >= slash.t) {
        const k = (now - slash.t) / 0.26,
          r = spots.side * 0.62,
          [x, y] = spots.foe
        if (k >= 1) slash = null
        else {
          g.save()
          g.globalAlpha = 1 - k
          g.lineCap = 'round'
          if (slash.kind === 4) circle(g, x, y, r * (0.3 + k * 0.8), null, '#e7bf73', 5 * (1 - k))
          else {
            const a = Math.min(1, k * 2.4),
              dy = slash.kind === 3 ? 0 : r
            line(
              g,
              [
                [x + r, y - dy],
                [x + r - 2 * r * a, y - dy + 2 * dy * a],
              ],
              '#fff6dc',
              (slash.kind === 3 ? 4 : 9) * (1 - k),
            )
          }
          g.restore()
        }
      }
      const wound = Math.max(0, 1 - (now - hurt) / 0.6)
      const weak =
        get('hp') / get('cap') < 0.3 && !get('outcome') ? 0.32 + 0.12 * Math.sin(now * 4) : 0
      const red = now >= hurt ? Math.max(wound, still ? weak && 0.3 : weak) : weak
      if (red > 0) {
        const edge = g.createRadialGradient(
          w / 2,
          h / 2,
          h * 0.34,
          w / 2,
          h / 2,
          Math.hypot(w, h) * 0.56,
        )
        edge.addColorStop(0, '#0000')
        edge.addColorStop(1, 'rgba(176,34,16,' + 0.75 * red + ')')
        rect(g, 0, 0, w, h, edge)
      }
    },
    // The player's own bar. Lost health stays pale for a moment.
    health(g, x, y, w) {
      const cap = Math.max(1, get('cap')),
        hp = get('hp')
      rect(g, x, y - 4, w, 9, '#080806', 2, '#846943')
      rect(
        g,
        x + 1,
        y - 3,
        ((w - 2) * Math.min(cap, Math.max(hp, shown.hp))) / cap,
        7,
        '#f4c99a',
        1,
      )
      rect(g, x + 1, y - 3, ((w - 2) * hp) / cap, 7, hp / cap < 0.3 ? '#c8371f' : '#5f8a4c', 1)
    },
    seal(g, x, y, r, text) {
      const k = now - stamp
      if (still || k < 0 || k > 1.4) return
      const s = k < 0.16 ? 2.4 - (1.4 * k) / 0.16 : 1
      g.save()
      g.translate(x, y)
      g.rotate(-0.2)
      g.scale(s, s)
      g.globalAlpha = Math.min(1, (1.4 - k) / 0.4) * Math.min(1, k / 0.08)
      circle(g, 0, 0, r, '#7c2419', '#d6ab5a', 2)
      circle(g, 0, 0, r * 0.8, null, '#f3d288ba', 1)
      txt(g, text, 0, 0, r * 0.9, '#f7e5b7', 'center')
      g.restore()
    },
  }
}
