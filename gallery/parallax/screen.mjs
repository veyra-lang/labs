const icons = {
  image:
    'M4 3h16q2 0 2 2v14q0 2-2 2H4q-2 0-2-2V5q0-2 2-2ZM2 17l6-7 6 6 3-3 5 5M16 7a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Z',
  move: 'M2 12h20m-4-4 4 4-4 4M6 8l-4 4 4 4M12 2v20M8 6l4-4 4 4M8 18l4 4 4-4',
  brush: 'M8 14 17 3Q20 0 22 4L11 17ZM8 14q-5-1-5 4 0 2-2 3 9 2 10-4Z',
  undo: 'M9 5l-6 6 6 6M4 11h10q7 0 7 8',
  redo: 'M15 5l6 6-6 6m5-6H10q-7 0-7 8',
  home: 'M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16Zm0-3v6m0 10v6M1 12h6m10 0h6',
  close: 'M4 4l16 16M20 4 4 20',
  play: 'M6 4l14 8-14 8Z',
  pause: 'M8 4v16M16 4v16',
  lock: 'M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2Zm1 0V7a5 5 0 0 1 10 0v3M12 14v3',
}
export function icon(name) {
  return (
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
    icons[name] +
    '"/></svg>'
  )
}
export function screen(app) {
  const { tr, extra } = app
  const slider = (id, title, min, max, step) =>
    `<label class="dp-range"><span>${title}</span><output id="dp-${id}-value"></output><input type="range" id="dp-${id}" min="${min}" max="${max}" step="${step}"></label>`
  const short = (id, glyph, label) =>
    `<button id="dp-${id}" aria-label="${label}" title="${label}">${icon(glyph)}</button>`
  document.body.classList.add('parallax')
  app.localize(() => {
    document
      .querySelector('.home')
      .setAttribute('aria-label', tr('Veyra · Галерея', 'Veyra · Gallery'))
  })
  app.localize(() => {
    app.$('lang').setAttribute('aria-label', tr('EN · Switch to English', 'RU · По-русски'))
  })
  app.$('area').setAttribute('role', 'main')
  app.localize(() => {
    app.$('area').setAttribute('aria-label', tr('Мастерская глубины', 'Depth Studio'))
  })
  app.markup(extra, tr => {
    const tabs = tr(
      ['Сцена', 'Глубина', 'Допущения', 'Сетка'],
      ['Scene', 'Depth', 'Uncertainty', 'Mesh'],
    )
    const brushes = tr(
      ['Ближе', 'Дальше', 'Сгладить', 'Вернуть'],
      ['Nearer', 'Farther', 'Soften', 'Restore'],
    )
    return `
    <div id="dp-shell">
      <section id="dp-stage" aria-label="${tr('Трёхмерная сцена', '3D scene')}">
        <div class="dp-tools">
          <div class="dp-tabs" role="group" aria-label="${tr('Режим просмотра', 'View mode')}">
            ${tabs.map((name, i) => '<button id="dp-mode' + i + '">' + name + '</button>').join('')}
          </div>
          <button id="dp-original">${tr('Оригинал', 'Original')}</button>
        </div>
        <div id="dp-board">
          <div id="dp-frame" role="group" tabindex="0" aria-label="${tr('Перетащите для перемещения камеры или рисования', 'Drag to move the camera or paint')}">
            <i id="dp-cursor" hidden></i>
          </div>
        </div>
        <div class="dp-foot">
          <span id="dp-advice"></span><span id="dp-stats"></span>
          <button id="dp-scroll" aria-controls="dp-panel" hidden></button>
        </div>
      </section>
      <aside id="dp-panel" aria-label="${tr('Настройки сцены', 'Scene settings')}">
        <div id="dp-inputs">
          <select id="dp-source" aria-label="${tr('Сцена', 'Source image')}">
            <option value="summit">${tr('Обсерватория', 'Observatory')}</option>
            <option value="study">${tr('Натюрморт', 'Still life')}</option>
            <option value="local" disabled hidden>${tr('Свой снимок', 'Your photo')}</option>
          </select>
          <button id="dp-open">${icon('image')}${tr('Фото', 'Photo')}</button>
          <input type="file" id="dp-image-file" accept="image/jpeg,image/png,image/webp" hidden>
        </div>
        <div class="dp-estimate">
          <div class="dp-overview">
            <button id="dp-overview" aria-label="${tr('Открыть карту глубины', 'Open depth map')}"><canvas id="dp-map" width="256" height="144"></canvas></button>
            <div>
              <h2>${tr('Карта глубины', 'Depth map')}</h2>
              <p id="dp-quality"></p>
            </div>
          </div>
          <select id="dp-method" aria-label="${tr('Начальная глубина', 'Starting depth')}">
            <option value="0">${tr('Готовая разметка', 'Authored depth')}</option>
            <option value="4">${tr('Геометрия сцены', 'Known geometry')}</option>
            <option value="1">${tr('Оценка для пейзажа', 'Landscape estimate')}</option>
            <option value="2">${tr('Объект в центре', 'Centred subject')}</option>
            <option value="3">${tr('Плоская основа', 'Flat surface')}</option>
            <option value="5" disabled hidden>${tr('Загруженная карта', 'Imported map')}</option>
          </select>
        </div>
        <div class="dp-tabs dp-edit" role="group" aria-label="${tr('Инструмент', 'Edit tool')}">
          <button id="dp-camera">${icon('move')}${tr('Камера', 'Camera')}</button>
          <button id="dp-paint">${icon('brush')}${tr('Кисть', 'Brush')}</button>
        </div>
        <div id="dp-pose">
          ${slider('x', tr('Влево и вправо', 'Horizontal'), -0.55, 0.55, 0.005)}
          ${slider('y', tr('Высота', 'Height'), -0.34, 0.34, 0.005)}
          ${slider('z', tr('Приближение', 'Dolly'), -0.26, 0.36, 0.005)}
          ${slider('gain', tr('Рельеф', 'Relief'), 0, 1.4, 0.01)}
          <label class="dp-check"><input id="dp-gaps" type="checkbox" checked>${tr('Заполнить пустоты', 'Estimate missing surfaces')}</label>
          <div class="dp-motion"><button id="dp-play"></button>${short('home', 'home', tr('Исходная камера', 'Reset camera'))}</div>
        </div>
        <div id="dp-brush" hidden>
          <div class="dp-strokes" role="group" aria-label="${tr('Действие кисти', 'Brush action')}">
            ${brushes.map((name, i) => '<button id="dp-brush' + i + '">' + name + '</button>').join('')}
          </div>
          ${slider('radius', tr('Размер', 'Brush size'), 0.025, 0.32, 0.005)}
          ${slider('amount', tr('Сила', 'Strength'), 0.04, 0.34, 0.01)}
          <label class="dp-check"><input type="checkbox" id="dp-edges" checked>${tr('Учитывать цвет', 'Respect colour edges')}</label>
          <div class="dp-motion">
            ${short('undo', 'undo', tr('Отменить', 'Undo'))}
            ${short('redo', 'redo', tr('Повторить', 'Redo'))}
            <button id="dp-done">${tr('Проверить', 'Preview')}</button>
          </div>
        </div>
      </aside>
    </div>
    <dialog id="dp-guide" aria-labelledby="dp-title">
      ${short('close', 'close', tr('Закрыть', 'Close'))}
      <h2 id="dp-title">${tr('Из фотографии в объём', 'From one photo to a scene')}</h2>
      <p>${tr('Один кадр не задаёт точные расстояния. Для обсерватории глубина размечена вручную. Натюрморт построен из трёх сфер в трёхмерной сцене. Для своего снимка выберите начальную оценку и уточните её кистью.', 'One image does not determine exact distances. The observatory has a hand-authored depth map. The still life uses three spheres with known geometry. For your own photo, choose a starting estimate and refine it with the brush.')}</p>
      <h3>${tr('Правка глубины', 'Refine depth')}</h3>
      <p>${tr('Светлее значит ближе. В режиме кисти камера смотрит прямо. Кнопки «Ближе» и «Дальше» меняют расстояние. «Сгладить» смягчает ступеньки, «Вернуть» восстанавливает исходную оценку. Сохраняются 16 последних действий.', 'Brighter pixels are nearer. Brush mode returns the camera to the front. Nearer and Farther change distance. Soften reduces sharp steps and Restore returns to the starting estimate. Undo covers the last 16 strokes.')}</p>
      <h3>${tr('Что скрыто за предметами', 'Behind the objects')}</h3>
      <p>${tr('У каждой ячейки четыре угла в пространстве. Камера видит ближайшие треугольники. За разрывами расположена дополнительная плоскость с цветами соседних дальних участков. В режиме допущений голубым показана заданная глубина, янтарным — приблизительная, розовым — невидимые на снимке места. Цвет показывает происхождение оценки.', 'Every grid cell has four 3D corners. The nearest triangles win at each pixel. A backing plane borrows colours from farther neighbours. Uncertainty shows assigned depth in cyan, weak estimates in amber and unseen surfaces in pink. The colours indicate the source of the estimate.')}</p>
      <h3>${tr('Сохранение', 'Save your work')}</h3>
      <p>${tr('PNG сохраняет текущий ракурс. Карта глубины — отдельный серый PNG. В PLY попадает видимая поверхность с цветами и оценкой неопределённости без фоновой плоскости. Фотографии обрабатываются локально.', 'PNG saves the current view. Depth PNG contains a separate grayscale map. PLY exports the visible surface with vertex colours and uncertainty, leaving out the inferred backing plane. Photos stay local.')}</p>
    </dialog>
  `
  })
}
