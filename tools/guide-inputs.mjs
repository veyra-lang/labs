// Some complete examples compile inside a game. Use the same generated
// symbols as Studio. Keep them available as source next to the listing.
import { gameSources } from '../packages/engine/play/index.mjs'
import { sceneSources, controls } from '../packages/engine/scene.mjs'
import { sampleScene } from '../packages/engine/templates.mjs'

const examples = {
  spark: {
    width: 568,
    height: 568,
    events: [
      {
        id: 'collect',
        label: 'Collect',
        effect: 'spark',
        color: '#fff3ac',
        duration: 0.6,
        count: 16,
      },
    ],
  },
}
export function gameExample(tag, input) {
  const name = tag?.match(/\bgame=(\w+)/)?.[1]
  if (!name) return
  if (name === 'orchard') {
    const level = sampleScene('orchard')
    const where = level.script.indexOf('fn onEvent(')
    if (where < 0) throw Error('The Orchard example needs an onEvent handler.')
    level.script = level.script.slice(0, where) + input.source
    return [
      ...sceneSources(level),
      {
        name: 'walk.vey',
        source: `// Hold Right for 45 ticks and record the score after each tick.
buffer pointsByTick: int[46]
view "Score by tick" = plot(pointsByTick)

pub fn main() -> int {
    start()
    pointsByTick[0] = score
    for i in 1..46 {
        advance(${controls.right})
        pointsByTick[i] = score
    }
    return score
}

test "first light" {
    assert main() == 137
}
`,
      },
    ]
  }
  if (!Object.hasOwn(examples, name)) throw Error('Unknown example project ' + name)
  const [bindings] = gameSources({
    format: 'veyra.game.1',
    ...examples[name],
    source: input.source,
  })
  return [bindings, input]
}
