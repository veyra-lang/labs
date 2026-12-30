// A rehearsal in a second copy of the scene. The director walks the shortest
// cues with no pause for thought and reports how much film the scene needs.
// `print` hears about every better run while its last frame is still up.
export function rehearse({ exports: e, arrays: a }, open, print) {
  const get = key => e[key].value,
    over = () => get('won') || get('failed')
  let film = 0
  const roll = n => {
    for (let i = 0; i < n && !over(); i++) e.step(0, 0)
  }
  function go(x, y, there) {
    e.walk(x, y)
    const take = get('take')
    for (let i = 0; i < 720 && !over() && get('take') === take && get('moving'); i++) {
      e.step(0, 0)
      if (there?.()) break
    }
  }
  function hold(done) {
    for (let i = 0; i < 720 && !over() && !done(); i++) {
      if (!get('recording')) e.waitHere()
      e.step(0, 0)
    }
  }
  const ticket = () => {
    if (e.needPass()) go(get('permitX'), get('permitY'), () => !e.needPass())
  }
  function cut() {
    const take = get('take'),
      tick = get('tick')
    e.cut()
    if (get('take') === take) return false
    film += tick
    return true
  }
  function pause(n) {
    if (!n) return
    e.waitHere()
    roll(n)
  }
  function crew(gap) {
    if (e.night()) {
      for (let i = 0; i < e.suggested(); i++) {
        if (i) pause(gap)
        const pad = e.nextBell(),
          had = get('stepCount')
        go(a['brass.x'][pad], a['brass.y'][pad], () => get('stepCount') > had)
      }
      ticket()
      return cut()
    }
    for (let i = 0; i < get('gates'); i++) {
      ticket()
      go(a['plate.x'][i], a['plate.y'][i], () => e.canSplice())
      if (!cut()) return false
    }
    return true
  }
  function courier(delay) {
    pause(delay)
    ticket()
    go(get('meetX'), get('meetY'), () => get('meeting') >= 0)
    if (get('meeting') < 0) return false
    hold(() => get('tick') > get('departing'))
    go(53, 196, () => get('returned'))
    return !!get('returned') && cut()
  }
  function last(delay) {
    pause(delay)
    const back = e.backPass()
    if (!back) ticket()
    go(get('lootX'), get('lootY'), () => get('owner') >= 0)
    if (over()) return !!get('won')
    if (back) ticket()
    if (e.handoff()) {
      go(get('meetX'), get('meetY'), () => get('exchange') >= 0)
      hold(() => false)
    } else if (get('stage') === 5) go(53, 196)
    return !!get('won')
  }
  const backTo = take => {
    for (let i = 0; i < 12 && !get('won') && (get('take') > take || get('tick')); i++) e.undo()
  }
  open()
  const night = e.night(),
    delays = night ? [0, 20, 40, 60, 80, 100, 130, 160, 200, 240, 280] : [0]
  let best = 0
  for (const gap of night ? [0, 20, 45, 70, 100] : [0]) {
    open()
    film = 0
    if (!crew(gap)) continue
    const crewTake = get('take'),
      crewFilm = film
    if (e.handoff()) {
      const ok = delays.some(delay => {
        film = crewFilm
        backTo(crewTake)
        return courier(delay)
      })
      if (!ok) continue
    }
    const lastTake = get('take'),
      lastFilm = film
    for (const delay of delays) {
      film = lastFilm
      backTo(lastTake)
      if (!last(delay)) continue
      const total = film + get('tick')
      if (!best || total < best) {
        best = total
        print?.()
      }
      break
    }
  }
  return best
}
