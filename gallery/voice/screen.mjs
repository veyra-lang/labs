const icons = {
  pen: 'M3 16 15 4q2-2 4 0l1 1q2 2 0 4L8 21l-6 1Zm10-9 5 5M3 16l5 5M2 22l3-3',
  lips: 'M2 12Q7 6 10 7l2 1 2-1q3-1 8 5-4 6-10 6T2 12Zm0 0q6-2 10 0 4-2 10 0',
  video: 'M5 4h14q3 0 3 3v10q0 3-3 3H5q-3 0-3-3V7q0-3 3-3Zm5 4 6 4-6 4Z',
  camera:
    'M4 6h4l2-3h4l2 3h4q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V8q0-2 2-2ZM12 9a4 4 0 1 1 0 8 4 4 0 0 1 0-8Z',
  replay: 'M4 5v6h6m-6 0a8 8 0 1 1 2 7',
  play: 'M6 4l14 8-14 8Z',
  stop: 'M5 5h14v14H5Z',
  download: 'M4 15v5h16v-5M12 3v12m-5-5 5 5 5-5',
  close: 'M5 5l14 14M19 5 5 19',
  plus: 'M4 12h16M12 4v16',
  check: 'M4 12l5 5L20 6',
  tips: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20ZM9 9a3 3 0 1 1 5 2l-2 2v1M12 17v.2',
  penpoint: 'M12 2v4M2 12h4M12 18v4M18 12h4M12 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12Z',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  shield: 'M12 2 3 6v5q1 7 9 11 8-4 9-11V6Zm-4 9 3 3 5-6',
}
export function icon(name) {
  return (
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
    icons[name] +
    '"/></svg>'
  )
}

export function layout(app) {
  const { extra } = app
  document.body.classList.add('voice')
  app.c.setAttribute('aria-hidden', 'true')

  document.querySelector('.home').setAttribute('aria-label', 'Veyra · Gallery')

  app.$('area').setAttribute('role', 'main')

  app.$('area').setAttribute('aria-label', 'Silent Words')

  extra.innerHTML = `
    <div id="voice-lab">
      <div class="v-toolbar">
        <div class="v-modes" role="group" aria-label="Motion">
          <button id="v-pen">${icon('pen')}Pen tip</button>
          <button id="v-lips">${icon('lips')}Lips</button>
        </div>
        <div class="v-sources" role="group" aria-label="Input">
          <button id="v-demo">Examples</button>
          <button id="v-file">${icon('video')}Open video</button>
          <button id="v-camera">${icon('camera')}Camera</button>
          <input type="file" id="v-upload" accept="video/mp4,video/webm,video/quicktime,video/ogg" hidden>
        </div>
      </div>
      <div id="v-layout">
        <section class="v-left" aria-label="Video and measurements">
          <div class="v-crop">
            <canvas id="v-film" width="768" height="480" aria-label="Current frame"></canvas>
            <canvas id="v-mark" width="768" height="480" aria-hidden="true"></canvas>
            <div class="v-stage-head">
              <span id="v-source"></span>
              <span id="v-status"></span>
            </div>
            <div id="v-countdown" hidden></div>
            <div id="v-ink-note"></div>
            <div id="v-progress"></div>
          </div>
          <div class="v-slider" id="v-review">
            <label for="v-frame">Frame</label>
            <input id="v-frame" type="range" min="0" max="63" value="34" step="1">
            <output id="v-frame-count"></output>
          </div>
          <div id="v-clips">
            <div class="v-choices" role="group" aria-label="Test movement">
              ${[0, 1, 2, 3].map(i => '<button id="v-clip' + i + '">' + (i === 3 ? 'Unseen' : 'Clip ' + ['A', 'B', 'C'][i]) + '</button>').join('')}
            </div>
            <button id="v-export" title="Download sample video" aria-label="Download sample video">${icon('download')}</button>
          </div>
          <div id="v-source-settings" hidden>
            <div class="v-slider">
              <label for="v-zoom">Zoom</label>
              <input type="range" min="1" max="4" step=".05" value="1" id="v-zoom">
              <output id="v-magnification">1×</output>
              <button id="v-center">Center</button>
            </div>
            <div class="v-slider" id="v-timing" hidden>
              <label for="v-start">From</label>
              <input type="range" min="0" max="1" step=".05" value="0" id="v-start">
              <output id="v-time">0</output>
              <select id="v-length" aria-label="Seconds per word">${[1, 1.5, 2, 2.6, 3, 4, 5].map(n => '<option value="' + n + '" ' + (n === 2.6 ? 'selected' : '') + '>' + n + ' s</option>').join('')}</select>
            </div>
            <div id="v-marker">
              <label for="v-color">Marker colour</label>
              <input type="color" id="v-color" value="#04d8ee">
              <button id="v-pick">${icon('penpoint')}Pick from frame</button>
            </div>
            <p id="v-frame-tip"></p>
          </div>
          <div class="v-toggles">
            <label id="v-ink-label"><input id="v-ink" type="checkbox">Show ink</label>
            <label><input id="v-overlay" type="checkbox" checked><span id="v-draw-label"></span></label>
            <button id="v-device-off" hidden>${icon('close')}<span id="v-off-label"></span></button>
          </div>
        </section>

        <section class="v-right" aria-labelledby="v-result-title">
          <div class="v-card">
            <div class="v-card-top">
              <h2 id="v-result-title"></h2>
              <span id="v-count"></span>
            </div>
            <div role="status" id="v-decision">
              <strong id="v-word" dir="auto"></strong>
              <span id="v-language" dir="auto"></span>
            </div>
            <p id="v-explain"></p>
            <div class="v-measure">
              <div><h3 id="v-feature-label"></h3><span id="v-feature-info"></span></div>
              <canvas id="v-chart" width="720" height="136" aria-hidden="true"></canvas>
            </div>
            <div id="v-ranking">
              <div class="v-rank-head"><h3>Dictionary</h3><span>Distance ↓</span></div>
              <div id="v-ranks"></div>
              <p id="v-threshold"></p>
            </div>
            <div id="v-training" hidden>
              <label for="v-slot">My dictionary</label>
              <div class="v-row">
                <select id="v-slot"></select>
                <button id="v-erase">Delete</button>
              </div>
              <div id="v-entry">
                <label>Word<input id="v-name" maxlength="24" autocomplete="off" dir="auto"></label>
                <label>Language<input id="v-lang" maxlength="24" autocomplete="off" dir="auto"></label>
              </div>
              <p id="v-teach-hint"></p>
              <div class="v-teach-actions"><button id="v-train">${icon('plus')}<span id="v-add-label"></span></button>
              <button id="v-examine" hidden>Test a take</button></div>
            </div>
            <button id="v-run" class="v-primary"><span id="v-run-icon"></span><span id="v-run-label"></span></button>
            <div class="v-portable"><button id="v-personal"></button>
              <button id="v-library" aria-haspopup="dialog">Dictionary file</button></div>
          </div>
        </section>
      </div>
      <p class="v-alert" role="alert" id="v-alert" hidden></p>
      <footer>
        <span>${icon('shield')}Local and silent. The language comes from the word label.</span>
        <button id="v-help">${icon('tips')}How to use</button>
      </footer>
    </div>
    <dialog id="v-book-dialog" aria-labelledby="v-book-title">
      <button class="v-dismiss" id="v-book-close" aria-label="Close">${icon('close')}</button>
      <h2 id="v-book-title"></h2>
      <p id="v-book-summary"></p>
      <ul id="v-book-items"></ul>
      <section id="v-book-privacy">
        <h3>${icon('shield')}Personal data</h3>
        <p>The file contains words, language labels and 48 motion measurements per example. They can reveal handwriting or lip movements. Frames, video and sound are excluded. Anyone with the file can read it.</p>
      </section>
      <p id="v-book-warning"></p>
      <p id="v-book-alert" role="alert" hidden></p>
      <div id="v-book-actions">
        <button id="v-open-book">Open file</button>
        <button id="v-save-book" class="v-book-main">${icon('download')}Save JSON</button>
      </div>
      <div id="v-book-approval" hidden>
        <button id="v-cancel-book">Cancel</button>
        <button id="v-accept-book" class="v-book-main"></button>
      </div>
      <input type="file" id="v-book-file" accept=".json,application/json" hidden>
    </dialog>
    <dialog id="v-guide" aria-labelledby="v-guide-title">
      <button class="v-dismiss" id="v-close-guide" aria-label="Close">${icon('close')}</button>
      <h2 id="v-guide-title">Teach the model your words</h2>
      <p>Choose two distinct words. Save two or three different examples for each. Repeat one word for a test. The model compares the movement with your samples and declines a weak or ambiguous match.</p>
      <h3>Try it without a camera</h3>
      <p>Choose the personal dictionary. Pick clip A, enter a word and language and save two variations. Repeat with clip B and a different word. The movement varies on each run. Try the unseen motion to check rejection.</p>
      <h3>Pen tip</h3>
      <p>Place a bright marker near the pen tip. Use a fixed camera, pick its colour from the frame and write one word. Tracking follows the coloured dot. Hide ink in the example and keep the marker visible even when lifting the pen.</p>
      <h3>Lips</h3>
      <p>Zoom and drag to frame a close-up of the mouth with some skin around it. Hold your head still. Start and finish with lips closed. Use even light and visible lip contrast.</p>
      <h3>Video and camera</h3>
      <p>For a video, set the start and length of one word. With a camera, wait for the countdown and move for 2.6 seconds. Only use your own footage or a recording you have permission to analyse. No microphone is needed.</p>
      <h3>Test a fresh take</h3>
      <p>Choose the word you intend to show, then use Test a take. The model stays unchanged. An exact training take cannot count as a fresh test. Open Dictionary file to save the pen and lips dictionaries separately.</p>
      <h3>Limits</h3>
      <p>Two words can look identical. You supply each language label. The model cannot transcribe arbitrary speech or text. Distance measures motion difference. Smaller means closer. Samples stay in this tab’s memory until reset or reload.</p>
    </dialog>
  `
}
