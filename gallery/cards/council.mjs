// Display choices from the same rules that resolve combat. Cancelling the
// book spends neither a card nor an action and leaves history untouched.
export function council(app, laws, details, commit) {
  const { extra, e, get, $ } = app
  const book = document.createElement('dialog')
  book.id = 'council'
  book.setAttribute('aria-labelledby', 'lawHeading')
  book.innerHTML = `
    <div class="lawTop"><h2 id="lawHeading"></h2><button id="leaveBook" aria-label="Close">×</button></div>
    <p id="lawIntro"></p>
    <div id="codex"></div>
    <div id="gifts" aria-live="polite" hidden><span>Court gift</span><button id="gift0"></button><button id="gift1"></button></div>
  `

  extra.append(book)
  const symbols = [
    'M5 11H27 M16 4V28 M8 22H24',
    'M6 4H26L24 12Q23 19 16 19Q9 19 8 12Z M16 20V28M10 28H22M4 28L28 4',
    'M16 3L28 7V14Q26 24 16 29Q6 24 4 14V7ZM17 4L11 14H20L14 27',
    'M4 4L8 5L25 22L22 25L5 8ZM17 25L25 17M25 25L29 29M28 4L24 5L18 11M5 27L13 19M6 18L13 25',
  ]
  let source = -1,
    phase = 'read',
    chosen = 0
  const choices = symbols.map((path, i) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.id = 'law-' + i
    b.innerHTML =
      '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="' +
      path +
      '"/></svg><span><b></b><small></small></span><i></i>'

    b.querySelector('b').textContent = i ? laws[i] : 'Repeal edict'
    b.querySelector('small').textContent = i ? details[i] : 'Sealed laws remain binding.'

    b.onclick = () => {
      if (phase === 'edict') {
        book.close()
        commit('edict', source, i)
      } else if (phase === 'seal') {
        chosen = i
        refresh()
      }
    }
    $('codex').append(b)
    return b
  })
  function gift(g) {
    if (phase !== 'seal' || !chosen) return
    book.close()
    commit('seal', chosen, g)
  }
  $('gift0').onclick = () => gift(0)
  $('gift1').onclick = () => gift(1)
  $('leaveBook').onclick = () => book.close()
  window.addEventListener(
    'keydown',
    ev => {
      if (book.open) ev.stopImmediatePropagation()
    },
    true,
  )
  function refresh() {
    for (const [i, b] of choices.entries()) {
      const sealed = e.inherited(i)
      b.hidden = i === 0 && (phase !== 'edict' || get('edict') === 0)
      b.disabled = phase === 'read' || (phase === 'edict' ? !e.available(i) : !!sealed)
      b.setAttribute(
        'aria-pressed',
        String(phase === 'seal' ? i === chosen && i > 0 : i === get('edict')),
      )
      b.querySelector('i').textContent = sealed
        ? 'Sealed'
        : phase === 'seal' && chosen === i
          ? 'Selected'
          : i === get('edict')
            ? 'In force'
            : ''
    }
    $('gifts').hidden = phase !== 'seal'
    if (phase !== 'seal') return
    for (const g of [0, 1]) {
      const button = $('gift' + g)
      button.disabled = !chosen
      const amount = chosen ? e.reward(chosen, g) : 0
      const health = amount ? ' and +' + amount + ' health' : ' without healing'
      button.textContent = (g ? '+2 damage' : '+5 capacity') + (chosen ? health : '')
      if (chosen && get('rivalry')) {
        const law = e.citation(chosen, g)
        const hit = e.forecast(chosen, g)
        const warning = document.createElement('small')
        warning.className = 'openingAttack'
        const effect = [
          '',
          'Unhealed wounds add damage.',
          'Ignores your guard.',
          'Each hit you land adds 2 to theirs.',
        ][law]
        const lethal = hit >= get('hp') + amount
        warning.textContent =
          laws[law] + ' · ' + hit + ' damage. ' + effect + (lethal ? ' Lethal.' : '')
        warning.classList.toggle('lethal', lethal)
        button.append(warning)
      }
    }
  }
  function show(next, index = -1) {
    if (book.open) return
    phase = next
    source = index
    chosen = 0
    const [heading, intro] =
      next === 'seal'
        ? [
            'A law to inherit',
            'Seal a law for both sides until the end of the campaign. Then choose a gift.',
          ]
        : next === 'edict'
          ? ['Issue an edict', 'It binds both sides until replaced or the audience ends.']
          : ['Laws of the court', 'Sealed laws and the current edict apply together.']
    $('lawHeading').textContent = heading
    $('lawIntro').textContent =
      next === 'seal' && get('rivalry')
        ? get('remembered') || get('charter')
          ? 'Your rival can cite a law you used or sealed. Each gift shows their opening hit. An appeal costs one action and cancels that hit.'
          : 'Your first seal gives the next rival a claim. Each gift shows their opening hit. One action cancels it.'
        : intro
    refresh()
    book.showModal()
  }
  return {
    show,
    close() {
      if (book.open) book.close()
    },
  }
}
