import { MatchReplay, Rollback, compareMatches } from '@veyra-lang/engine/rollback'
import { strToU8, zipSync, unzipSync } from 'fflate'
import { board } from './arena.mjs'
import { idText, interception, readRace, score } from './lab.mjs'
const $ = id => document.getElementById(id)
const save = (name, bytes, type) => {
  const url = URL.createObjectURL(new Blob([bytes], { type }))
  const link = document.createElement('a')
  link.download = name
  link.href = url
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 20000)
}
const encoded = text => {
  const bytes = new TextEncoder().encode(text)
  let result = ''
  for (let i = 0; i < bytes.length; i += 16384)
    result += String.fromCharCode(...bytes.subarray(i, i + 16384))
  return btoa(result)
}
const packet = record => save('lantern-recording.json', JSON.stringify(record), 'application/json')
export function study(api, original) {
  const { tr, open } = api
  const scene = board($('studyRing'))
  const replay = board($('replayRing'))
  let demo,
    view,
    record,
    playing = false,
    frame,
    at,
    started
  const line = s => score(s).join('  ·  ')
  const page = () =>
    original.replace(
      /(<script type="text\/plain" id="rules">)[A-Za-z0-9+/=]+(<\/script>)/,
      (_, a, b) => a + encoded(api.source) + b,
    )
  const action = value =>
    tr(
      [
        'Keep lane|Лететь прямо',
        'Switch|Смена круга',
        'Dash|Рывок',
        'Switch and dash|Смена круга и рывок',
      ][value] ?? String(value),
    )
  function showLesson(after) {
    const sample = after ? demo.after : demo.before
    $('corrected').setAttribute('aria-pressed', String(after))
    $('predicted').setAttribute('aria-pressed', String(!after))
    $('lessonScore').textContent = line(sample)
    $('lessonText').textContent =
      tr(
        after
          ? demo.after.values.interception === -1
            ? 'Your dash avoided the interception. Both games now agree on the score.|Твой рывок помог сохранить искру. Обе игры показывают один счёт.'
            : 'Player 2 switched lanes and dashed on tick 8. The move arrived at tick 24. Replaying from tick 8 transfers the spark on tick |Игрок 2 сменил круг и ускорился на шаге 8. Команда пришла на шаге 24. При пересчёте искра меняет владельца на шаге '
          : 'On tick 24 your game still expects player 2 to stay on the outer lane. The first spark looks like yours.|На шаге 24 игра ещё ожидает, что второй мотылёк останется на внешнем круге. Первая искра пока у тебя.',
      ) +
      (after && demo.after.values.interception !== -1 ? demo.after.values.interception + '.' : '')
    $('lessonProof').textContent =
      (after
        ? tr('Replayed ticks |Пересчитано шагов ') +
          demo.report.replayed +
          ' · ' +
          tr('Both checksums |Обе суммы ')
        : tr('Unconfirmed checksum |Сумма прогноза ')) + idText(sample.hash)
    const own = demo.live
    $('realMove').hidden = !api.correction
    $('realMove').textContent = tr(
      own
        ? 'Return to the example|К примеру с перехватом'
        : 'See a correction from your race|Посмотреть откат в своей игре',
    )
    $('lessonSave').textContent = tr(
      own
        ? 'Save confirmed inputs|Сохранить подтверждённые ходы'
        : 'Save test recording|Сохранить проверку',
    )
    $('lessonSave').disabled = own && !api.recording()?.tick
    $('lessonHeading').textContent = tr(
      own ? 'Your last correction|Откат в твоей игре' : 'A late interception|Поздний перехват',
    )
    $('counterLabel').hidden = !!own
    $('response').hidden = own || !$('counter').checked
    if (own) {
      const r = demo.report
      $('lessonText').textContent =
        tr('Player |Игрок ') +
        (r.seat + 1) +
        tr(', tick |, шаг ') +
        r.rewind +
        '. ' +
        (after
          ? tr('Received input |Пришедшая команда — ') +
            action(r.actual) +
            tr('. Replayed ticks |. Пересчитано шагов ') +
            r.replayed
          : tr('Predicted input |Ожидаемая команда — ') + action(r.previous)) +
        '.'
      $('lessonProof').textContent =
        tr('Tick |Шаг ') +
        sample.tick +
        ' · ' +
        tr('Checksum |Контрольная сумма ') +
        idText(sample.hash)
    }
    $('studyRing').style.aspectRatio = own ? '1 / 1' : '390 / 320'
    $('studyRing').setAttribute(
      'aria-label',
      tr('Tick |Шаг ') + sample.tick + tr('. Score |. Счёт ') + line(sample),
    )
    scene.draw(sample, {
      lesson: !own,
      seat: own ? demo.seat : 0,
      ghost: after ? demo : null,
      fade: 0.65,
    })
  }
  function example() {
    $('response').hidden = !$('counter').checked
    $('responseTick').textContent = $('responseAt').value
    demo = interception(api.source, $('counter').checked ? +$('responseAt').value : 0)
    showLesson(true)
  }
  $('lesson').onclick = () => {
    open('lessonView')
    $('counter').checked = false
    $('responseAt').value = '14'
    example()
  }
  $('predicted').onclick = () => showLesson(false)
  $('corrected').onclick = () => showLesson(true)
  $('counter').onchange = example
  $('responseAt').oninput = example
  $('realMove').onclick = () => {
    scene.clear()
    if (demo?.live || !api.correction) example()
    else {
      demo = { ...api.correction, live: true }
      showLesson(true)
    }
  }
  $('lessonSave').onclick = () => packet(demo.live ? api.recording() : demo.record)
  $('lessonView').addEventListener('close', () => {
    if (!$('lessonView').open) {
      scene.clear()
      demo = null
    }
  })

  function seek(tick) {
    const s = view.seek(tick)
    replay.draw(s)
    $('cursor').value = String(tick)
    $('cursorText').textContent = tick + ' / ' + view.length
    $('reviewScore').textContent = line(s)
    $('replayRing').setAttribute('aria-label', tr('Score |Счёт ') + line(s))
    $('reviewProof').textContent = tr('State checksum |Контрольная сумма ') + idText(s.hash)
    $('single').disabled = tick === view.length
    $('raceFromHere').disabled = api.online || tick >= record.frames
  }
  function move(on) {
    cancelAnimationFrame(frame)
    playing = on
    $('playback').textContent = tr(playing ? 'Pause|Пауза' : 'Play|Играть')
    if (!on) return
    if (view.tick === view.length) seek(0)
    at = performance.now()
    started = view.tick
    frame = requestAnimationFrame(run)
  }
  function run(now) {
    if (!playing || !view || !$('review').open) return
    const t = Math.max(0, Math.floor(((now - at) * record.hz) / 1000))
    seek(Math.min(view.length, started + t))
    if (view.tick === view.length) move(false)
    else frame = requestAnimationFrame(run)
  }
  function inspect(raw) {
    const verified = readRace(api.source, raw)
    const next = new MatchReplay(api.source, verified.record)
    view?.dispose()
    view = next
    record = verified.record
    $('downloads').close()
    open('review')
    $('cursor').max = String(view.length)
    $('comparison').hidden = true
    move(false)
    seek(view.length)
  }
  $('cursor').oninput = () => {
    move(false)
    seek(+$('cursor').value)
  }
  $('single').onclick = () => {
    move(false)
    seek(Math.min(view.length, view.tick + 1))
  }
  $('playback').onclick = () => move(!playing)
  $('raceFromHere').onclick = () => {
    const match = Rollback.resume(api.source, record)
    const branch = match.recording(view.tick)
    match.dispose()
    $('review').close()
    api.practice(branch)
  }
  $('saveReview').onclick = () => packet(record)
  $('compareTape').onclick = () => $('otherTape').click()
  $('otherTape').onchange = async e => {
    const f = e.target.files[0]
    e.target.value = ''
    if (!f) return
    const reference = record
    move(false)
    const note = $('comparison')
    try {
      if (f.size > 64000) throw Error('size')
      const input = await f.text()
      if (reference !== record || !$('review').open) return
      const result = compareMatches(api.source, record, input)
      if (result.first) {
        const { tick, inputs, changed, fields } = result.first
        seek(tick)
        const effects = fields
          .slice(0, 4)
          .map(
            change =>
              change.field +
              (change.index === null ? '' : '[' + change.index + ']') +
              ' · ' +
              change.left +
              ' → ' +
              change.right,
          )
        note.textContent =
          tr('First different input on tick |Команды впервые различаются на шаге ') +
          tick +
          '.\n' +
          inputs
            .map(
              i =>
                tr('Player |Игрок ') +
                (i.seat + 1) +
                ' · ' +
                action(i.left) +
                ' → ' +
                action(i.right),
            )
            .join('\n') +
          tr('\nChanged values |\nИзменилось значений ') +
          changed +
          '.\n' +
          effects.join('\n')
      } else
        note.textContent =
          tr(
            result.identical
              ? 'Same commands and outcome.|Команды и результат совпадают.'
              : 'The shorter recording matches through tick |Более короткая запись совпадает до шага ',
          ) + (result.identical ? '' : result.equalThrough + '.')
    } catch {
      note.textContent = tr(
        'Select a verified recording with the same rules and player count.|Выбери проверенный повтор с теми же правилами и числом игроков.',
      )
    }
    note.hidden = false
    note.scrollIntoView({ block: 'nearest' })
  }
  $('review').addEventListener('close', () => {
    if ($('review').open) return
    move(false)
    view?.dispose()
    view = null
    record = null
    replay.clear()
  })
  $('watch').onclick = () => inspect(api.recording())
  $('files').onclick = () => {
    open('downloads')
    $('fileError').textContent = ''
    const current = api.recording()
    $('saveMatch').disabled = !current?.tick
    $('fileStatus').textContent = current?.tick
      ? tr('Recorded through tick |Записано до шага ') +
        current.tick +
        tr('. Predicted input is excluded.|. Прогнозы в файл не входят.')
      : tr(
          'Play a round or open a recording made with the same rules.|Начни игру или открой запись партии с теми же правилами.',
        )
  }
  $('saveMatch').onclick = () => packet(api.recording())
  $('openMatch').onclick = () => $('recordFile').click()
  $('recordFile').onchange = async e => {
    const f = e.target.files[0]
    e.target.value = ''
    if (!f) return
    try {
      if (f.size > 64000) throw Error('size')
      const text = await f.text()
      if ($('downloads').open) inspect(text)
    } catch (error) {
      $('fileError').textContent =
        error.code === 'game'
          ? tr(
              'This recording uses different rules. Open the matching game first.|Для этого повтора нужна игра с теми же правилами.',
            )
          : tr(
              'Recording check failed. Choose an unchanged Lantern Circuit JSON file up to 64 kB.|Повтор не прошёл проверку. Выбери неизменённый файл JSON до 64 кБ из этой игры.',
            )
    }
  }
  $('standalone').onclick = () => save('lantern.html', page(), 'text/html')
  $('saveSource').onclick = () => save('lantern.vey', api.source, 'text/plain')
  $('package').onclick = () => {
    const files = unzipSync(Uint8Array.from(atob(__LANTERN_PACKAGE__), c => c.charCodeAt(0)))
    files['index.html'] = strToU8(page())
    files['lantern.vey'] = strToU8(api.source)
    const recording = api.recording()
    if (recording?.tick) files['recording.json'] = strToU8(JSON.stringify(recording))
    save(
      'lantern-project.zip',
      zipSync(files, { level: 6, mtime: new Date(2025, 0, 1) }),
      'application/zip',
    )
  }
  $('source').onclick = () => {
    open('rulesEditor')
    $('sourceCode').value = api.source
    $('sourceNote').textContent = api.online
      ? tr('Leave the room before editing.|Для правки сначала выйди из комнаты.')
      : tr(
          'A successful change starts a new practice round. Save your old inputs first.|После успешной проверки начнётся новая тренировка. Сначала сохрани старую запись.',
        )
    $('sourceError').textContent = ''
    $('applySource').disabled = $('restoreSource').disabled = $('sourceCode').readOnly = api.online
  }
  $('restoreSource').onclick = () => {
    $('sourceCode').value = api.original
  }
  $('applySource').onclick = () => {
    try {
      api.replace($('sourceCode').value)
      $('rulesEditor').close()
    } catch (error) {
      const lines = $('sourceCode').value.split('\n').length
      const end = error.line > lines
      const at = end
        ? tr('Check braces near the end. |Проверь скобки в конце файла. ')
        : error.line
          ? tr('Line |Строка ') + error.line + '. '
          : ''
      const detail = error.message.startsWith('Expected a name')
        ? tr('Expected a name.|Нужно имя.')
        : error.message
      const label = $('sourceError')
      label.textContent = at + detail
      label.scrollIntoView({ block: 'nearest' })
    }
  }
  window.addEventListener('resize', () => {
    if ($('review').open && view) seek(view.tick)
    if ($('lessonView').open && demo)
      showLesson($('corrected').getAttribute('aria-pressed') === 'true')
  })
}
