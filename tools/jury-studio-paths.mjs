import assert from 'node:assert/strict'
import { Game } from '../packages/engine/play/index.mjs'
import { Stage } from '../packages/engine/runtime.mjs'
const ids = ['orchard', 'midnight', 'crossing', 'sparks', 'prism', 'tidepost']
export const studioPaths = Object.fromEntries(
  ids.map(id => [
    'studio-' + id,
    async ui => {
      const {
        page,
        cdp,
        width,
        height,
        proof,
        mobile,
        shot,
        inspect,
        swipe,
        click,
        download,
        loc,
        pause,
        reveal,
      } = ui
      const stage = ['orchard', 'midnight', 'crossing'].includes(id)
      await loc('#view canvas').waitFor()
      if (process.argv.includes('--visual')) {
        await shot('chooser')
        if (process.argv.includes('--after')) {
          const cropped = await loc('#examples .choice').evaluateAll(nodes =>
            nodes
              .filter(node => {
                const r = node.getBoundingClientRect()
                return r.x < 0 || r.right > innerWidth || node.scrollWidth > node.clientWidth + 1
              })
              .map(n => n.dataset.key),
          )
          assert.deepEqual(cropped, [])
        }
        if (id === 'orchard') {
          await click('#recent')
          await loc('#projects[open]').waitFor()
          await shot('library')
          await click('#close')
        }
      }
      await reveal('#interact')
      const tick = async () => Number(await loc('#seek').inputValue())
      const label = () => loc('#state').textContent()
      const complete = async () => /Completed|Успех/.test(await label())
      // No automatic initial moves. Reduced motion keeps the preview paused.
      assert.equal(await tick(), 0)
      await click('#interact')
      assert.match(await label(), /Your run|Моя попытка/)
      proof.instructions = await loc('#hint').textContent()
      proof.firstCounters = await loc('#mission').innerText()
      proof.ui = await page
        .locator('#touch button,#pad button')
        .evaluateAll(nodes => nodes.map(c => [c.dataset.control, c.getAttribute('aria-label')]))
      proof.canvas = await loc('#view canvas').boundingBox()
      await shot('start')
      if (process.argv.includes('--preview')) return
      const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space']
      const actions = ['left', 'right', 'up', 'down', 'jump']
      let mask = 0
      async function press(bits) {
        if (mobile) {
          const points = []
          if (mask)
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
          for (const [i, name] of actions.entries())
            if (bits & (1 << i)) {
              const control = await inspect(stage ? '#touch .' + name : '#pad .face-' + name)
              assert(control.hit, 'Offscreen ' + name + ' ' + JSON.stringify(control))
              points.push({ x: control.x, y: control.y, id: i + 1 })
            }
          if (points.length)
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points })
        } else {
          for (const [i, key] of keys.entries()) {
            if ((mask ^ bits) & (1 << i)) {
              if (bits & (1 << i)) await page.keyboard.down(key)
              else await page.keyboard.up(key)
            }
          }
        }
        proof.gestures.push(['keys', bits, await tick()])
        mask = bits
      }
      async function hold(bits, until) {
        await press(bits)
        await page.waitForFunction(
          t =>
            Number(document.getElementById('seek').value) >= t ||
            !document.getElementById('interact').hidden,
          until,
          { timeout: 16000 },
        )
      }
      const start = await tick()
      const point = async (u, v, aspect) => {
        const { x, y, width: w, height: h } = proof.canvas
        const aw = Math.min(w, h * aspect),
          ah = aw / aspect
        const px = x + w * 0.5 + aw * (u - 0.5),
          py = y + h * 0.5 + ah * (v - 0.5)
        proof.gestures.push(['tap', Math.round(px), Math.round(py)])
        if (mobile) await page.touchscreen.tap(px, py)
        else await page.mouse.click(px, py)
        await pause(160)
      }
      if (id === 'orchard') {
        await hold(2, start + 85)
        await hold(18, start + 445)
        await press(0)
      } else if (id === 'midnight') {
        await hold(2, start + 84)
        await hold(18, start + 165)
        await hold(2, start + 189)
        await hold(18, start + 269)
        await hold(2, start + 282)
        await hold(18, start + 423)
        await press(0)
      } else if (id === 'crossing') {
        await hold(2, start + 52)
        await hold(4, start + 162)
        await hold(8, start + 264)
        await hold(2, start + 491)
        await hold(4, start + 506)
        await hold(20, start + 596)
        await hold(6, start + 620)
        await press(0)
      } else if (id === 'prism') {
        // Follow green south and east toward yellow, then north and east
        // toward green. Turn blue north at each corner.
        for (const [x, y] of [
          [2, 3],
          [2, 5],
          [4, 3],
          [4, 1],
          [3, 6],
          [6, 4],
        ])
          await point(0.5 + (x - 3) * 0.126, 0.5 + (y - 3) * 0.126, 1)
      } else if (id === 'sparks') {
        // Button centres measured from the displayed board.
        for (const [x, y] of [
          [0.147, 0.638],
          [0.308, 0.248],
          [0.51, 0.536],
          [0.76, 0.228],
          [0.849, 0.751],
        ])
          await point(x, y, 1.685)
      } else if (id === 'tidepost') {
        // Follow the outer circuit of six post buoys, without boosts.
        let at = start + 90
        await hold(4, at)
        round: while (at < start + 7200) {
          for (const [direction, ticks] of [
            [2, 340],
            [8, 178],
            [1, 340],
            [4, 178],
          ]) {
            at += ticks
            await hold(direction, at)
            if (await loc('#interact').isVisible()) break round
          }
        }
        await press(0)
      }
      await pause(id === 'prism' ? 1800 : 180)
      proof.lastCounters = await loc('#mission').innerText()
      proof.result = await label()
      proof.tick = await tick()
      await shot('end')
      assert(await complete(), 'The finish was not reached: ' + proof.result + ' #' + proof.tick)
      await reveal('#take')
      await click('#take')
      await page.waitForURL(/studio\/(?:index|play)\.html#/)
      await page.waitForFunction(
        n => Number(document.getElementById('seek')?.value) === n,
        proof.tick,
      )
      await pause(290)
      await shot('editor')
      if (stage && process.argv.includes('--visual') && process.argv.includes('--after')) {
        const overlap = await page.evaluate(() => {
          const note = document.querySelector('#message')
          if (note.hidden) return []
          const a = note.getBoundingClientRect()
          return [...document.querySelectorAll('#tally,#follow,#finish')]
            .filter(n => {
              const b = n.getBoundingClientRect()
              return (
                b.width > 0 &&
                b.height > 0 &&
                b.left < a.right &&
                b.right > a.left &&
                b.top < a.bottom &&
                b.bottom > a.top
              )
            })
            .map(n => n.id)
        })
        assert.deepEqual(overlap, [])
      }
      await click(stage ? '#export' : '#publish')
      const file = stage ? '#saveReplay' : '#saveRecording'
      const box = await inspect(file)
      proof.dialog = box.scrolling
      if (!box.hit) {
        const scroller = box.scrolling.find(row => row[2] > row[3] && row[4] === 'auto')
        await reveal(file, scroller ? '#' + scroller[0] : undefined)
      }
      const data = JSON.parse(await download(file))
      const recorded = stage ? Stage.fromReplay(data) : Game.fromReplay(data)
      proof.state = recorded.state
      proof.words = Array.from(recorded.loop.commands()).length
      assert.equal(recorded.loop.tick, proof.tick)
      assert.equal(proof.words, proof.tick)
      assert.equal(proof.state.won, true)
      const state = proof.state
      if (stage) {
        assert(proof.lastCounters.includes(state.lights + '/' + state.required))
      } else if (id === 'prism') {
        assert(proof.lastCounters.includes(state.locked + '/' + state.required))
        assert.equal(state.moves, 6)
      } else if (id === 'sparks') {
        assert(proof.lastCounters.includes(state.lit + '/' + state.playObjects))
      } else {
        assert(proof.lastCounters.includes(state.mail + '/' + state.target))
        assert(proof.lastCounters.includes(state.charge + '%'))
        assert.equal(state.seconds, 0)
        assert(state.hearts > 0)
      }
      recorded.dispose()
    },
  ]),
)
