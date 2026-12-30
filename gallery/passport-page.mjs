// The passport for a page with its own shell. The build adds this script next
// to the game. A downloaded project leaves it out and plays the same way.
import { passport, dailySeed } from './passport.mjs'
import { games } from './passport-book.mjs'
import { mountPassport } from './passport-view.mjs'
import { tones } from './tones.mjs'

const id = document.documentElement.dataset.game
const host = document.createElement('div')
host.id = 'passDock'
host.setAttribute('aria-label', 'Passport')
document.body.append(host)
mountPassport({ host, game: id, base: '../', modes: false })
globalThis.veyraPassport = {
  report: (event, detail) => passport.report(id, event, detail),
  // A page that is being played hides the button.
  show: on => (host.hidden = !on),
  tones,
  // A daily run of the page's own mode uses the shared date.
  day: () => passport.day,
  seed: day => dailySeed(id, day),
  game: games[id],
}
