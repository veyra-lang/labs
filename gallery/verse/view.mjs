import { download } from '../paint.mjs'
import { layout, icon } from './screen.mjs'
import { paintLoss, paintMatrix, lookup, glyph } from './charts.mjs'
import {
  prepare,
  preset,
  initialize,
  generate,
  assess,
  identity,
  checkpoint,
  loadCheckpoint,
  setPrompt,
  context,
} from './corpus.mjs'

const maxSteps = 1000000
const pretty = n => n.toFixed(3)
const safeSeed = value => Number.isInteger(value) && value >= 1 && value <= 2147483647
const nextSeed = seed => (Math.imul(seed, 1664525) + 1013904223) & 2147483647 || 1
const modelBytes = 3145728

export default async function verse(app) {
  layout(app)
  const { vm, e, a, tr } = app
  const $ = name => app.$('vs-' + name)
  const text = (key, value) => {
    if ($(key).textContent !== String(value)) $(key).textContent = value
  }
  const press = (key, value) => $(key).setAttribute('aria-pressed', String(!!value))
  const number = n => n.toLocaleString(tr('ru', 'en'))
  const step = () => e.step.value
  let data = prepare(preset(tr('ru', 'en')))
  let digest = await identity(data.text)
  let settings = { alphabet: data.alphabet, seed: 281, rate: 0.003, id: digest, attached: true }
  let history = [],
    head = 0,
    gradient = false,
    row = 15,
    column = -1,
    position = 0
  let running = false,
    target = 0,
    from = 0,
    lastPaint = 0,
    lastChart = 0,
    lastText = 0,
    request = 0
  let sampleSeed = 1928,
    activePrompt = '',
    generation = '',
    temperature = 0.5
  const errorText = key =>
    ({
      length: tr('Нужно от 96 до 32 768 символов.', 'Use 96 to 32,768 characters.'),
      alphabet: tr(
        'В учебной части нужно от 2 до 127 разных знаков.',
        'The training part needs 2 to 127 different characters.',
      ),
      encoding: tr('Выберите текстовый файл в кодировке UTF-8.', 'Choose a plain UTF-8 text file.'),
      seed: tr(
        'Введите целое число от 1 до 2 147 483 647.',
        'Enter an integer from 1 to 2,147,483,647.',
      ),
      prompt: tr(
        'Начните с известных модели знаков.',
        'Use a prompt containing characters from this model.',
      ),
      model: tr(
        'Этот файл модели не подходит для Verse Lab.',
        'This model file is incompatible with Verse Lab.',
      ),
      full: tr(
        'Достигнут предел шагов. Сохраните модель и начните заново.',
        'Step limit reached. Save this model and start a new one.',
      ),
    })[key] || tr('Проверьте входные данные.', 'Check your input.')

  function sample() {
    generation = generate(vm, settings.alphabet, activePrompt, 78, temperature, sampleSeed)
    text('beginning', activePrompt)
    text('sample', generation)
    lastText = step()
    generationLabel()
  }
  function generationLabel() {
    text(
      'generated-title',
      lastText ? tr('Продолжение модели', 'Model output') : tr('До обучения', 'Before training'),
    )
    text('generation-step', tr('Шаг ', 'Step ') + number(lastText))
  }
  function inspect() {
    if (settings.attached) e.objective(position, 1)
    else e.inspectPrompt(setPrompt(vm, settings.alphabet, activePrompt))
    paintInspection()
    lastPaint = performance.now()
  }
  function paintInspection() {
    const n = e.seen.value
    if (!n) return
    row = Math.max(0, Math.min(n - 1, row))
    $('row').max = String(n - 1)
    $('row').value = String(row)
    $('row').setAttribute('aria-valuetext', tr('Позиция ', 'Position ') + (row + 1))
    const cell = paintMatrix($('map'), vm, {
      alphabet: settings.alphabet,
      head,
      gradient,
      row,
      column,
      tr,
    })
    const symbols = Array.from(a.tokens.subarray(0, n), token => glyph(settings.alphabet[token]))
    text('position', symbols.join(' '))
    const value = gradient ? cell.value.toExponential(3) : (100 * cell.value).toFixed(1) + '%'
    const description =
      tr('Строка ', 'Row ') + (row + 1) + ' · ' + cell.from + ' → ' + cell.to + ' · ' + value
    text('weight', description)
    $('map').setAttribute(
      'aria-label',
      (gradient ? tr('Градиент. ', 'Gradient. ') : tr('Внимание. ', 'Attention. ')) + description,
    )
  }
  function score() {
    if (settings.attached) {
      const current = assess(vm)
      if (history.at(-1)?.step === current.step) history.pop()
      history.push(current)
      if (history.length > 192)
        history = history.filter((_, i) => i % 2 === 0 || i === history.length - 1)
    } else history = []
    lastChart = step()
    paintScore()
  }
  function paintScore() {
    const current = history.at(-1)
    if (settings.attached && current) {
      text('training', pretty(current.train))
      text('validation', pretty(current.held))
      const correct = ((100 * current.hits) / current.heldCount).toFixed(1)
      text(
        'score',
        tr('Угадано ', 'Correct ') +
          correct +
          '% · ' +
          current.hits +
          ' / ' +
          current.heldCount +
          (current.unknown ? tr(' · новых знаков ', ' · unknown ') + current.unknown : ''),
      )
      $('chart').setAttribute(
        'aria-label',
        tr('Ошибка на проверке ', 'Held-out loss ') + pretty(current.held),
      )
    } else {
      text('training', '—')
      text('validation', '—')
      text('score', tr('Только генерация', 'Generation only'))
    }
    paintLoss($('chart'), history, tr)
  }
  function controls() {
    const available = settings.attached && step() < maxSteps
    $('train').disabled = !available
    $('one').disabled = running || !available
    $('steps').disabled = running || !available
    $('grad').disabled = !settings.attached
    $('window').hidden = !settings.attached
    const resumable = !running && target > step()
    const label = running
      ? tr('Пауза', 'Pause')
      : resumable
        ? tr('Продолжить', 'Resume')
        : tr('Обучить', 'Train')
    $('train').querySelector('i').innerHTML = icon(running ? 'pause' : 'play')
    $('train').querySelector('span').textContent = label
    $('train').setAttribute('aria-pressed', String(running))
    $('train').title = resumable ? tr('Осталось ', 'Remaining ') + (target - step()) : label
    $('studio').dataset.training = running ? 'running' : 'idle'
    $('studio').dataset.attached = String(settings.attached)
    press('grad', gradient)
    press('attend', !gradient)
    text(
      'title',
      settings.attached
        ? tr('Угадай следующий знак', 'Predict the next character')
        : tr('Загруженная модель', 'Loaded model'),
    )
    text(
      'model',
      number(e.parameters.value) +
        tr(' весов · ', ' weights · ') +
        (settings.alphabet.length - 1) +
        tr(' знаков · начальное число ', ' characters · seed ') +
        settings.seed,
    )
    text(
      'note',
      gradient
        ? tr(
            'Оранжевый — усиление связи повысит ошибку. Голубой — снизит.',
            'Increasing a score raises loss in orange cells and lowers it in blue cells.',
          )
        : settings.attached
          ? tr(
              'Проверочный текст не меняет веса. Меньше ошибка — точнее предсказание.',
              'Held-out text never updates weights. Lower loss means better predictions.',
            )
          : tr(
              'Откройте исходный текст, чтобы продолжить обучение.',
              'Reopen the original text to resume training.',
            ),
    )
  }
  function progress() {
    text('step', number(step()))
    $('bar').style.width =
      (target > from ? Math.min(100, (100 * (step() - from)) / (target - from)) : 0) + '%'
  }
  function finish() {
    score()
    sample()
    inspect()
    progress()
    controls()
  }
  function defaultPrompt() {
    if (settings.attached) {
      if (data.text === preset('en')) return 'the moon '
      if (data.text === preset('ru')) return 'ветер '
      const leading = data.symbols
        .slice(0, 8)
        .join('')
        .replace(/[\t\n]/g, '')
      if (leading.length) return leading
    }
    const chars = settings.alphabet.slice(1).filter(ch => ch !== '\r' && ch !== '\n' && ch !== '\t')
    return chars.length ? chars.slice(0, 6).join('') : settings.alphabet[1]
  }
  function modelFile() {
    return { ...checkpoint(vm, settings), sampling: { seed: sampleSeed, temperature } }
  }
  function reset() {
    running = false
    target = from = position = 0
    history = []
    head = 0
    gradient = false
    row = context - 1
    column = -1
    $('head').value = '0'
    if (settings.attached) {
      initialize(vm, data, settings.seed)
      settings.alphabet = data.alphabet
      settings.id = digest
    }
    sampleSeed = (Math.imul(settings.seed, 7) - 39) & 2147483647 || 1
    activePrompt = defaultPrompt()
    $('prompt').value = activePrompt
    temperature = 0.5
    $('temperature').value = String(temperature)
    text('temperature-value', temperature.toFixed(2))
    finish()
  }
  function pause() {
    if (!running) return
    running = false
    finish()
  }
  function train() {
    if (running) {
      pause()
      return
    }
    if (!settings.attached || step() >= maxSteps) {
      app.say(errorText('full'))
      return
    }
    if (target <= step()) {
      from = step()
      target = Math.min(maxSteps, step() + Number($('steps').value))
    }
    running = true
    progress()
    controls()
  }
  function update(dt) {
    if (!running || dt <= 0) return
    const start = performance.now()
    const end = Math.min(target, step() + 24, lastChart + 100)
    do {
      e.train(1, settings.rate)
    } while (step() < end && performance.now() - start < 5)
    progress()
    if (step() >= target) {
      running = false
      finish()
      return
    }
    const check = step() - lastChart >= 100
    const draw = step() - lastText >= 250
    if (check) score()
    if (draw) sample()
    if (check || draw || performance.now() - lastPaint > 80) inspect()
  }

  function stageText() {
    $('error').hidden = true
    try {
      const example = prepare($('text').value)
      const held = example.symbols.slice(example.split)
      text(
        'split',
        tr('Обучение ', 'Training ') +
          number(example.split) +
          ' · ' +
          tr('проверка ', 'held out ') +
          number(held.length) +
          ' · ' +
          tr('новых знаков ', 'unknown ') +
          number(example.unknown),
      )
      text('held', held.join(''))
      $('apply').disabled = false
    } catch (error) {
      text('split', errorText(error.message))
      text('held', '')
      $('apply').disabled = true
    }
  }
  function editor() {
    pause()
    $('text').value = data.text
    $('seed').value = String(settings.seed)
    $('rate').value = String(settings.rate)
    if (!$('rate').value) $('rate').value = '0.003'
    text(
      'warning',
      settings.attached
        ? tr(
            'Применение настроек заменит веса новыми случайными значениями.',
            'Applying settings replaces the current weights with new random values.',
          )
        : tr(
            'Исходный текст вернёт обучение. Другой текст создаст новую модель.',
            'The original text resumes this model. A different text starts a new model.',
          ),
    )
    text(
      'apply',
      settings.attached
        ? tr('Начать с нуля', 'Start from scratch')
        : tr('Подключить текст', 'Attach text'),
    )
    stageText()
    $('editor').showModal()
  }
  async function apply() {
    const token = ++request
    try {
      const input = prepare($('text').value)
      const seed = Number($('seed').value)
      if (!safeSeed(seed)) throw Error('seed')
      const rate = Number($('rate').value)
      if (!Number.isFinite(rate) || rate < 0.00001 || rate > 0.05) throw Error('rate')
      const id = await identity(input.text)
      if (token !== request || !$('editor').open) return
      const prior = !settings.attached && id && id === settings.id ? modelFile() : null
      data = input
      digest = id
      if (prior) {
        importModel(prior)
      } else {
        settings = { seed, rate, id, attached: true, alphabet: data.alphabet }
        reset()
      }
      $('editor').close()
    } catch (error) {
      text('error', errorText(error.message))
      $('error').hidden = false
    }
  }
  function importModel(model) {
    pause()
    const next = loadCheckpoint(vm, model, data, digest)
    settings = next
    history = []
    target = from = step()
    position = 0
    head = 0
    gradient = false
    column = -1
    row = context - 1
    $('head').value = '0'
    activePrompt = defaultPrompt()
    $('prompt').value = activePrompt
    sampleSeed = safeSeed(model.sampling?.seed)
      ? model.sampling.seed
      : (Math.imul(settings.seed, 7) - 39) & 2147483647 || 1
    temperature =
      Number.isFinite(model.sampling?.temperature) &&
      model.sampling.temperature >= 0.2 &&
      model.sampling.temperature <= 1.4
        ? model.sampling.temperature
        : 0.5
    $('temperature').value = String(temperature)
    text('temperature-value', temperature.toFixed(2))
    finish()
  }
  $('edit').onclick = editor
  $('train').onclick = train
  $('one').onclick = () => {
    if (!settings.attached || running || step() >= maxSteps) return
    e.train(1, settings.rate)
    if (target <= step()) from = target = step()
    finish()
  }
  $('steps').onchange = () => {
    target = from = step()
    controls()
    progress()
  }
  $('en').onclick = () => {
    $('text').value = preset('en')
    stageText()
  }
  $('ru').onclick = () => {
    $('text').value = preset('ru')
    stageText()
  }
  $('text').oninput = stageText
  $('apply').onclick = apply
  $('file').onclick = () => $('upload').click()
  $('upload').onchange = async event => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const token = ++request
    try {
      if (file.size > 131072) throw Error('length')
      const contents = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
      if (token !== request || !$('editor').open) return
      $('text').value = contents
      stageText()
    } catch (error) {
      text('error', errorText(error.message === 'length' ? 'length' : 'encoding'))
      $('error').hidden = false
    }
  }
  $('close-editor').onclick = () => $('editor').close()
  $('close-guide').onclick = () => $('guide').close()
  function explain() {
    pause()
    $('guide').showModal()
  }
  $('about').onclick = explain
  $('window').onclick = () => {
    position = (position + context) % (data.split - context)
    column = -1
    inspect()
  }
  $('head').onchange = () => {
    head = Number($('head').value)
    column = -1
    inspect()
  }
  $('attend').onclick = () => {
    gradient = false
    column = -1
    controls()
    inspect()
  }
  $('grad').onclick = () => {
    gradient = true
    column = -1
    controls()
    inspect()
  }
  $('row').oninput = () => {
    row = Number($('row').value)
    column = -1
    inspect()
  }
  function select(event) {
    const cell = lookup(
      event,
      $('map'),
      settings.attached ? context : Array.from(activePrompt).slice(-16).length,
    )
    if (!cell || (cell.row === row && cell.column === column)) return
    row = cell.row
    column = cell.column
    inspect()
  }
  $('map').onpointerdown = select
  $('map').onpointermove = event => {
    if (event.pointerType === 'mouse' || event.buttons) select(event)
  }
  $('temperature').oninput = event => {
    temperature = Number(event.target.value)
    text('temperature-value', temperature.toFixed(2))
  }
  $('temperature').onchange = () => {
    sample()
    inspect()
  }
  $('generate').onsubmit = event => {
    event.preventDefault()
    const prompt = $('prompt').value.normalize('NFC')
    try {
      setPrompt(vm, settings.alphabet, prompt)
      activePrompt = prompt
      sampleSeed = nextSeed(sampleSeed)
      sample()
      inspect()
    } catch {
      app.say(errorText('prompt'))
    }
  }

  app.button(
    'vs-save',
    () => tr('Сохранить модель', 'Save model'),
    () => {
      pause()
      download(JSON.stringify(modelFile()), 'verse-model.json', 'application/json')
      app.say(
        tr(
          'Модель может запомнить фрагменты текста. Делитесь файлом осторожно.',
          'A model can memorize parts of your text. Share the file with care.',
        ),
        4300,
      )
    },
    'action',
  )
  app.upload(
    'vs-open',
    () => tr('Открыть модель', 'Load model'),
    '.json,application/json',
    async file => {
      const token = ++request
      try {
        if (file.size > modelBytes) throw Error('model')
        const model = JSON.parse(await file.text())
        if (token !== request) return
        importModel(model)
      } catch {
        app.say(errorText('model'))
      }
    },
  )
  app.button(
    'vs-export',
    () => tr('Текст ↓', 'Text ↓'),
    () => download(activePrompt + generation, 'verse-sample.txt', 'text/plain;charset=utf-8'),
  )
  app.button('vs-help', () => tr('Как работает', 'How it works'), explain)
  function restart() {
    if (!settings.attached) {
      editor()
      return
    }
    request++
    reset()
  }
  function resize() {
    app.c.width = app.c.height = 1
  }
  reset()
  window.addEventListener('pagehide', () => {
    request++
    running = false
    for (const values of Object.values(a)) values.fill(0)
    $('text').value = $('prompt').value = ''
    text('held', '')
    text('beginning', '')
    text('sample', '')
  })
  window.addEventListener('pageshow', event => {
    if (event.persisted) location.reload()
  })
  return {
    language() {
      // Repaint existing measurements without running another training,
      // evaluation, sampling or gradient step.
      controls()
      generationLabel()
      progress()
      paintInspection()
      paintScore()
    },
    update,
    resize,
    reset: restart,
    pause: value => {
      if (value) pause()
    },
    snapshot: () => ({
      running,
      step: step(),
      seed: settings.seed,
      attached: settings.attached,
      head,
      gradient,
      trainEnd: e.trainEnd.value,
      sampleSeed,
      metrics: history.map(item => ({ ...item })),
    }),
  }
}
