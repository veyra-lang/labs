// An excerpt is located in the shipped program during the build. The dialog,
// offline project and case study all show the same lines as the .vey download.
const selections = {
  play: [
    'Pilot.input[0] = error',
    10,
    ['Два способа вести самолёт', 'Fly with a smaller model'],
    [
      'Четыре числа описывают положение самолёта относительно ворот. Одна сеть управляет обеими осями. predict8 читает веса, упакованные в байты.',
      'Four numbers describe the approach to a gate. The same network controls both axes. predict8 reads weights packed into bytes.',
    ],
    ['Сравни две версии пилота на одной трассе.', 'Compare both pilots on the same course.'],
  ],
  islands: [
    'Land.fill(x - 7, 35, z - 2',
    4,
    ['Построить станцию из блоков', 'Build a station in four moves'],
    [
      'Сначала освобождаем место, затем кладём кирпич, проводим полосу и ставим маяк. У мира есть собственные команды для целого объёма, линии и отдельного блока.',
      'Clear the space, lay a brick base, draw a strip and place the beacon. A world supports a whole volume, a line and a single block in the same coordinate system.',
    ],
    [
      'Замени Land.brick на Land.basalt. У всех станций изменится основание.',
      'Replace Land.brick with Land.basalt to rebuild every station on dark rock.',
    ],
  ],
  rail: [
    'if elapsed < ticket[j].ready',
    9,
    ['Кто успел на пересадку', 'Catch a connecting train'],
    [
      'У каждого пассажира своё время прибытия. Поля ticket и train связывают билет с поездом, а счётчики меняются в тот же момент.',
      'Every passenger has an arrival time. The ticket and train fields link each passenger to a train and update both counts as they board.',
    ],
    [
      'Прибавь две секунды к ticket[j].ready. Сколько пассажиров теперь опоздают?',
      'Add two seconds to ticket[j].ready. How many passengers miss the connection?',
    ],
  ],
  echo: [
    'for j in 0..take {',
    5,
    ['Играть вместе с собой', 'Play beside your past self'],
    [
      'В каждом дубле хранится путь одного игрока. Один номер кадра возвращает всех его двойников на нужные места.',
      'Each take stores one path. One shared frame number puts every previous version of the player back in the right place.',
    ],
    [
      'Сдвинь одного двойника на 12 пикселей по X и проверь, дотягивается ли он до плиты.',
      'Offset one double by 12 pixels on the x axis and check if it can still reach the switch.',
    ],
  ],
  runes: [
    'for j in 0..3 {\n            Spell.target',
    4,
    ['Научить книгу узнавать знак', 'Teach the spellbook a gesture'],
    [
      'Координаты штриха уже в сети. Цель для правильной руны равна единице, для остальных нулю. Один вызов train меняет веса и возвращает ошибку.',
      'The stroke coordinates are already in the network. The matching rune gets a target of one, the other two get zero. One call to train updates the weights and returns the loss.',
    ],
    [
      'Уменьши первый аргумент train вдвое и сравни ошибки на одном штрихе.',
      'Halve the first argument of train and compare the loss on the same stroke.',
    ],
  ],
  deep: [
    'if held >= .68',
    9,
    ['Слишком длинная вспышка', 'Hold the flash too long'],
    [
      'Когда вспышка длится 0,68 секунды, стая гаснет. Цикл each меняет яркость каждого животного без поиска по именам.',
      'At 0.68 seconds the flash scares the whole school. One each loop turns off the glow on every animal.',
    ],
    [
      'Подними порог до .9 и попробуй ту же выдержку.',
      'Raise the threshold to .9 and try the same exposure.',
    ],
  ],
  silk: [
    'let radial = max(0.0, a * vx + b * vy)',
    5,
    ['Сохранить скорость на дуге', 'Keep the swing moving'],
    [
      'Натянутая нить возвращает бегуна на окружность. Вычитаем только скорость от центра, поэтому бегун продолжает лететь вдоль дуги.',
      'A taut thread pulls the runner back to the circle. Remove only the outward velocity and the runner keeps moving along the arc.',
    ],
    [
      'Поставь radial равным 0.0 и посмотри, почему прыжок меняется при отпускании.',
      'Set radial to 0.0 and watch how the next release changes.',
    ],
  ],
  glass: [
    'let edge = 4 * k + dir',
    8,
    ['Остановить бесконечный луч', 'Stop a beam from looping forever'],
    [
      'Три бита хранят цвета, уже прошедшие через грань. В очередь попадают только новые цвета. Повторный луч останавливается без счётчика отражений.',
      'Three bits remember the colours that have crossed this edge. Only new colours join the queue, so the same beam cannot bounce forever.',
    ],
    [
      'Проведи луч по кругу. Добавь второй цвет и проследи, куда пройдёт только он.',
      'Make a loop, then inject a second colour and follow the new light.',
    ],
  ],
  frost: [
    'pub fn upgrade()',
    9,
    ['Покупка без лишнего списания', 'Upgrade a post only if you can pay'],
    [
      'guard проверяет уровень, монеты и фазу игры до первой записи. Если хотя бы одно условие не выполнено, пост и кошелёк останутся прежними.',
      'The guard checks level, coins and game phase before the first write. A rejected purchase leaves both the post and the wallet unchanged.',
    ],
    [
      'Оставь на одну монету меньше цены. Проверь баланс после попытки.',
      'Try to upgrade with one coin too few. Check the balance afterwards.',
    ],
  ],
  cards: [
    'if intent == 0 {\n        return min(hp',
    7,
    ['Предсказать ход до розыгрыша', 'Preview the next attack'],
    [
      'Эта функция читает текущий закон, броню и силу удара. Результат ограничен запасом здоровья. Предпросмотр не меняет партию.',
      'Read the active law, armour and attack power. The preview caps damage at the remaining health and leaves the match untouched.',
    ],
    [
      'Поменяй бонус первого удара с 3 на 5. Посмотри, какую карту теперь стоит оставить.',
      'Increase the attack bonus from 3 to 5. Which card would you keep now?',
    ],
  ],
  radio: [
    'for i in 0..3 {\n            let df = (x + 400.0 - station[i].khz)',
    4,
    ['Найти частоту в шуме', 'Find a signal in the noise'],
    [
      'Каждая станция добавляет пик вокруг своей частоты. Чем дальше ручка настройки от центра, тем слабее вклад станции.',
      'Each station adds a peak around its frequency. As the dial moves away from the centre, the station contributes less to the reading.',
    ],
    [
      'Вместо деления на 4.2 подели на 2.1. Найти станцию станет сложнее.',
      'Change 4.2 to 2.1 to make the station harder to tune.',
    ],
  ],
  link: [
    'packet Pulse[37]',
    1,
    ['Описать пакет один раз', 'Define a packet once'],
    [
      '37 выбирает тип сообщения. По этой строке компилятор строит упаковку, проверку и чтение полей. Один формат работает для разных транспортов.',
      '37 identifies the message type. The compiler builds the encoder, validator and decoder from this line. The same bytes travel over different transports.',
    ],
    [
      'Измени номер сообщения на одной стороне и посмотри, как приёмник отклонит пакет.',
      'Change the message ID on one end and watch the receiver reject the packet.',
    ],
  ],
  wind: [
    'each p in dust {\n        let i = clamp',
    10,
    ['Увидеть течение воздуха', 'Make the airflow visible'],
    [
      'Для каждой пылинки берём скорость из ячейки потока. Пылинка, попавшая в стену или за границу, возвращается на вход.',
      'Each speck of dust picks up the velocity of its own grid cell. Specks that hit a wall or leave the channel return to the inlet.',
    ],
    [
      'Построй стену с узкой щелью и проследи путь пылинок.',
      'Build a wall with a narrow gap and follow the specks through it.',
    ],
  ],
  loop: [
    'test "a pinned collision',
    10,
    ['Разрешить конфликт на шине', 'Resolve a scheduling conflict'],
    [
      'В этом тесте два запроса занимают один провод одновременно. Пока оба закреплены, решения нет. Освобождаем второй и проверяем доставку каждого бита.',
      'Two requests use the same wire at once. Both are pinned, so no schedule works. Release the second request and check that every bit arrives.',
    ],
    [
      'Удали строку с pin и запусти тест. Первое же применение расписания после неё не пройдёт.',
      'Remove the pin assertion. The following apply assertion will fail.',
    ],
  ],
  rows: [
    'pub fn combine()',
    6,
    ['Отобрать строки из миллиона', 'Filter a million rows'],
    [
      'На каждую строку приходится один бит в каждой маске. Оператор & оставляет строки, прошедшие все фильтры. Лассо добавляет ещё одно условие.',
      'Each mask spends one bit per row. The & operator keeps rows that pass every filter. Drawing a lasso adds one more condition.',
    ],
    [
      'Замени horizontal & vertical на (horizontal | vertical). Теперь достаточно попасть в одну из двух полос.',
      'Try (horizontal | vertical) to keep points in either strip.',
    ],
  ],
  ink: [
    'let dx = x - startX(k)',
    7,
    ['Выбрать следующий штрих', 'Pick the next stroke'],
    [
      'Сравниваем квадраты расстояний до начала штрихов. Квадратный корень не нужен. При равенстве побеждает штрих с меньшим номером.',
      'Compare squared distances to the next pen position. No square root is needed. A lower stroke number settles a tie.',
    ],
    [
      'Сравни холостой ход пера до и после сортировки.',
      'Compare the distance the pen travels off the paper before and after sorting.',
    ],
  ],
  orbit: [
    'let a = GM * gravity /',
    8,
    ['Две галактики в одном цикле', 'Pull each star towards two galaxies'],
    [
      'Этот фрагмент kernel fn меняет одну звезду. Остальные звёзды обновляются независимо. Поэтому ту же формулу можно выполнять на процессоре и видеокарте.',
      'This part of a kernel updates one star. No star reads another star’s result, so the same formula can run on a CPU or GPU.',
    ],
    [
      'Поставь companion равным нулю. Как разойдутся траектории?',
      'Set companion to zero and compare the paths.',
    ],
  ],
  routes: [
    'pub fn bridge(i:',
    6,
    ['Закрыть мост и перестроить маршрут', 'Reroute around a closed bridge'],
    [
      'Каждому мосту соответствует один бит. Меняется только он, а solve заново распределяет остановки с учётом уже выполненных доставок.',
      'One bit represents each bridge. Flip just that bit, then let solve reassign the remaining stops without undoing completed deliveries.',
    ],
    [
      'Закрой центральный мост до и после первой доставки. Сравни опоздания.',
      'Close the middle bridge before and after the first delivery. Compare late stops.',
    ],
  ],
  sound: [
    'for i in 1..=harmonics {',
    4,
    ['Убрать гул и его гармоники', 'Cut the hum and its harmonics'],
    [
      'Для каждой частоты фильтр проходит по выбранному участку вперёд и назад. Диапазон включает последнюю гармонику.',
      'For each frequency the filter runs forwards and backwards over the selection. The inclusive range keeps the final harmonic.',
    ],
    [
      'Сравни спектр при одной и трёх гармониках.',
      'Compare the spectrum with one harmonic and with three.',
    ],
  ],
  stack: [
    'for dy in -8..=8 {',
    10,
    ['Совместить два ночных кадра', 'Align two night exposures'],
    [
      'Два диапазона дают 289 возможных сдвигов. Сохраняем координаты с наименьшей ошибкой, затем уточняем их рядом с найденной точкой.',
      'Two inclusive ranges give 289 shifts. Keep the one with the least error, then check its neighbours more carefully.',
    ],
    [
      'Сократи оба диапазона до -2..=2. Сравни резкость смещённых звёзд.',
      'Narrow both ranges to -2..=2 and check the sharpness of the moving stars.',
    ],
  ],
  attention: [
    'pub fn visible(i:',
    1,
    ['Запретить подсматривать ответ', 'Hide the next word'],
    [
      'Строка i смотрит на слово j. При включённой маске будущие слова закрыты. Слово, выключенное вручную, скрыто всегда.',
      'Row i looks at word j. The mask hides words to the right of i. A word you mute by hand stays hidden either way.',
    ],
    [
      'Сними маску и проверь, у каких клеток над диагональю появится вес.',
      'Switch off the mask and look above the diagonal for new weights.',
    ],
  ],
  draw: [
    'fn teach(k:',
    6,
    ['Научить сеть различать четыре фигуры', 'Teach four shapes'],
    [
      'Вход сети уже заполнен признаками рисунка. Отмечаем правильный класс единицей. Встроенный train пересчитывает веса всей сети.',
      'The network already holds features from a drawing. Mark the correct class with a one. The built-in train call updates the weights of the whole network.',
    ],
    [
      'Исправь ошибку распознавания. Нарисуй ту же фигуру другого размера.',
      'Correct one mistake. Draw the same shape at a different size.',
    ],
  ],
  loom: [
    'warp[x + 16 * y] = value',
    7,
    ['Отразить стежок по двум осям', 'Mirror one stitch twice'],
    [
      'Первая запись меняет одну клетку. При включённой симметрии ещё три записи завершают рисунок. inspect сразу находит длинные протяжки.',
      'One write changes a cell. In mirror mode three more complete the pattern. inspect then checks for long runs of loose thread.',
    ],
    [
      'Выключи отражение, измени одну клетку и сравни длину свободной нити.',
      'Turn mirroring off, edit one cell and check the longest loose thread.',
    ],
  ],
  voice: [
    'for j in lo..=hi {\n            let warp',
    5,
    ['Узнать тот же жест в другом темпе', 'Match a gesture at a different speed'],
    [
      'Если ты пишешь слово медленнее, кадры двух записей не совпадают. min выбирает, какую запись продвинуть на шаг. В памяти остаются две строки чисел.',
      'Compare your movement with a saved example. Advance either recording by one step, or advance both together. The smaller cost wins. Only two rows of numbers are needed for the next step.',
    ],
    [
      'Увеличь штраф за сдвиг с 0,00045 до 0,0045. Напиши то же слово вдвое медленнее и сравни результат.',
      'Raise the .00045 penalty for slipping out of sync. Try the same movement at half speed.',
    ],
  ],
  islet: [
    'pub fn survey(mode:',
    7,
    ['Перестроить только вырезанную часть', 'Rebuild just the cut'],
    [
      'Один взмах кисти меняет лишь часть скалы. Coast.dirty даёт изменённые участки и соседей, чья поверхность зависит от них. mesh возвращает число треугольников.',
      'One stroke changes only part of the cliff. Coast.dirty yields the affected chunks, including neighbours that share the edited surface. mesh returns a triangle count.',
    ],
    [
      'Вырежи тоннель у края участка. Проверь счётчик перестроенных участков.',
      'Cut a tunnel across a boundary and check the number of rebuilt chunks.',
    ],
  ],
  chess: [
    'var total = 0.0f64\n    for i in 0..n {\n        let move',
    8,
    ['Проверить все ответы соперника', 'Explore every legal reply'],
    [
      'Для каждого допустимого хода push меняет доску, рекурсия считает продолжения, pop возвращает позицию. Копию доски на каждый ход создавать не нужно.',
      'For every legal move, push changes the board, recursion counts continuations and pop restores the position. The whole search reuses one board.',
    ],
    [
      'Из начальной позиции perft(2) даёт 400 вариантов, perft(3) уже 8 902.',
      'From the opening position perft(2) counts 400 paths. Try perft(3) for 8,902.',
    ],
  ],
  maze: [
    'let turn = (shape >>',
    4,
    ['Менять план этажа на каждом масштабе', 'Fold a different floor at every scale'],
    [
      'Функция fold делит этаж на четыре части и вызывает себя для каждой. Число найденных кассет поворачивает некоторые комнаты на следующем уровне.',
      'The fold function splits each floor into quarters and calls itself on each one. The tape count rotates selected rooms on the next level.',
    ],
    [
      'Замени twist на 0 в последней строке. Теперь сравни план до и после находки.',
      'Replace twist with 0 in the last line. Compare the map before and after finding a tape.',
    ],
  ],
  coral: [
    'let steps = min(MAX_STEPS, budget)',
    10,
    ['Раскрасить точку по её орбите', 'Colour one point by its orbit'],
    [
      'Из координат пикселя получаем два числа. На каждом шаге возводим комплексное число в квадрат и прибавляем смещение. Момент выхода за границу задаёт цвет.',
      'Each pixel starts with two coordinates. Square the complex number and add an offset at each step. The point at which it escapes determines the colour.',
    ],
    [
      'Приблизь край множества и увеличь число шагов. Сравни тонкие нити.',
      'Zoom into an edge, increase the step budget and compare the fine strands.',
    ],
  ],
  bulb: [
    'let eps = max(.000035, t * scale)',
    8,
    ['Найти поверхность без сетки', 'Find a surface without a mesh'],
    [
      'fieldAt оценивает расстояние до фрактала. Если точка близко, считаем свет. Если далеко, перескакиваем вперёд на часть расстояния.',
      'fieldAt estimates the distance to the fractal. Shade a nearby point, or advance the ray by a fraction of that distance.',
    ],
    [
      'Уменьши .88 до .5. Сравни время кадра и детали вдоль края.',
      'Reduce .88 to .5 and compare frame time and edge detail.',
    ],
  ],
  parallax: [
    'let control = edges ?',
    3,
    ['Остановить кисть на границе предмета', 'Keep the brush inside an edge'],
    [
      'Чем сильнее цвет отличается от центра кисти, тем слабее меняется глубина. Одно число alpha управляет силой правки на пикселе.',
      'A colour unlike the centre of the brush receives less of the depth edit. One value, alpha, controls the strength at each pixel.',
    ],
    [
      'Повтори мазок вдоль контура с защитой краёв и без неё.',
      'Paint the same outline with edge protection on and off.',
    ],
  ],
  verse: [
    'repeat count {\n        shuffle',
    6,
    ['Один шаг обучения следующей букве', 'Learn to predict the next letter'],
    [
      'На каждом шаге берём фрагмент текста. objective считает ошибку и градиенты обеих голов внимания. update сдвигает веса. Отложенный отрывок остаётся для проверки.',
      'Pick a span of text. objective computes the error and gradients for both attention heads. update changes the weights. A separate passage stays out of training.',
    ],
    [
      'Уменьши шаг обучения вдвое. Сравни ошибку на отложенном тексте через 100 шагов.',
      'Halve the learning rate. Compare error on the held-out text after 100 steps.',
    ],
  ],
  bridge: [
    'for i in 0..beams {\n        let rope',
    7,
    ['Построить мост, который может сломаться', 'Build a bridge that can break'],
    [
      'У каждой детали свой тип связи. Канат держит натяжение, а балка ещё и сжатие. p2Limit разрешает краткий перегруз и рвёт связь при длительном.',
      'A rope can pull. A bar can also push. Give each joint a strain limit and it will survive a short jolt but break under sustained load.',
    ],
    [
      'Смени задержку с трёх шагов на один и пропусти тот же поезд.',
      'Lower the delay from three steps to one and run the same train.',
    ],
  ],
}

export function highlightFor(id, source, strict = true) {
  const entry = selections[id]
  if (!entry) throw Error('Missing source focus for ' + id)
  const [marker, count, title, explanation, experiment] = entry
  const at = source.indexOf(marker)
  if (at < 0 || at !== source.lastIndexOf(marker)) {
    if (!strict) return null
    throw Error('Ambiguous source excerpt in ' + id)
  }
  const before = source.slice(0, at)
  const start = before.split('\n').length - 1
  const lines = source.split('\n').slice(start, start + count)
  const indent = Math.min(...lines.filter(s => s.trim()).map(s => s.length - s.trimStart().length))
  const excerpt = lines.map(s => s.slice(indent)).join('\n')
  const fn = excerpt.startsWith('test ')
    ? undefined
    : [...source.slice(0, at + marker.length).matchAll(/^(?:pub )?(?:kernel )?fn (\w+)\(/gm)].at(
        -1,
      )?.[1]
  if (lines.length !== count || !excerpt.trim() || count > 12)
    throw Error('Invalid source focus for ' + id)
  return { start, count, title, explanation, experiment, excerpt, fn }
}
