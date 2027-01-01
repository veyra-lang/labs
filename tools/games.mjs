// Puts every game at its one address, <site>/games/<name>/, in a folder that is ready to publish:
//
//   node tools/games.mjs --site=<pages of veyra-lang/veyra> [--engine=<pages of veyra-lang/engine>]
//
// The old addresses become redirects that keep the options and the invitation in the link. Saved
// progress belongs to the host, so it stays. Run it after each build of either site, before
// publishing. A second run without a new build changes nothing.
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, posix, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { games, home } from '../web/site/games.mjs'
import { gamesPage } from '../web/site/games-page.mjs'

const roots = {
  veyra: 'https://veyra-lang.github.io/veyra/',
  engine: 'https://veyra-lang.github.io/engine/',
}
const moved = 'data-moved'
const hash = text => "'sha256-" + createHash('sha256').update(text).digest('base64') + "'"
const scripts = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g

/** Change a page and renew the fingerprints of its inline scripts in the security policy. */
function edit(html, change) {
  const before = [...html.matchAll(scripts)].map(m => hash(m[1]))
  let out = change(html)
  const after = [...out.matchAll(scripts)].map(m => hash(m[1]))
  if (before.length !== after.length) throw Error('A page may not gain or lose scripts here')
  before.forEach((old, i) => {
    if (old !== after[i]) out = out.replaceAll(old, after[i])
  })
  return out
}

/** The address opens the campaign unless the link says something else or a guide embeds the game. */
const opening =
  "if(top===self&&!location.search&&!location.hash)try{history.replaceState(null,'','?campaign=1')}catch{}"
function withCampaign(html) {
  if (html.includes(opening)) return html
  const out = edit(html, text =>
    text.replaceAll(
      /\.searchParams\.delete\((["'`])campaign\1\)/g,
      '.searchParams.set("campaign","0")',
    ),
  )
  const policy = out.match(/script-src 'self'/)
  if (!policy) throw Error('No security policy to extend')
  return out
    .replace("script-src 'self'", "script-src 'self' " + hash(opening))
    .replace(
      /<meta charset="?utf-8"?[^>]*>(\s*<meta http-equiv="Content-Security-Policy"[^>]*>)?/i,
      all => {
        return all + '<script>' + opening + '</script>'
      },
    )
}

function redirect(game) {
  const to = home + game.name + '/'
  const go = `const to=${JSON.stringify(to)};location.replace(to+location.search+location.hash)`
  return `<!doctype html><html lang="en" ${moved}><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src ${hash(go)}; base-uri 'none'; form-action 'none'"><title>${game.title.replace('&', '&amp;')}</title><link rel="canonical" href="${to}"><meta name="robots" content="noindex"><script>${go}</script><noscript><meta http-equiv="refresh" content="0;url=${to}"></noscript></head><body><a href="${to}">${game.title.replace('&', '&amp;')} has moved here</a></body></html>\n`
}

/** Rewrite the links of one file that stood at `before` and stands at `now` (paths in the site). */
function relink(text, site, before, now) {
  const root = roots[site]
  const targets = games.map(game => ({ game, root: roots[game.site], from: game.from }))
  const place = absolute => {
    for (const { game, root, from } of targets) {
      const old = root + from
      if (absolute !== old && !absolute.startsWith(old + '/')) continue
      const rest = absolute.slice(old.length + 1)
      const page = rest === '' || rest === 'index.html'
      return { url: home + game.name + '/' + (page ? '' : rest), page, game }
    }
  }
  const query = (found, tail) => {
    if (!found.page || !found.game.campaign) return tail
    if (tail === '?campaign=1') return ''
    return tail === '' && found.game.bare ? found.game.bare : tail
  }
  // Whole addresses.
  text = text.replace(
    /https:\/\/veyra-lang\.github\.io\/(?:veyra|engine)\/([A-Za-z0-9_./-]*)(\?campaign=1(?![&\w]))?/g,
    (all, path, tail = '') => {
      const found = place(all.slice(0, all.length - tail.length))
      return found ? found.url + query(found, tail) : all
    },
  )
  // Addresses that start at the file itself.
  const from = posix.dirname(before)
  const to = posix.dirname(now)
  return text.replace(
    /(\b(?:href|src|poster|action)=["']|["'`(])((?:\.\.?\/)[A-Za-z0-9_./-]*|(?:d\/[a-z]+|play|arcade|powder|rover)\/(?:index\.html)?)(\?campaign=1(?![&\w]))?(?=["'`)?#])/g,
    (all, open, path, tail = '') => {
      const attribute = /=["']$/.test(open)
      if (!attribute && !path.startsWith('.')) return all
      const target = posix.normalize(posix.join(from, path))
      if (target.startsWith('..')) return all
      const found = place(root + (target === '.' ? '' : target))
      if (!found && from === to) return all
      let next = target
      if (found) {
        if (site !== 'veyra') return open + found.url + query(found, tail)
        next = found.url.slice(root.length) + (found.page ? 'index.html' : '')
        tail = query(found, tail)
      }
      let out = posix.relative(to, next) || '.'
      if (!out.startsWith('.')) out = (attribute ? '' : './') + out
      if (path.endsWith('/') && !out.endsWith('/') && !out.endsWith('.html')) out += '/'
      return open + out + tail
    },
  )
}

const kinds = /\.(html|js|mjs|json|txt|xml|md|css)$/
const list = folder =>
  readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile() && kinds.test(entry.name))
    .map(entry => relative(folder, join(entry.parentPath, entry.name)).split(sep).join('/'))
    .filter(path => !path.startsWith('.git/'))

// A compiler or documentation release can update its links while keeping
// the independently deployed games, their saves and their assets intact.
export function linkPublishedGames(site) {
  const map = join(site, 'sitemap.xml')
  let xml = readFileSync(map, 'utf8')
  for (const game of games) {
    if (game.site !== 'veyra') continue
    const route = game.from + '/index.html'
    const path = join(site, route)
    if (game.from === 'rover' && !existsSync(path)) continue
    if (!existsSync(path)) throw Error('Missing original game route ' + route)
    writeFileSync(path, redirect(game))
    xml = xml.replace('<url><loc>' + roots.veyra + game.from + '/</loc></url>\n', '')
  }
  for (const url of [home, ...games.map(game => home + game.name + '/')])
    if (!xml.includes('<loc>' + url + '</loc>'))
      xml = xml.replace('</urlset>', '<url><loc>' + url + '</loc></url>\n</urlset>')
  writeFileSync(map, xml)
}

export function placeGames({ site, engine, covers }) {
  const folders = { veyra: site, engine }
  const origin = new Map()
  const fresh = []
  for (const game of games) {
    const folder = folders[game.site]
    if (!folder) continue
    const old = join(folder, game.from)
    const page = join(old, 'index.html')
    if (!existsSync(page)) throw Error('Missing page of ' + game.title + ': ' + page)
    if (readFileSync(page, 'utf8').includes(moved)) continue
    const now = join(site, 'games', game.name)
    mkdirSync(now, { recursive: true })
    cpSync(old, now, { recursive: true })
    for (const path of list(now))
      origin.set('games/' + game.name + '/' + path, {
        site: game.site,
        path: game.from + '/' + path,
      })
    // Other files stay at the old address too: open pages and old download links still ask for them.
    writeFileSync(page, redirect(game))
    fresh.push(game)
  }
  let links = 0
  for (const [name, folder] of Object.entries(folders)) {
    if (!folder) continue
    for (const path of list(folder)) {
      const file = join(folder, path)
      const text = readFileSync(file, 'utf8')
      if (text.includes(moved)) continue
      const was = origin.get(path) ?? { site: name, path }
      const change = value => relink(value, was.site, was.path, path)
      const out = path.endsWith('.html') ? edit(text, change) : change(text)
      if (out === text) continue
      writeFileSync(file, out)
      links++
    }
  }
  for (const game of fresh)
    if (game.campaign) {
      const page = join(site, 'games', game.name, 'index.html')
      writeFileSync(page, withCampaign(readFileSync(page, 'utf8')))
    }
  if (covers) {
    mkdirSync(join(site, 'games/covers'), { recursive: true })
    for (const game of games)
      cpSync(
        join(covers, game.from.split('/').at(-1) + '.webp'),
        join(site, 'games/covers', game.name + '.webp'),
      )
  }
  writeFileSync(join(site, 'games/index.html'), gamesPage())
  const map = join(site, 'sitemap.xml')
  if (existsSync(map)) {
    let text = readFileSync(map, 'utf8')
    for (const url of [home, ...games.map(game => home + game.name + '/')])
      if (!text.includes('<loc>' + url + '</loc>'))
        text = text.replace('</urlset>', '<url><loc>' + url + '</loc></url>\n</urlset>')
    writeFileSync(map, text)
  }
  return { fresh: fresh.map(game => game.name), links }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const options = Object.fromEntries(
    process.argv.slice(2).map(word => word.replace(/^--/, '').split(/=(.*)/s).slice(0, 2)),
  )
  if (!options.site) throw Error('Name the folder of the site: --site=…')
  const { fresh, links } = placeGames(options)
  console.log('Placed', fresh.length, 'games, changed the links of', links, 'files')
}
