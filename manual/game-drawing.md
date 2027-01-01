# Drawing and playing a 2D game

A project contains the rules, artwork and control mapping. Veyra advances it by a fixed time step. A frame describes what is visible at one step. The painter converts that frame to a regular HTML canvas. It never advances the game or listens for input. This separation lets the player, editor, replay viewer and PNG exporter all use the same picture.

## Build a one-turn puzzle with an agent

> Use the Prism Foundry board and place a red source at (92, 92), a mirror at (284, 92) and a red receiver at (284, 284). Verify that one turn wins with 95 points. Export the final frame and a playable HTML file.

## Try a complete game

Open [the game editor](https://veyra-lang.github.io/engine/studio/play.html#prism) and choose **Prism Foundry**. Tap the mirrors to route the red, green and blue beams. A triangular prism lets a beam continue straight and sends a second beam around the corner. The dots under the rim tell you which colours a receiver requires. The central lens shows what it has. A check appears on an exact match.

Arrow keys select a piece, Space turns it, Z undoes one change and H highlights a move. One press makes one change even if the key stays down. A turn costs five points and a successful hint costs twenty. By default each lit receiver earns one hundred. The seventh chamber needs six turns for three receivers. To try the solution by hand, count rows and columns from one at the top left.

| Turn | Row | Column |
| --- | --- | --- |
| 1 | 2 | 5 |
| 2 | 4 | 3 |
| 3 | 4 | 5 |
| 4 | 5 | 7 |
| 5 | 6 | 3 |
| 6 | 7 | 4 |

In chambers eight and nine, matching the light unlocks a timing puzzle. Tap each source to cycle its delay from zero through five beats. Light needs one beat per cell and an extra beat for each reflection. Press Enter or **Send**. If the pulses arrive apart, the top line reports the gap in beats. Try delaying the shorter route and send again.

The project includes the full [Glass solver](https://github.com/veyra-lang/engine/blob/main/gallery/glass/sim.vey), a [board adapter](https://github.com/veyra-lang/engine/blob/main/packages/engine/paint/optics.vey) and [editable rules](https://github.com/veyra-lang/engine/blob/main/packages/engine/paint/rules.vey). The supplied recordings contain ordinary presses and releases. Replaying a recording still runs the solver on every step.

## Reproduce the result from a checkout

With the repository dependencies installed, run this from its root.

```sh
node --input-type=module <<'JS'
import { Game } from './packages/engine/play/index.mjs'
import { glassProject, glassRun } from './packages/engine/paint/index.mjs'

const game = new Game(glassProject(7))
try {
  for (const word of glassRun(7)) game.step(word)
  console.log(game.tick, game.result, game.state.turnScore)
  if (game.tick !== 227 || game.result !== 'won' || game.state.turnScore !== 270)
    throw Error('Unexpected outcome')
  const saved = game.replay()
  const check = Game.fromReplay(saved)
  try {
    console.log(check.state)
  } finally {
    check.dispose()
  }
} finally {
  game.dispose()
}
JS
```

`glassProject(n)` returns a fresh, editable project for chamber 1 through 9. `glassRun(n)` returns the corresponding `Int32Array`. Both default to chamber 7. A solution only applies to the layout and controls that produced it. Use `game.testSource()` to turn a playthrough of your own version into a self-contained Veyra program with a test of the final state.

## Put the game on a page

Use the matching 0.4.0 packages of `@veyra-lang/engine` and `@veyra-lang/veyra` in a browser project with a JavaScript bundler. Give the canvas its own size through CSS. A border or padding belongs on its wrapper so pointer coordinates correspond to the drawing area.

```html
<canvas id="board" aria-label="Prism Foundry. Rotate mirrors to light every receiver."></canvas>
<button id="save">Save frame</button>
<output id="score" aria-live="polite"></output>
<style>
  #board { display: block; width: min(94vw, 760px); aspect-ratio: 1; touch-action: none }
</style>
```

This small host accepts one tap or key press per turn, with a release between turns. It is designed for the puzzle. A driving game would keep the current direction pressed for successive steps instead.

```js
import { Game, encodeInput, gameLimits } from '@veyra-lang/engine/play'
import { createPainter, glassProject } from '@veyra-lang/engine/paint'

const project = glassProject()
const game = new Game(project)
const canvas = document.querySelector('#board')
const score = document.querySelector('#score')
const painter = createPainter(canvas, project, {
  reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
})
const queue = []
const events = new AbortController()
const options = { signal: events.signal }

canvas.addEventListener(
  'pointerdown',
  event => {
    const point = painter.point(event.clientX, event.clientY)
    if (point && queue.length < 16)
      queue.push(
        encodeInput(project, {
          pointer: { x: point.u, y: point.v, down: true },
        }),
        0,
      )
  },
  options,
)
window.addEventListener(
  'keydown',
  event => {
    if (
      event.repeat ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.target instanceof HTMLButtonElement
    )
      return
    const action = project.actions.find(a => a.keys.includes(event.code))
    if (!action || queue.length >= 16) return
    event.preventDefault()
    queue.push(encodeInput(project, { actions: [action.id] }), 0)
  },
  options,
)

let last = performance.now(),
  debt = 0,
  request = 0
function draw(now) {
  debt += Math.min(0.1, (now - last) / 1000) * project.hz
  last = now
  while (
    debt >= 1 &&
    game.result === 'running' &&
    game.tick < gameLimits.commands
  ) {
    game.step(queue.shift() ?? 0)
    debt -= 1
  }
  painter.draw(game.frame())
  const full = game.tick >= gameLimits.commands
  const message =
    (full ? 'Recording full' : game.result) + ' · ' + game.state.turnScore
  if (score.textContent !== message) score.textContent = message
  if (!full && game.result === 'running') request = requestAnimationFrame(draw)
}
draw(last)

document.querySelector('#save').addEventListener(
  'click',
  async () => {
    const url = URL.createObjectURL(await painter.snapshot())
    const link = document.createElement('a')
    link.download = 'prism.png'
    link.href = url
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  },
  options,
)

function closeGame() {
  cancelAnimationFrame(request)
  events.abort()
  painter.dispose()
  game.dispose()
}
```

Call `closeGame()` when removing the view. A long-running host should also handle the recording limit, restart, pause, resize while paused and release held controls on blur. The default game clock records at most 36,000 commands per run. At 60 steps per second that is ten minutes.

## Build a different board

Use the project grid of 96 units with its first centre at (92, 92). Valid cell centres go up to (668, 668). The adapter snaps a piece to the cell containing its centre. Outside positions, overlaps and missing sources or receivers block completion. A red rim identifies a conflicting piece. The grid belongs to this project, so you can also turn it off or use a different grid for other games.

| Object tag | Role | Angle in radians | Value |
| --- | --- | --- | --- |
| 1 | Mirror | `π/4` or `-π/4` | Ignored |
| 2 | Splitter | Same as a mirror | Ignored |
| 3 | Source | `0`, `π/2`, `π`, `-π/2` for east, south, west, north | Emitted colour |
| 4 | Receiver | Ignored | Required colour |

Add 1 for red, 2 for green and 4 for blue. For instance, 3 requires red plus green and 7 requires all three. Other object tags are available for your own rules. Width and height resize the visible part, while radius resizes its mount. Art scales stay between 68% and 108% of the original size so the cells remain readable. Changing art size does not move a ray.

Here is a three-piece board for a first experiment. Reuse the imports from the browser example. One turn of the mirror sends the red beam south to the receiver.

```js
const custom = glassProject(1)
custom.objects = [
  { id: 'source', label: 'Red source', tag: 3, x: 92, y: 92, angle: 0, value: 1 },
  { id: 'corner', label: 'Mirror', tag: 1, x: 284, y: 92, angle: -Math.PI / 4 },
  { id: 'goal', label: 'Receiver', tag: 4, x: 284, y: 284, value: 1 },
]
const trial = new Game(custom)
try {
  trial.step(encodeInput(custom, { actions: ['turn'] }))
  for (let i = 0; i < 35; i++) trial.step()
  console.log(trial.result, trial.state.turnScore) // won 95
} finally {
  trial.dispose()
}
```

The timing proof remains valid if you only change initial mirror orientations. Moving pieces between cells, redirecting a source or changing a colour switches the board to a colour puzzle. For a custom layout, H tries every combination of up to seven mirrors and splitters. It restores the board after the search and marks one turn from a shortest solution if found. More than seven pieces can still be played by hand. A missing hint is not a proof of impossibility.

## Design artwork with data

The renderer is independent of the two supplied games. Objects store scene data. The `graphics` array describes pictures in back-to-front order. A layer can emit one shape, an item per static object using `field: 'playObject'`, or an item per entry in a Veyra field or buffer. The same object can have several layers. For example, an envelope has a body, a flap and a glowing rim.

Every numeric binding accepts a literal, a state or parameter name, a field lane such as `'playObject.x'`, or a linear transform such as `{ read: 'pulse', scale: 3, offset: 16 }`. Read a lane from another field only when both fields have the same declared capacity. `active` hides zero values, `when` tests equality and `limit` caps the number of entries considered. A palette maps integer `tint` values to colours with `color` as the fallback. Use six-digit hex colours. For example, add this layer to a board to outline all its receivers.

```js
custom.graphics.push({
  id: 'targetGuide',
  label: 'Goal marker',
  kind: 'ring',
  field: 'playObject',
  when: { read: 'playObject.tag', equals: 4 },
  x: 'playObject.x',
  y: 'playObject.y',
  radius: 45,
  color: '#ffe590',
  strokeWidth: 2,
  glow: 4,
})
```

All positions are in world units. The origin is at the top left. Positive X points right and positive Y points down. Angles are clockwise radians measured from the right. Every shape except a line is centred at its position.

| Shape | Geometry and picking |
| --- | --- |
| `disc`, `ring` | `radius` sets the circle, `strokeWidth` sets ring thickness. A hollow centre passes through. |
| `rect` | Width, height and optional corner radius. |
| `kite`, `polygon` | Width and height with regular polygon `sides` from 3 to 12. |
| `path` | A closed silhouette of 3 to 64 pairs in `points: [x0, y0, x1, y1, ...]`. Each coordinate runs from −1 to 1 relative to half the width or height. Filling and picking use the even–odd rule. |
| `line` | From `x, y` to `x2, y2` with round caps. `width` gives thickness. |
| `sprite` | Embedded PNG asset id in `asset`. Picking samples source alpha before display filtering. |
| `text` | Height is the font size and width limits the text. Picking uses the box. Write `Score {value}` to insert the current score. |

Choose a project `surface` of `plain`, `paper`, `slate` or `water`. The latter three build a seeded texture over the background colour. Filled shapes support `flat`, `enamel`, `metal`, `glass`, `stone` and `glow` finishes. A stone on water has foam along its rim. The numeric `glow` binding controls the halo. `shadow` offsets a solid shape or adds a shadow to text and sprites. A reflected beam uses two end points, so rotate that line by computing its ends in Veyra.

Declare effects on the project before calling `playEmit` in Veyra. For example, the following event is a burst of sparks. During a replay its seed and age come from the recorded tick and event sequence.

```js
custom.events.push({
  id: 'collect',
  label: 'Collect',
  effect: 'spark',
  color: '#fff3ac',
  duration: 0.6,
  count: 16,
})
```

The following small game uses the same event on a 568 by 568 board. It emits one spark burst at the centre on the first tick. The game runtime supplies `playReset`, `playStep`, `playEmit` and the event constants. Create a board with a `collect` event before running these rules.

```veyra game=spark
fn start() {}

fn advance(command: int) {
    if playTick == 1 {
        playEmit(EVT_collect, 284.0, 284.0)
    }
}

pub fn main() -> int {
    playReset()
    playStep(0)
    playStep(0)
    return playCount
}

test "one event on the first tick" {
    assert main() == 1
    assert playMessage[0].kind == EVT_collect
    assert playMessage[0].tick == 1
}
```

Other effects are `ring`, `pulse`, `burst`, `trail` and `label`. The optional last three arguments to `playEmit` give the value and two velocity components in world units per second. Events use the last 128 messages and at most 128 particles per effect. Reduced motion keeps the scenery still and replaces moving particles with fading markers. Scripted gameplay motion, including a laser pulse, remains under Veyra's control.

For original art, use `importAsset` from `@veyra-lang/engine/assets` on a local PNG.

```js
const image = importAsset(await file.arrayBuffer(), {
  id: 'star',
  name: file.name,
})
custom.assets.push(image)
custom.graphics.push({
  id: 'badge',
  label: 'Star',
  kind: 'sprite',
  asset: image.id,
  x: 380,
  y: 380,
  width: 56,
  height: 56,
  angle: 0,
})
```

Apply your edited project with a fresh `Game` and `painter.setProject(game.project)`. Then draw its first frame. The project embeds the sprite and the renderer needs no remote image. A project can contain up to 128 layers and 8,192 possible shapes in total, including at most 1,024 sprite instances. These are storage and validation limits. Actual frame time depends on screen area, materials, particles and device speed.

## Fit the screen and export a frame

`createPainter(canvas, project, options)` returns a synchronous painter. Use `draw(game.frame(), view)` after a step, a seek or a resize. For a compiled game without the clock, the equivalent input is `readFrame(project, vm)` from `@veyra-lang/engine/play`.

- `view.camera` has optional centre coordinates `x`, `y` and a `zoom` between 0.05 and 64. One fits the entire project.
- `view.grid: true` follows the project grid, falling back to 32-unit intervals. A positive number gives an interval starting at the world origin. Very small intervals are doubled until the visible lines are far enough apart.
- `view.selected` accepts a layer id, a scene object id or a specific `{ id, index }` from a frame. A selected multi-part object gets one enclosing box.
- `painter.box` gives the world rectangle in CSS pixels relative to the canvas, its scale, pixel ratio and rotation flag. A zoomed view can extend past the edges.
- `screen(x, y)` maps world coordinates to the same viewport coordinates used by `PointerEvent.clientX` and `clientY`. `point(clientX, clientY)` maps back, returning world `x, y` and normalised `u, v`. It returns `null` outside the project. During an active drag, pass a third argument of `true` to clamp and inspect `inside`.
- `pick(clientX, clientY)` returns the topmost visible shape under a point. Use `{ objectsOnly: true }` as a third argument to pick through labels or rays belonging to separate graphics. Effects, shadows and halos do not intercept a click.
- `resize(w, h, dpr)` fixes logical dimensions and density for subsequent draws. `resize()` resumes automatic sizing. The default live pixel budget is 6,000,000 and `options.maxPixels` can change it. Either edge is limited to 8,192 pixels. Use `options.letterbox` to set the colour of the margins.

For a landscape game that permits a quarter-turn, a host can let the larger fit win. The editor normally keeps the original orientation while placing objects.

```js
const fit = (w, h) => Math.min(canvas.clientWidth / w, canvas.clientHeight / h)
const rotate =
  project.portrait === 'rotate' &&
  fit(project.height, project.width) > fit(project.width, project.height)
painter.draw(game.frame(), { rotate })
```

This rotates the display clockwise. The pointer conversion already reverses it for the rules. A host offering screen-relative directions should map screen up to world left, right to up, down to right and left to down. A stored recording always uses world directions.

`await painter.snapshot({ scale: 2 })` returns a PNG Blob of the complete world. The default scale is two. The export includes gameplay effects and omits editor guides, selection, camera crop, display rotation and margins. Use a smaller scale on large worlds. Each export is capped at 16,777,216 pixels and 8,192 pixels per edge. The current frame and embedded assets must stay available until the draw call. Treat frame records as immutable after submission.

`painter.dispose()` releases textures and sprite references. A painter retains at most one textured background and a cache of at most 160 material images totalling at most 6,291,456 pixels. The visible canvas, embedded sprites, temporary export surfaces and browser graphics buffers are additional memory.

## Verify the implementation

Run these checks at the repository root with its development dependencies and browser binaries installed.

```sh
node tools/glass-template.mjs --check
node --test tests/play-paint.test.mjs
node tests/play-paint-browser.mjs --both
node tests/play-paint-browser.mjs --firefox
```

After an intentional change to the original solver or either adapter source, run `node tools/glass-template.mjs` to regenerate the bundled text and the nine optimal move lists. The build checks the original puzzle tests. The Node suite plays every solution and exercises custom layouts, incorrect timing, input history, picking, replay and generated Veyra assertions.

The browser suite uses mouse and touch events on isolated synthetic scenes. It solves the puzzle, steers the boat on a rotated phone-sized canvas, tests alpha picking and sprite replacement, and compares every exported pixel before and after rewind with a different camera. This checks repeatability within each browser. Different browsers can rasterise the same outlines and fonts differently. Device emulation leaves physical touchscreen and mobile graphics performance unmeasured.
