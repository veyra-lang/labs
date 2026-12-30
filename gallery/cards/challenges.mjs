import { recording } from '../recording.mjs'
import { compareCampaigns, isRival, courtBytes, courtProgram, readCampaign } from './record.mjs'
import source from './sim.vey'

const code = n => String(n).padStart(4, '0')
const today = () => (Math.floor(Date.now() / 86400000) % 1000) + 1

function panel() {
  return `
    <p class="courtIntro">Share a number to face the same cards, opening decree and enemy moves. Win the crown in fewer turns. More health breaks a tie.</p>
    <form id="writForm" novalidate>
      <label for="trialNumber">Number from 1 to 1000</label>
      <input id="trialNumber" inputmode="numeric" autocomplete="off" maxlength="4" aria-describedby="codeError">
      <button id="dealTrial" type="submit">Start challenge</button>
    </form>
    <p id="codeError" role="alert" hidden></p>
    <div class="writActions">
      <button id="today" type="button"></button>
      <button id="classic" type="button">Play classic</button>
    </div>
    <div class="rivalryCard">
      <button id="newRivalCourt" type="button">Play Rival court</button>
      <p>Your rivals turn past decrees against you. Appeal an opening strike or keep all three actions and take the risk.</p>
    </div>
    <p class="smallPrint">Starting over replaces this run. Classic keeps the original fixed deal.</p>
    <section id="yourRecord">
      <h3>Your run</h3>
      <output id="courtCurrent"></output>
      <p id="recordHelp">Compare a JSON file without changing your own run.</p>
    </section>
    <section id="courtMatch" hidden>
      <h3>Verified run</h3>
      <output id="courtOther"></output>
      <strong id="courtWinner"></strong>
      <p id="courtFirst"></p>
      <div class="writActions">
        <button id="playRival"></button>
        <button id="resumeRival">Use this run instead</button>
      </div>
    </section>`
}

export function challenges(app, game, cardNames, laws, refresh, commit) {
  const { get, bar, $ } = app
  let rival = null
  const tag = n => (n ? 'Challenge ' + code(n) : 'Classic')
  const score = data => 'Turns ' + data.turns + ' · Health ' + data.hp
  const line = document.createElement('div')
  line.id = 'courtLine'
  line.setAttribute('role', 'status')
  line.innerHTML = '<strong></strong><small></small>'
  bar.append(line)
  const duel = app.button('rivalCourt', 'Rival court', () => start(0, true))
  duel.title = 'Face opponents who remember your decrees'
  const appeal = app.button('appeal', 'Appeal · 1', () => {
    if (app.e.canAppeal()) commit('appeal')
  })
  appeal.title = 'Spend one action to cancel the opening attack. Sealed laws stay in force.'
  const open = app.button('challenges', 'Challenges', () => desk.show())
  const desk = recording(app, {
    id: 'courtDesk',
    prefix: 'borrowed-crown',
    title: 'Court challenges',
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

  desk.find('[data-open]').textContent = 'Compare JSON'
  open.title = 'Start a challenge, save or compare a run'

  function summary({ trial, result }) {
    const status =
      result.outcome === 2
        ? 'Crown'
        : result.outcome === -1
          ? 'Exile'
          : 'Audience ' + (result.act + 1)
    return (
      (isRival({ result }) ? 'Rival court' : tag(trial)) + ' · ' + status + ' · ' + score(result)
    )
  }
  function move(choice) {
    const [kind, i, value] = choice
    if (kind === 'seal') return laws[i] + ' · ' + gift(value)
    if (kind === 'finish') return 'End turn'
    if (kind === 'appeal') return 'Appeal'
    if (kind === 'edict') return 'Decree · ' + laws[value]
    return cardNames[value]
  }
  function gift(n) {
    return n ? '+2 damage' : '+5 maximum health'
  }
  function difference(index, left, right) {
    if (index < 0) return 'Every choice matched.'
    const step = 'First difference on move ' + (index + 1) + '. '
    if (!left || !right)
      return (
        step + (left ? 'The other recording ends here.' : 'Your run has not reached this step.')
      )
    if (left[0] === 'seal' && right[0] === 'seal' && left[1] === right[1])
      return (
        step +
        'Same law, different gifts. You took ' +
        gift(left[2]) +
        '. The other player took ' +
        gift(right[2]) +
        '.'
      )
    return step + 'Your choice was ' + move(left) + '. The saved choice was ' + move(right) + '.'
  }
  function verdict({ rank }) {
    return rank === null
      ? 'Both runs must win the crown to compare scores.'
      : rank === 0
        ? 'Tie'
        : rank > 0
          ? 'You win'
          : 'The other run wins'
  }
  function preview() {
    update()
    const trial = get('trial')
    number.value = String(trial || 1)
    $('today').textContent = 'Today · ' + code(today())
    issue.hidden = true
    const current = { trial, result: game.result(), commands: game.commands }
    $('courtCurrent').textContent = summary(current)
    $('courtMatch').hidden = !rival
    desk.find('[data-save]').disabled = desk.find('[data-proof]').disabled = !!game.overflow
    if (!rival) return
    $('courtOther').textContent = summary(rival)
    $('playRival').textContent = isRival(rival)
      ? 'Play Rival court'
      : rival.trial
        ? 'Play ' + code(rival.trial)
        : 'Play classic'
    const match = compareCampaigns(current, rival)
    $('courtWinner').textContent = match
      ? verdict(match)
      : 'Different deals. Try the same one to compare.'
    const first = $('courtFirst')
    first.hidden = !match || !!game.overflow
    if (match && !game.overflow) {
      const index = match.first
      first.textContent = difference(index, current.commands[index], rival.commands[index])
    }
  }
  function update() {
    const n = get('trial')
    const rivals = !!get('rivalry')
    const law = get('precedent')
    const opening = rivals && law && !get('outcome')
    duel.hidden = rivals || !!n || game.commands.length > 0
    appeal.hidden = !opening
    appeal.disabled = !app.e.canAppeal()
    appeal.textContent = get('appealed') ? 'Appealed' : 'Appeal · 1'
    line.classList.toggle('threat', !!opening && !get('skipped'))
    line.firstChild.textContent = opening ? laws[law] : rivals ? 'Rival court' : tag(n)
    const note = line.lastChild
    const paired =
      rival && rival.trial === n && rival.result.outcome === 2 && isRival(rival) === rivals
    if (opening) {
      note.textContent = get('skipped')
        ? 'Attack cancelled'
        : ['', 'Wounds add damage', 'Pierces guard', 'Their hit +2 per strike'][law]
      return
    }
    if (game.overflow) note.textContent = 'Recording full'
    else if (get('outcome') === 2) {
      note.textContent = paired
        ? verdict(
            compareCampaigns({ trial: n, result: game.result(), commands: game.commands }, rival),
          )
        : score(game.result())
    } else if (paired) note.textContent = 'Goal · ' + score(rival.result)
    else if (rivals)
      note.textContent =
        get('act') === 0 ? 'Your decrees will be remembered' : 'Turn ' + get('roundNo')
    else
      note.textContent = n
        ? 'Turn ' + (get('turns') + (get('outcome') === 0 ? 1 : 0))
        : 'Defeat three opponents'
  }
  function start(n, rivals = false) {
    game.start(n, rivals)
    desk.dialog.close()
    refresh()
  }
  $('writForm').onsubmit = event => {
    event.preventDefault()
    const text = number.value.trim()
    if (!/^[0-9]{1,4}$/.test(text) || Number(text) < 1 || Number(text) > 1000) {
      issue.hidden = false
      issue.textContent = 'Enter a whole number from 1 to 1000.'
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
  $('newRivalCourt').onclick = () => start(0, true)
  $('playRival').onclick = () => start(rival.trial, isRival(rival))
  $('resumeRival').onclick = () => {
    game.restore(JSON.stringify(rival))
    rival = null
    desk.dialog.close()
    refresh()
  }
  return { update }
}
