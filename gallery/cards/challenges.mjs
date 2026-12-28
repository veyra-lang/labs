import { recording } from '../recording.mjs'
import { compareCampaigns, courtBytes, courtProgram, readCampaign } from './record.mjs'
import source from './sim.vey'

const code = n => String(n).padStart(4, '0')
const today = () => (Math.floor(Date.now() / 86400000) % 1000) + 1

function panel(t) {
  return `
    <p class="courtIntro">${t('Один код задаёт карты, первый указ и ходы соперников. Добудь корону за меньшее число ходов. При ничьей решает здоровье.', 'Share a number to face the same cards, opening decree and enemy moves. Win the crown in fewer turns. More health breaks a tie.')}</p>
    <form id="writForm" novalidate>
      <label for="trialNumber">${t('Код от 1 до 1000', 'Number from 1 to 1000')}</label>
      <input id="trialNumber" inputmode="numeric" autocomplete="off" maxlength="4" aria-describedby="codeError">
      <button id="dealTrial" type="submit">${t('Начать испытание', 'Start challenge')}</button>
    </form>
    <p id="codeError" role="alert" hidden></p>
    <div class="writActions">
      <button id="today" type="button"></button>
      <button id="classic" type="button">${t('Сыграть в классику', 'Play classic')}</button>
    </div>
    <p class="smallPrint">${t('Новая партия заменит текущую. В классике раздача всегда одна и та же.', 'Starting over replaces this run. Classic keeps the original fixed deal.')}</p>
    <section id="yourRecord">
      <h3>${t('Твоя партия', 'Your run')}</h3>
      <output id="courtCurrent"></output>
      <p id="recordHelp">${t('Загрузи JSON для сравнения. Твоя партия не изменится.', 'Compare a JSON file without changing your own run.')}</p>
    </section>
    <section id="courtMatch" hidden>
      <h3>${t('Проверенная запись', 'Verified run')}</h3>
      <output id="courtOther"></output>
      <strong id="courtWinner"></strong>
      <p id="courtFirst"></p>
      <div class="writActions">
        <button id="playRival"></button>
        <button id="resumeRival">${t('Взять запись вместо моей', 'Use this run instead')}</button>
      </div>
    </section>`
}

export function challenges(app, game, cardNames, laws, refresh) {
  const { tr, get, bar, $ } = app
  let rival = null
  const tag = n => (n ? tr('Испытание №', 'Challenge ') + code(n) : tr('Классика', 'Classic'))
  const score = data =>
    tr('Ходов ', 'Turns ') + data.turns + tr(' · Здоровье ', ' · Health ') + data.hp
  const line = document.createElement('div')
  line.id = 'courtLine'
  line.innerHTML = '<strong></strong><small></small>'
  bar.append(line)
  const open = app.button(
    'challenges',
    () => tr('Испытания', 'Challenges'),
    () => desk.show(),
  )
  const desk = recording(app, {
    id: 'courtDesk',
    prefix: 'borrowed-crown',
    title: t => t('Испытания двора', 'Court challenges'),
    body: panel,
    limit: courtBytes,
    capture: () => game.capture(),
    load: text => {
      rival = readCampaign(app.vm, text)
    },
    proof: record => courtProgram(source, record),
    onOpen: preview,
  })
  const number = $('trialNumber')
  const issue = $('codeError')
  app.localize(() => {
    desk.find('[data-open]').textContent = tr('Сравнить JSON', 'Compare JSON')
    open.title = tr(
      'Начать испытание, сохранить или сравнить партию',
      'Start a challenge, save or compare a run',
    )
  })
  function summary({ trial, result }) {
    const status =
      result.outcome === 2
        ? tr('Корона', 'Crown')
        : result.outcome === -1
          ? tr('Изгнание', 'Exile')
          : tr('Аудиенция ', 'Audience ') + (result.act + 1)
    return tag(trial) + ' · ' + status + ' · ' + score(result)
  }
  function move(choice) {
    const [kind, i, value] = choice
    if (kind === 'seal') return laws[i] + ' · ' + gift(value)
    if (kind === 'finish') return tr('Конец хода', 'End turn')
    if (kind === 'edict') return tr('Указ · ', 'Decree · ') + laws[value]
    return cardNames[value]
  }
  function gift(n) {
    return n ? tr('+2 к урону', '+2 damage') : tr('+5 к пределу здоровья', '+5 maximum health')
  }
  function difference(index, left, right) {
    if (index < 0) return tr('Все решения совпали.', 'Every choice matched.')
    const step = tr('Первое отличие на шаге ', 'First difference on move ') + (index + 1) + '. '
    if (!left || !right)
      return (
        step +
        (left
          ? tr('Вторая запись закончилась раньше.', 'The other recording ends here.')
          : tr('В твоей партии пока нет такого шага.', 'Your run has not reached this step.'))
      )
    if (left[0] === 'seal' && right[0] === 'seal' && left[1] === right[1])
      return (
        step +
        tr('Вы выбрали один закон и разные дары. У тебя ', 'Same law, different gifts. You took ') +
        gift(left[2]) +
        tr(', у соперника ', '. The other player took ') +
        gift(right[2]) +
        '.'
      )
    return (
      step +
      tr('У тебя — ', 'Your choice was ') +
      move(left) +
      tr('. В записи — ', '. The saved choice was ') +
      move(right) +
      '.'
    )
  }
  function verdict({ rank }) {
    return rank === null
      ? tr(
          'Для сравнения нужно победить в обеих партиях.',
          'Both runs must win the crown to compare scores.',
        )
      : rank === 0
        ? tr('Ничья', 'Tie')
        : rank > 0
          ? tr('Твоя победа', 'You win')
          : tr('Победа соперника', 'The other run wins')
  }
  function preview() {
    update()
    const trial = get('trial')
    number.value = String(trial || 1)
    $('today').textContent = tr('Код дня · ', 'Today · ') + code(today())
    issue.hidden = true
    const current = { trial, result: game.result(), commands: game.commands }
    $('courtCurrent').textContent = summary(current)
    $('courtMatch').hidden = !rival
    desk.find('[data-save]').disabled = desk.find('[data-proof]').disabled = !!game.overflow
    if (!rival) return
    $('courtOther').textContent = summary(rival)
    $('playRival').textContent = rival.trial
      ? tr('Сыграть №', 'Play ') + code(rival.trial)
      : tr('Сыграть в классику', 'Play classic')
    const match = compareCampaigns(current, rival)
    $('courtWinner').textContent = match
      ? verdict(match)
      : tr('Номера разные. Сыграй ту же раздачу.', 'Different deals. Try the same one to compare.')
    const first = $('courtFirst')
    first.hidden = !match || !!game.overflow
    if (match && !game.overflow) {
      const index = match.first
      first.textContent = difference(index, current.commands[index], rival.commands[index])
    }
  }
  function update() {
    const n = get('trial')
    line.firstChild.textContent = tag(n)
    const note = line.lastChild
    const paired = rival && rival.trial === n && rival.result.outcome === 2
    if (game.overflow) note.textContent = tr('Запись переполнена', 'Recording full')
    else if (get('outcome') === 2) {
      note.textContent = paired
        ? verdict(
            compareCampaigns({ trial: n, result: game.result(), commands: game.commands }, rival),
          )
        : score(game.result())
    } else if (paired) note.textContent = tr('Цель · ', 'Goal · ') + score(rival.result)
    else
      note.textContent = n
        ? tr('Ход ', 'Turn ') + (get('turns') + (get('outcome') === 0 ? 1 : 0))
        : tr('Победи трёх соперников', 'Defeat three opponents')
  }
  function start(n) {
    game.start(n)
    desk.dialog.close()
    refresh()
  }
  $('writForm').onsubmit = event => {
    event.preventDefault()
    const text = number.value.trim()
    if (!/^[0-9]{1,4}$/.test(text) || Number(text) < 1 || Number(text) > 1000) {
      issue.hidden = false
      issue.textContent = tr(
        'Нужен целый номер от 1 до 1000.',
        'Enter a whole number from 1 to 1000.',
      )
      number.focus()
      number.select()
      return
    }
    start(Number(text))
  }
  $('today').onclick = () => {
    issue.hidden = true
    number.value = String(today())
    number.focus()
    number.select()
  }
  $('classic').onclick = () => start(0)
  $('playRival').onclick = () => start(rival.trial)
  $('resumeRival').onclick = () => {
    game.restore(JSON.stringify(rival))
    rival = null
    desk.dialog.close()
    refresh()
  }
  return { update }
}
