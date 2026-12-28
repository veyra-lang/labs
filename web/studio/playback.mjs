// Both editors distinguish reviewing recorded input from recording a
// new branch. TickLoop owns the historical frames. Only live input should
// truncate them. A completed recording also keeps its original assertions.
export class Playback {
  #commands = null
  #expected = null
  #end = 0
  #following = false
  get following() {
    return this.#following
  }
  get end() {
    return this.#end
  }
  clear() {
    this.#commands = this.#expected = null
    this.#end = 0
    this.#following = false
  }
  load(commands, expected = null) {
    this.#commands = commands
    this.#expected = expected
    this.#end = commands.length
    this.#following = commands.length > 0
  }
  seek(game, tick) {
    const { loop } = game
    if (!this.#end && tick < loop.latest) {
      // A personal run also has a future. Snapshot the inputs once for
      // the trace inspector, only while a full prefix is available.
      if (loop.replayable && loop.tick === loop.latest) this.#commands = loop.commands()
      this.#end = loop.latest
    }
    game.seek(tick)
    this.#following = loop.tick < this.#end
  }
  select(follow) {
    this.#following = follow && this.#end > 0
  }
  inspect(loop, live, tr) {
    if (!this.#following) return live
    const command = this.#commands?.[loop.tick]
    if (command === undefined)
      throw Error(
        tr(
          'This replay has no complete input prefix. Take control to inspect a new step.|Начало записи недоступно. Возьми управление, чтобы разобрать свой следующий шаг.',
        ),
      )
    return command
  }
  advance(game, live) {
    const { loop } = game
    if (!this.#following) {
      if (this.#end) this.clear()
      game.step(live)
    } else if (loop.tick < loop.latest) {
      // A historical step preserves both the following checkpoints and
      // the range of the time slider, even after a live code replacement.
      game.seek(loop.tick + 1)
    } else {
      game.step(this.#commands[loop.tick])
    }
  }
  complete(game, finished, tr, notify) {
    if (!this.#following || (!finished && game.loop.tick < this.#end)) return false
    this.#following = false
    if (this.#expected) {
      const difference = replayDifference(this.#expected, game.state, tr)
      notify(
        difference ?? tr('The recorded state matches.|Состояние совпало с записью.'),
        !!difference,
      )
    }
    return true
  }
}

export function replayDifference(expected, actual, tr) {
  // A changed outcome at an earlier tick is a timing mismatch first.
  for (const key of ['tick', ...Object.keys(actual)]) {
    if (expected[key] === actual[key]) continue
    const value = v => (typeof v === 'boolean' ? (v ? tr('yes|да') : tr('no|нет')) : String(v))
    return (
      tr('Replay differs at |Расхождение в поле ') +
      key +
      tr('. Expected |. Ожидалось ') +
      value(expected[key]) +
      tr(', got |, получено ') +
      value(actual[key]) +
      '.'
    )
  }
  if (Object.keys(actual).length !== Object.keys(expected).length)
    return tr('The replay has different fields.|В записи другой набор полей.')
  return null
}

export function playbackBar({ playback, tr, panel, step, changed }) {
  const bar = document.createElement('div')
  bar.id = 'playbackBar'
  bar.hidden = true
  bar.innerHTML =
    '<span id="playbackState"></span><button type="button" id="takeControl"></button><button type="button" id="singleTick"></button>'
  const state = bar.querySelector('span'),
    take = bar.querySelector('#takeControl'),
    one = bar.querySelector('#singleTick')
  panel.prepend(bar)
  one.onclick = () => step.click()
  take.onclick = () => {
    playback.select(!playback.following)
    changed()
  }
  return (paused, tick) => {
    bar.hidden = !paused
    if (!paused) return
    const follow = playback.following
    take.hidden = tick >= playback.end
    take.textContent = tr(follow ? 'Take control|Управлять' : 'Follow replay|К повтору')
    take.title = tr(
      follow
        ? 'The next step uses only your input. Without input it will be neutral.|Дальше действуют только твои команды. Если ничего не нажать, герой останется без команды.'
        : 'Use the recorded inputs again.|Вернуться к записанным командам.',
    )
    one.textContent = tr('One tick|Один шаг')
    state.textContent = tr(follow ? 'Replay · |Повтор · ' : 'Your input · |Твой ввод · ') + tick
  }
}
