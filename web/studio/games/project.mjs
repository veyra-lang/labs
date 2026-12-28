import {
  Game,
  readGame,
  encodeInput,
  arenaProject,
  arenaRun,
} from '../../../packages/engine/play/index.mjs'
import { glassProject, glassRun } from '../../../packages/engine/paint/index.mjs'

// The plain board uses exactly the same project format as the larger games.
// A placed object is both a drawing and input to the user's Veyra rules.
export function firstProject(blank = false) {
  const coords = blank
    ? []
    : [
        [94, 242],
        [197, 94],
        [326, 204],
        [486, 87],
        [543, 285],
      ]
  const field = {
    field: 'playObject',
    x: 'playObject.x',
    y: 'playObject.y',
    radius: 'playObject.radius',
  }
  return readGame({
    format: 'veyra.game.1',
    name: blank ? 'Untitled|Без имени' : 'Five sparks|Пять искр',
    goal: blank
      ? 'Add an object to the scene.|Добавь объект на сцену.'
      : 'Light every brass stud.|Зажги все латунные кнопки.',
    instructions:
      'Tap a stud to light it. Use the arrow keys to select and Space to light.|Касайся кнопок. Стрелки выбирают кнопку, пробел включает её.',
    width: 640,
    height: 380,
    hz: 60,
    surface: 'paper',
    background: '#eadcbb',
    parameters: [
      {
        id: 'reach',
        label: 'Touch radius bonus|Запас для нажатия',
        value: 8,
        min: 0,
        max: 30,
        step: 1,
        type: 'real',
      },
    ],
    actions: [
      { id: 'next', label: 'Next|Дальше', keys: ['ArrowRight', 'ArrowDown'], touch: 'none' },
      { id: 'prev', label: 'Previous|Назад', keys: ['ArrowLeft', 'ArrowUp'], touch: 'none' },
      { id: 'press', label: 'Light|Включить', keys: ['Space'], touch: 'none' },
    ],
    values: [
      { id: 'lit', label: 'Lights|Огоньки' },
      { id: 'playObjects', label: 'Goal|Цель' },
    ],
    events: [
      {
        id: 'light',
        label: 'Lit|Зажжено',
        color: '#f87d28',
        effect: 'spark',
        count: 16,
        duration: 0.72,
      },
    ],
    objects: coords.map(([x, y], i) => ({
      id: 'lamp' + (i + 1),
      label: 'Stud ' + (i + 1) + '|Кнопка ' + (i + 1),
      tag: 1,
      x,
      y,
      radius: 31,
      width: 62,
      height: 62,
    })),
    graphics: [
      {
        ...field,
        id: 'base',
        label: 'Brass|Латунь',
        kind: 'disc',
        color: '#c89a51',
        finish: 'metal',
        stroke: '#67472a',
        strokeWidth: 3,
        shadow: 5,
      },
      {
        ...field,
        id: 'socket',
        label: 'Socket|Гнездо',
        kind: 'disc',
        radius: { read: 'playObject.radius', scale: 0.73 },
        color: '#453a32',
        finish: 'glass',
      },
      {
        ...field,
        id: 'lamp',
        label: 'Light|Огонёк',
        kind: 'disc',
        radius: { read: 'playObject.radius', scale: 0.62 },
        active: 'playObject.value',
        color: '#ffad35',
        finish: 'glow',
        glow: 23,
      },
      {
        id: 'focus',
        label: 'Selection|Выбор',
        kind: 'ring',
        active: 'playObjects',
        x: 'cursorX',
        y: 'cursorY',
        radius: 42,
        strokeWidth: 2,
        color: '#903810',
      },
    ],
    outcome: { read: 'result', win: 1, lose: 2 },
    source: `state lit = 0
state result = 0
state cursor = 0
state cursorX = 0.0
state cursorY = 0.0
state pressed = false

fn pointAt(i: int) {
    cursor = i
    cursorX = playObject[i].x
    cursorY = playObject[i].y
}

fn start() {
    if playObjects > 0 {
        pointAt(0)
    }
}

fn light(i: int) {
    pointAt(i)
    guard playObject[i].value == 0.0 else { return }
    playObject[i].value = 1.0
    lit += 1
    playEmit(EVT_light, cursorX, cursorY)
    if lit == playObjects {
        result = 1
    }
}

fn advance(command: int) {
    guard playObjects > 0 else { return }
    let down = playDown(command) || (command & 7) != 0
    let fresh = down && !pressed
    pressed = down
    guard fresh else { return }

    if playDown(command) {
        for i in 0..playObjects {
            let dx = playX(command) - playObject[i].x
            let dy = playY(command) - playObject[i].y
            if sqr(dx) + sqr(dy) <= sqr(playObject[i].radius + reach) {
                light(i)
                return
            }
        }
    } else if playHeld(command, ACT_press) {
        light(cursor)
    } else if playHeld(command, ACT_next) {
        pointAt((cursor + 1) % playObjects)
    } else {
        pointAt((cursor + playObjects - 1) % playObjects)
    }
}

test "a held button cannot light the same stud twice" {
    playReset()
    if playObjects > 0 {
        playStep(ACT_press)
        playStep(ACT_press)
        assert lit == 1
    }
}
`,
  })
}

function firstRun() {
  const p = firstProject()
  const tape = []
  for (const [i, o] of p.objects.entries()) {
    if (i) tape.push(...Array(35).fill(0))
    tape.push(encodeInput(p, { pointer: { x: o.x / p.width, y: o.y / p.height, down: true } }))
  }
  return Int32Array.from(tape)
}
export const templates = {
  tidepost: {
    name: 'Tidepost|Морская почта',
    description:
      'Dodge patrols and deliver mail in one minute.|Обойди патрули и собери почту за минуту.',
    create: arenaProject,
    run: arenaRun,
  },
  prism: {
    name: 'Prism Foundry|Мастерская призм',
    description: 'Rotate mirrors to guide three beams.|Соедини три луча с помощью зеркал.',
    create: () => glassProject(7),
    run: () => glassRun(7),
  },
  sparks: {
    name: 'Five sparks|Пять искр',
    description: 'Edit a short game one rule at a time.|Измени одно правило короткой игры.',
    create: () => firstProject(),
    run: firstRun,
  },
  empty: {
    name: 'Empty board|Чистый холст',
    description:
      'Place the first object or start in code.|Размести первый объект или начни с кода.',
    create: () => firstProject(true),
  },
}
for (const i of [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
  templates['prism' + i] = {
    name: 'Room ' + i + '|Зал ' + i,
    create: () => glassProject(i),
    run: () => glassRun(i),
  }
}

function metadata(p) {
  return 2 * JSON.stringify({ ...p, assets: p.assets.map(a => a.id) }).length
}
export function freshId(items, prefix) {
  const ids = new Set(items.map(item => item.id))
  const base = prefix.slice(0, 40)
  for (let i = 1; i <= 8193; i++) if (!ids.has(base + i)) return base + i
  throw Error('There is no free ID.')
}

export class Board {
  constructor(input) {
    this.open(input)
  }
  open(input) {
    const game = new Game(input)
    try {
      game.frame()
    } catch (error) {
      game.dispose()
      throw error
    }
    this.engine?.dispose()
    this.engine = game
    this.project = game.project
    this.past = []
    this.future = []
    this.sequence = 0
  }
  keep(stack, project) {
    stack.push({ project, size: metadata(project) })
    let bytes = 0
    const seen = new Set()
    const sizeOf = entry => {
      let value = entry.size
      for (const a of entry.project.assets) {
        if (!seen.has(a.data)) {
          value += 2 * a.data.length
          seen.add(a.data)
        }
      }
      return value
    }
    for (const entry of [...this.past, ...this.future]) bytes += sizeOf(entry)
    // Drop the oldest revisions first. Sprite strings can be shared.
    while (this.past.length + this.future.length > 80 || bytes > 16 * 1024 * 1024) {
      const older = this.past.length >= this.future.length ? this.past : this.future
      older.shift()
      seen.clear()
      bytes = 0
      for (const entry of [...this.past, ...this.future]) bytes += sizeOf(entry)
    }
  }
  swap(input, reverse = false) {
    const next = new Game(input)
    try {
      next.frame()
    } catch (error) {
      next.dispose()
      throw error
    }
    const from = reverse ? this.past : this.future
    if (from.at(-1)?.project === input) from.pop()
    else this.future = []
    this.keep(reverse ? this.future : this.past, this.project)
    this.engine.dispose()
    this.engine = next
    this.project = next.project
    this.sequence++
  }
  edit(change) {
    const proposed = structuredClone(this.project)
    change(proposed)
    if (JSON.stringify(proposed) === JSON.stringify(this.project)) return false
    this.swap(proposed)
    return true
  }
  undo() {
    if (!this.past.length) return false
    this.swap(this.past.at(-1).project, true)
    return true
  }
  redo() {
    if (!this.future.length) return false
    this.swap(this.future.at(-1).project)
    return true
  }
  live(source) {
    if (source === this.project.source) return false
    this.engine.replace(source)
    this.future = []
    this.keep(this.past, this.project)
    this.project = this.engine.project
    this.sequence++
    return true
  }
  reverted() {
    if (this.past.at(-1)?.project.source === this.engine.project.source) this.past.pop()
    this.project = this.engine.project
    this.future = []
    this.sequence++
  }
  dispose() {
    this.engine.dispose()
  }
}
