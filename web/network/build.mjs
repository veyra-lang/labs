import { fileURLToPath } from 'node:url'
import { page, code, repo } from '../site/base.mjs'
import { bundle, text } from '../../tools/build.mjs'
import { compile } from '../../src/index.mjs'

export async function buildNetwork() {
  const source = text('examples/prediction.vey')
  const bytes = compile(source).bytes
  const js = await bundle('web/network/player.mjs', {
    __BINARY__: JSON.stringify(Buffer.from(bytes).toString('base64')),
  })
  const body = `<section class="frame net">
    <div class="net-title">
      <h1 data-ru="Потерянный ответ">The missing reply</h1>
      <button id="net-lang" type="button" aria-label="RU · Перейти на русский" lang="ru">RU</button>
    </div>
    <p class="intro" data-ru="Веди змея по карте. Нажми «Порыв ветра» и посмотри, как прогноз догоняет сервер.">Drag to steer the kite. Send a gust and watch the prediction catch up with the server.</p>
    <figure>
      <canvas id="flight" tabindex="0" role="img" aria-label="Client position, true position and last confirmed position. Use arrow keys to steer." data-ru-label="Прогноз, положение на сервере и последний ответ. Управляй стрелками на клавиатуре." aria-describedby="hint"></canvas>
      <figcaption id="hint"><span data-ru="Прогноз">Predicted</span><span data-ru="Сервер">Server</span><span data-ru="Ответ">Last reply</span><small data-ru="Модель во вкладке · 60 шагов/с">Local simulation · 60 ticks/s</small></figcaption>
    </figure>
    <div class="controls flight-tools">
      <button class="btn accent" id="gust" data-ru="Порыв ветра">Send a gust</button>
      <button id="pause">Pause</button><button id="once" data-ru="Шаг">Step</button><button id="reset" data-ru="Сброс">Reset</button>
      <label class="lag"><span data-ru="Задержка">Reply delay</span><input id="delay" type="range" min="0" max="48" step="3" value="24"><output id="latency" for="delay">400 ms</output></label>
      <label class="jitter"><input id="jitter" type="checkbox" checked><span data-ru="Менять порядок">Reorder</span></label>
      <button id="hold" aria-pressed="false">Hold replies</button>
      <button id="drop" data-ru="Потерять команду">Lose one input</button><button id="retry" disabled data-ru="Повторить">Resend now</button>
      <label class="automatic"><input id="auto" type="checkbox" checked><span data-ru="Автоповтор через 12 шагов">Retry after 12 ticks</span></label>
    </div>
    <div class="numbers">
      <div><small data-ru="Ждут ответа">Waiting for a reply</small><span id="pending"></span></div>
      <div><small data-ru="Ошибка позиции">Position error</small><span id="error"></span></div>
      <div><small data-ru="Команд при коррекции">Last correction</small><span id="replay"></span></div>
      <div><small data-ru="Поздние ответы">Stale replies</small><span id="stale"></span></div>
    </div>
    <p id="note" role="status">Both instances start in the same position.</p>
    <section class="trace-room" aria-labelledby="trace-title">
      <div class="trace-heading"><h2 id="trace-title" data-ru="Куда делась команда?">Where did the command go?</h2><button id="example-loss" data-ru="Открыть пример с потерей">Open a lost-input example</button></div>
      <p data-ru="Открой пример. Клиент учёл команду № 4, но сервер её не получил. Нажми «Повторить», затем «+15 шагов» и «Проверить». Ответ № 4 придёт позже нового подтверждения.">Open the example. The client used input 4, but the server never received it. Choose Resend now, then +15 ticks and Verify replay. Reply 4 arrives after a newer confirmation.</p>
      <div class="trace-metrics"><span id="next-input"></span><span id="held-inputs"></span><span id="retries"></span></div>
      <div class="controls trace-tools">
        <button id="resend-trace" disabled data-ru="Повторить">Resend now</button><button id="skip" data-ru="+15 шагов">+15 ticks</button>
        <button id="check-trace" data-ru="Проверить">Verify replay</button><button id="new-trace" data-ru="Сначала">New run</button>
        <button id="save-trace" data-ru="Сохранить">Save run</button><button id="import-trace" data-ru="Открыть запись">Open run</button>
        <input hidden type="file" id="trace-file" accept=".json,application/json">
      </div>
      <label class="scrub" for="cursor"><span data-ru="Перемотка">Rewind</span><input id="cursor" type="range" min="0" max="0" value="0" step="1"><output id="tick" for="cursor"></output></label>
      <p class="trace-hint" id="trace-state" role="status" aria-live="off"></p>
      <div class="trace-table" tabindex="0" role="region" aria-label="Command timing diagram" data-ru-label="Время передачи команд в шагах">
        <table>
          <thead><tr><th data-ru="Команда">Input</th><th data-ru="Отправка">Sent</th><th data-ru="Сервер">Server step</th><th data-ru="Ответ">Reply</th><th data-ru="Время в шагах">Flight time in ticks</th><th data-ru="Итог">Result</th></tr></thead>
          <tbody id="events"></tbody>
        </table>
      </div>
      <p class="trace-key"><span data-ru="В пути к серверу">Waiting for input</span><span data-ru="Ждём ответ">Waiting for reply</span><span data-ru="Потеря или поздний ответ">Lost or stale</span></p>
      <p id="wire-bytes" class="trace-hint"></p>
      <details><summary data-ru="Что хранит запись">What the timeline records</summary>
      <p data-ru="Каждая строка — одна команда. Линия начинается при отправке, меняет цвет, когда сервер применяет команду, и заканчивается при обработке ответа. Выбери номер, чтобы остановиться и посмотреть пакет. Видны до 16 недавних команд. Последняя потеря остаётся на экране, пока входит в историю из 128 строк.">Each row is one command. Its line starts at the send tick, changes colour at the server step and ends when the reply is processed. Select a command number to pause and inspect its packet. The table shows up to 16 recent commands, keeping the latest loss visible while it is in the 128-row history.</p>
      <p data-ru="В файл входят первые 3 600 действий. При перемотке две новые копии программы заново выполняют команды. Продолжение полёта, шаг, движение или изменение настройки начинают новую ветвь с выбранного момента. Проверка сверяет историю пакетов, счётчики и итоговые координаты со скоростями. В файле нет исполняемого кода.">Saving includes up to 3,600 actions from the beginning of a run. Rewind restores the recorded inputs in two fresh instances. Play, Step, steering or a settings change starts a branch from that tick. Verification compares the packet history, command counters and final vectors. A file never supplies executable code.</p></details>
    </section>
    <div class="topline"><a href="../d/link/index.html" data-transport data-ru="Линия связи">Transport lab</a><a href="../guide/network.html" data-ru="Руководство (EN)">Network guide</a><a href="../projects/link.zip" download data-ru="Оба проекта в ZIP">Get both projects</a></div>
    <section class="notes">
      <article><h2 data-ru="Один змей и три позиции">Three views of one kite</h2><p data-ru="Оранжевая метка — последнее подтверждение от сервера. Он мог уже уйти вперёд или остановиться в ожидании пропущенной команды. Клиент рассчитывает движение заранее, поэтому змей поворачивает сразу.">The orange marker is the latest state the client has heard about. The server can be ahead of that marker or waiting for a missing input. The client predicts the current position from its own inputs, so steering can respond before a reply arrives.</p>
      <p data-ru="Нажми «Задержать ответы». Если 90 команд ждут ответа, очередь перестаёт принимать новые. Пропущенная команда останавливает расчёт на сервере до повтора. Отпусти ответы, чтобы принять последнее состояние. Старые ответы уже не изменят путь. Выбери карту и управляй стрелками. Escape возвращает автоматический полёт.">Press Hold replies. After 90 unconfirmed commands the queue refuses new input. A missing command blocks the server until its saved bytes are retransmitted. Release replies to accept the newest state. Old replies cannot undo the correction. With the canvas focused, use the arrow keys to set a target. Press Escape to return to automatic flight.</p></article>
      <article><h2 data-ru="Что занимает память">One checkpoint</h2><p data-ru="Команда занимает 18 байт, ответ — 26 байт. Клиент выделяет 1 774 байта под 90 команд в очереди и одну контрольную точку для отката. Отдельно нужна память для двух экземпляров WebAssembly, имитации доставки и рисования.">Each input takes 18 bytes. Each reply takes 26 bytes. The client reserves 1,774 bytes for 90 pending packets and one rollback checkpoint. That figure excludes both WebAssembly instances, the artificial delivery queue and the drawing code.</p>
      <p><span data-ru="В обеих копиях работает один модуль Veyra. Клиент восстанавливает состояние с сервера и повторяет более поздние команды. Ошибка позиции — расстояние от прогноза до позиции сервера в долях диагонали единичного квадрата. Время передачи в этом примере задано искусственно. Измерить реальную задержку можно в приложении ">Each instance runs the same compiled Veyra module. The client applies the server snapshot and replays inputs beyond its sequence number. Position error is the distance between the predictions and authority divided by the unit square’s diagonal. Timing here is simulated. Measure actual transports in </span><a href="../d/link/index.html" data-transport data-ru="Линия связи">Wire Room</a>.</p></article>
    </section>
    ${code("import {prediction} from '@veyra-lang/net'\n\nconst client = prediction(vm, {\n    input: 'Keys', snapshot: 'Frame', capacity: 90, maxBytes: 2048\n})\nconst bytes = client.push({ax: 0.4, ay: 0})\nif (bytes) sendToServer(bytes)\n// On receipt of a validated server response\nconst result = client.receive(replyBytes)", 'JavaScript · client')}
    <details><summary data-ru="Правила полёта и устройство пакета">Read the flight rules and packet layout</summary>${code(source, 'prediction.vey')}</details>
    <p><a href="${repo}/blob/main/packages/net/prediction.mjs" data-ru="Код повтора">Replay implementation</a> · <a href="${repo}/blob/main/tests/prediction.test.mjs" data-ru="Тесты">Tests</a></p>
  </section>`
  page('network/index.html', {
    title: 'The missing reply',
    description:
      'Steer a predicted client through delayed, out-of-order state confirmations. Replay pending input from a Veyra packet queue.',
    body,
    active: 'Demos',
    js,
    styles: text('web/network/style.css'),
  })
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await buildNetwork()
