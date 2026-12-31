import { games } from './games.mjs'
import { html, render } from './base.mjs'

const styles = `
.shelf{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:28px 24px;margin:36px 0 90px;padding:0;list-style:none}
.shelf a{display:block;color:inherit;text-decoration:none}
.shelf img{display:block;width:100%;height:auto;aspect-ratio:16/9;object-fit:cover;border-radius:14px;transition:transform .18s}
.shelf a:hover img,.shelf a:focus-visible img{transform:scale(1.02)}
.shelf h2{font-size:1.15rem;line-height:1.3;margin:14px 0 2px}
.shelf p{margin:0;opacity:.75}
.games h1{margin-top:56px}
@media(prefers-reduced-motion:reduce){.shelf img{transition:none}}`

/** The page above all games: /veyra/games/. */
export function gamesPage() {
  const card = game =>
    `<li><a href="${game.name}/index.html"><img src="covers/${game.name}.webp" alt="" width="640" height="360" loading="lazy"><h2>${html(game.title)}</h2><p>${html(game.line)}</p></a></li>`
  return render('games/index.html', {
    title: 'Games',
    description: 'Games written in Veyra. They run in the browser and keep your progress there.',
    active: 'Games',
    cls: 'games',
    styles,
    body: `<div class="frame"><h1>Games</h1><p>All of them run in the browser. Your progress stays on your device.</p><ul class="shelf">${games.map(card).join('')}</ul></div>`,
  })
}
