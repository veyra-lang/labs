import fs from 'node:fs'
import path from 'node:path'
import { integrity } from './integrity.mjs'
import { Resvg } from '@resvg/resvg-js'
import { VERSION } from '../version.mjs'

const licence = fs.readFileSync(new URL('../LICENSE', import.meta.resolve('uqr')), 'utf8')
export const head = `<!-- uqr
${licence}-->
<link rel="manifest" href="./manifest.webmanifest">
<link rel="apple-touch-icon" href="./pack/rover-180.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="mobile-web-app-capable" content="yes">`

/** Everything is relative to the game. A release can live in any subdirectory. */
export function app(out) {
  const logo = fs.readFileSync(new URL('./rover.svg', import.meta.url))
  const icons = [180, 192, 512].map(width => {
    const src = `pack/rover-${width}.png`
    const png = new Resvg(logo, { fitTo: { mode: 'width', value: width } }).render().asPng()
    fs.writeFileSync(path.join(out, src), png)
    return { src, sizes: `${width}x${width}`, type: 'image/png' }
  })
  fs.writeFileSync(
    path.join(out, 'manifest.webmanifest'),
    JSON.stringify({
      id: './',
      name: 'Rover Rally',
      short_name: 'Rover Rally',
      start_url: './',
      scope: './',
      display: 'standalone',
      orientation: 'any',
      background_color: '#131412',
      theme_color: '#131412',
      categories: ['games'],
      icons,
    }),
  )
  fs.copyFileSync(new URL('./worker.js', import.meta.url), path.join(out, 'rover-sw.js'))
  const assets = ['index.html', 'manifest.webmanifest', 'rally.wasm']
  for (const dir of ['pack', 'assets/road', 'assets/pit', 'assets/scout', 'assets/audio']) {
    for (const name of fs.readdirSync(path.join(out, dir)).sort()) {
      if (
        /^[\w.-]+\.(?:png|webp|jpg|js|wasm|wav|mp3)$/.test(name) ||
        (dir === 'pack' && /^i18n-[a-zA-Z-]+\.json$/.test(name))
      )
        assets.push(dir + '/' + name)
    }
  }
  let bytes = 0
  const files = assets.map(name => {
    const data = fs.readFileSync(path.join(out, name))
    bytes += data.length
    return [name, integrity(data)]
  })
  fs.writeFileSync(
    path.join(out, 'offline.json'),
    JSON.stringify({ version: VERSION, bytes, files }),
  )
}
