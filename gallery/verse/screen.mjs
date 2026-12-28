const paths = {
  play: 'M6 4l14 8-14 8Z',
  pause: 'M8 4v16M16 4v16',
  next: 'M4 5l11 7-11 7Zm15 0v14',
  paper: 'M5 2h10l4 4v16H5ZM14 2v5h5M8 11h8M8 15h8M8 19h4',
  refresh: 'M4 6v5h5m-5 0a8 8 0 1 1 1.7 6.5',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  close: 'M4 4l16 16M20 4 4 20',
  settings:
    'M3 7h3m5 0h10M3 17h10m5 0h3M6 7a2.5 2.5 0 1 1 5 0 2.5 2.5 0 0 1-5 0Zm7 10a2.5 2.5 0 1 1 5 0 2.5 2.5 0 0 1-5 0Z',
}
export function icon(name) {
  return (
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    paths[name] +
    '"/></svg>'
  )
}
export function layout(app) {
  document.body.classList.add('verse')
  const { tr, extra } = app
  app.c.hidden = true
  app.$('area').setAttribute('role', 'main')
  app.localize(() => {
    app.$('area').setAttribute('aria-label', tr('Школа текста', 'Verse Lab'))
  })
  app.localize(() => {
    document
      .querySelector('.home')
      .setAttribute('aria-label', tr('Veyra · Галерея', 'Veyra · Gallery'))
  })
  app.localize(() => {
    app.$('lang').setAttribute('aria-label', tr('EN · Switch to English', 'RU · По-русски'))
  })
  const close = (id, tr) =>
    '<button type="button" class="vs-close" id="vs-close-' +
    id +
    '" aria-label="' +
    tr('Закрыть', 'Close') +
    '">' +
    icon('close') +
    '</button>'
  app.markup(
    extra,
    tr => `
    <div id="vs-studio">
      <div id="vs-top">
        <div class="vs-title">
          <h1 id="vs-title"></h1>
          <div id="vs-model"></div>
        </div>
        <div class="vs-controls">
          <button id="vs-edit">${icon('settings')}${tr('Свой текст', 'Edit text')}</button>
          <select id="vs-steps" aria-label="${tr('Шагов за запуск', 'Steps per run')}">
            ${[100, 500, 2500, 5000].map(n => '<option value="' + n + '" ' + (n === 2500 ? 'selected' : '') + '>' + n + tr(' шагов', ' steps') + '</option>').join('')}
          </select>
          <button id="vs-one" aria-label="${tr('Один шаг', 'One step')}" title="${tr('Один шаг', 'One step')}">${icon('next')}</button>
          <button id="vs-train" class="vs-primary"><i></i><span></span></button>
        </div>
      </div>
      <div id="vs-grid">
        <section class="vs-attention" aria-label="${tr('Матрица внимания', 'Attention matrix')}">
          <div class="vs-head">
            <div class="vs-switch">
              <button id="vs-attend">${tr('Внимание', 'Attention')}</button>
              <button id="vs-grad">${tr('Градиент', 'Gradient')}</button>
            </div>
            <select id="vs-head" aria-label="${tr('Голова внимания', 'Attention head')}">
              <option value="0">${tr('Голова 1', 'Head 1')}</option>
              <option value="1">${tr('Голова 2', 'Head 2')}</option>
            </select>
          </div>
          <div class="vs-square">
            <canvas id="vs-map" width="792" height="792" role="img" aria-label="${tr('Матрица причинного внимания', 'Causal attention values')}"></canvas>
          </div>
          <div class="vs-map-detail">
            <div class="vs-focus">
              <span id="vs-position"></span>
              <button id="vs-window">${tr('Далее', 'Next span')}${icon('arrow')}</button>
            </div>
            <label for="vs-row" class="vs-hidden">${tr('Позиция в тексте', 'Position in the text')}</label>
            <input id="vs-row" type="range" min="0" max="15" value="15">
            <div id="vs-weight"></div>
          </div>
        </section>

        <div class="vs-right">
          <section class="vs-paper" aria-labelledby="vs-generated-title">
            <div class="vs-head">
              <h2 id="vs-generated-title">${tr('Продолжение модели', 'Model output')}</h2>
              <span id="vs-generation-step"></span>
            </div>
            <div class="vs-output" tabindex="0" dir="auto"><strong id="vs-beginning"></strong><span id="vs-sample"></span></div>
            <form id="vs-generate">
              <label>${tr('Начало', 'Prompt')}<input id="vs-prompt" type="text" maxlength="32" autocomplete="off" dir="auto" spellcheck="false"></label>
              <label>${tr('Температура', 'Temperature')} <output id="vs-temperature-value"></output>
                <input type="range" id="vs-temperature" min=".2" max="1.4" step=".05" value=".5">
              </label>
              <button id="vs-draw" type="submit">${icon('refresh')}${tr('Ещё', 'Sample')}</button>
            </form>
          </section>

          <section class="vs-loss" aria-label="${tr('Ошибка предсказания', 'Prediction loss')}">
            <div class="vs-running">
              <div><h2 id="vs-step-label">${tr('Шаг', 'Step')}</h2><strong id="vs-step">0</strong></div>
              <div><h2 class="vs-train-series">${tr('Обучение', 'Training')}</h2><strong id="vs-training">—</strong></div>
              <div><h2 class="vs-test-series">${tr('Проверка', 'Held out')}</h2><strong id="vs-validation">—</strong></div>
            </div>
            <div id="vs-track"><div id="vs-bar"></div></div>
            <canvas id="vs-chart" width="1000" height="210" role="img" aria-label="${tr('Средняя ошибка предсказания символа', 'Mean loss per character')}"></canvas>
            <div class="vs-below">
              <span id="vs-score"></span>
              <button id="vs-about">${tr('Как читать', 'Read the chart')}</button>
            </div>
          </section>
        </div>
      </div>
      <div id="vs-note" role="status"></div>
    </div>

    <dialog id="vs-editor" aria-labelledby="vs-edit-title">
      ${close('editor', tr)}
      <h2 id="vs-edit-title">${tr('Текст для обучения', 'Training text')}</h2>
      <p>${tr('От 96 до 32 768 символов, до 127 разных знаков. Последнюю пятую часть оставляем для проверки. Текст остаётся в этой вкладке.', 'Use 96–32,768 characters and at most 127 distinct training symbols. We reserve about the last fifth for evaluation. Text stays in this tab.')}</p>
      <div class="vs-examples">
        <button id="vs-en">English</button>
        <button id="vs-ru">Русский</button>
        <button id="vs-file">${icon('paper')}${tr('Открыть текст', 'Open text')}</button>
        <input type="file" id="vs-upload" accept="text/plain,.txt" hidden>
      </div>
      <label for="vs-text" class="vs-hidden">${tr('Учебный текст', 'Corpus')}</label>
      <textarea id="vs-text" rows="7" maxlength="65536" dir="auto" spellcheck="false"></textarea>
      <p id="vs-split"></p>
      <details>
        <summary>${tr('Посмотреть отложенный фрагмент', 'Inspect the held-out suffix')}</summary>
        <pre id="vs-held" dir="auto"></pre>
      </details>
      <div class="vs-options">
        <label>${tr('Начальное число', 'Random seed')}<input id="vs-seed" type="number" min="1" max="2147483647" step="1"></label>
        <label>${tr('Темп обучения', 'Learning rate')}
          <select id="vs-rate">
            ${[0.0005, 0.001, 0.003, 0.006, 0.01].map(v => '<option value="' + v + '">' + v + '</option>').join('')}
          </select>
        </label>
      </div>
      <p id="vs-warning">${tr('Применение настроек заменит текущие веса новыми случайными значениями.', 'Applying these settings replaces the current weights with new random values.')}</p>
      <p id="vs-error" hidden role="alert"></p>
      <button type="button" id="vs-apply" class="vs-primary">${tr('Начать с нуля', 'Start from scratch')}</button>
    </dialog>
    <dialog id="vs-guide" aria-labelledby="vs-guide-title">
      ${close('guide', tr)}
      <h2 id="vs-guide-title">${tr('Как учится модель', 'How the model learns')}</h2>
      <p>${tr('Каждый шаг берёт 16 знаков из учебной части текста. После каждого знака модель угадывает следующий. Ошибка проходит в обратном направлении через обе головы внимания, и веса меняются.', 'Each step reads 16 characters from the training partition. At every position the model predicts the next symbol. The error flows back through both attention heads and updates the weights.')}</p>
      <h3>${tr('Как читать матрицу', 'Reading the matrix')}</h3>
      <p>${tr('Выберите строку. Числа в ней показывают, как модель распределяет внимание между уже прочитанными знаками. Будущие позиции закрыты. В режиме градиента оранжевый цвет означает, что повышение оценки связи увеличило бы ошибку. Голубой показывает обратное.', 'Choose a row. Its weights divide attention among the characters already read. Future positions are masked. In gradient mode, orange means increasing that link’s score would increase loss. Blue means the opposite.')}</p>
      <h3>${tr('Проверка на новом тексте', 'Checking new text')}</h3>
      <p>${tr('Линии показывают среднюю ошибку предсказания символа. Меньше означает лучше. Золотая линия относится к учебной части. Голубая — к отложенной, которая не участвует в обновлениях весов. Для каждой части проверяется до 512 позиций.', 'The chart shows mean next-character loss. Lower values are better. Gold is training text. Blue is a held-out suffix that never updates the weights. Each estimate uses up to 512 positions per partition.')}</p>
      <p>${tr('При большой температуре выбор разнообразнее. Маленькая модель может повторять строки и придумывать несуществующие слова.', 'Higher temperature increases variety. This small model may repeat lines or invent words.')}</p>
      <h3>${tr('Файл модели', 'Model files')}</h3>
      <p>${tr('В файле есть веса, словарь знаков и состояние обучения. Сам текст не включён, но модель может запомнить фрагменты. Загружайте только свои файлы. Для продолжения обучения откройте тот же текст.', 'The file contains weights, the character alphabet and optimizer state. It excludes the text itself, but weights may memorize fragments. Load only your own files. Reopen the same text to resume training.')}</p>
    </dialog>
  `,
  )
}
