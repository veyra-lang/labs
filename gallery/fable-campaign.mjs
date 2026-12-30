// The menu owns navigation and local medals. Every objective, win and
// timeout is decided by the game. Existing save and recording keys stay put.
import { passport } from './passport.mjs'
import { tones } from './tones.mjs'
const storageKey = id => 'veyra.fable.' + id + '.1'
export function restoreProgress(id, store) {
  const fresh = () => ({ version: 1, next: 1, stars: Array(50).fill(0) })
  try {
    const b = JSON.parse(store.getItem(storageKey(id)))
    if (
      b?.version === 1 &&
      Number.isInteger(b.next) &&
      b.next >= 1 &&
      b.next <= 50 &&
      Array.isArray(b.stars) &&
      b.stars.length === 50 &&
      b.stars.every(k => Number.isInteger(k) && k >= 0 && k <= 3)
    )
      return { version: 1, next: b.next, stars: b.stars }
  } catch {}
  return fresh()
}
export function keepProgress(id, progress, store) {
  try {
    const previous = restoreProgress(id, store)
    for (let i = 0; i < 50; i++) progress.stars[i] = Math.max(progress.stars[i], previous.stars[i])
    store.setItem(storageKey(id), JSON.stringify(progress))
    return true
  } catch {
    return false
  }
}

function storage() {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

const styles = `
header.fableNav{gap:clamp(5px,1.34vw,17px)}
.fableNav #campaignOpen{
 color:var(--ticket);
 border:1px solid color-mix(in srgb,var(--ticket), transparent 49%);
 border-radius:4px;
 background:color-mix(in srgb,var(--ticket) 9%,transparent);
 min-height:34px;
 padding:0 12px;
 font:800 13px/1 Manrope,sans-serif;
 font-variant-numeric:tabular-nums;
 flex:none;
}
.fableNav #campaignOpen::before{content:'✦';font-size:15px}
.fableNav #campaignOpen:hover{background:#282830}
.fableNav #campaignOpen:focus-visible,#chapterBook :focus-visible{outline:2px solid currentColor;outline-offset:3px}
.fableNav #brand{min-width:0}
.fableNav #brand strong{flex:none}
.fableNav #genre{overflow:hidden;text-overflow:ellipsis}
body.inFable .fableNav #genre{color:var(--ticket);opacity:1}
body.inFable .fableNav #brand{flex:1}
#chapterBook{
 position:fixed;inset:0;
 margin:auto;
 width:min(685px,94vw);
 max-height:93dvh;max-width:96vw;
 padding:0;
 border:1px solid #fff4;
 border-radius:16px;
 box-shadow:0 18px 78px #0007;
 background:var(--ink);
 color:#fff9e9;
 font:600 15px/1.36 Manrope,sans-serif;
 touch-action:pan-y;
 text-align:left;
 overflow:auto
}
#chapterBook::backdrop{background:rgba(6,7,13,.67);backdrop-filter:blur(4px)}
#chapterBook button{
 color:inherit;background:#ffffff09;
 border-radius:7px;
 border:1px solid #fff3;
 font:800 14px/1.1 Manrope,sans-serif;
 text-align:center;
 padding:8px 13px;
 min-width:0;
 min-height:42px;
 white-space:normal;
}
#chapterBook button:hover{border-color:var(--ticket);background:color-mix(in srgb, var(--ticket) 14%,transparent)}
#chapterBook .folio{padding:21px 24px 23px}
#chapterBook .folioTop,#chapterBook .folioLine,#chapterBook .folioFoot,#chapterBook .folioHead{display:flex;align-items:center;gap:12px}
#chapterBook .folioTop{justify-content:space-between;margin-bottom:15px}
#chapterBook .edition{font:500 13px/1.3 Plex,monospace;text-transform:uppercase;letter-spacing:.04em}
#chapterBook .folioTop .edition{color:var(--ticket)}
#chapterBook .folioProgress{display:block;color:#fffbefbf;font-size:12px;margin-top:3px}
#chapterBook .folioHead{
 position:relative;isolation:isolate;
 min-height:123px;
 padding:19px 24px;
 border-radius:10px;
 background:linear-gradient(112deg,var(--wash),color-mix(in srgb,var(--ink) 72%,var(--ticket)));
 overflow:hidden;
}
#chapterBook .folioHead .chapterInk{width:min(77%,440px);position:relative;z-index:1}
#chapterBook .folioHead svg{position:absolute;height:106%;width:26%;right:0;top:-3%;color:var(--ticket);opacity:.88}
#chapterBook .folioHead h2{
 font:800 clamp(23px,3vw,34px)/1.07 Manrope,sans-serif;
 color:#fff8e4;
 letter-spacing:-.045em;
 margin:6px 0 8px;
 text-wrap:balance
}
#chapterBook .folioHead p{color:#fff8e6;font-size:14px;max-width:49ch;margin:0;text-wrap:pretty}
#chapterBook .folioLine{margin:17px 0 10px}
#chapterBook .chapterStamp{flex:1;min-width:0}
#chapterBook .chapterStamp strong{display:block;font-size:15px}
#chapterBook .chapterStamp small{color:#fffbefbf;font-size:12px}
#chapterBook .folioLine button,#chapterBook #closeBook{width:42px;font-size:20px;flex:none}
#chapterBook .ribbon{display:grid;grid-template-columns:repeat(10,minmax(0,1fr));gap:5px}
#chapterBook .ribbon button{
 flex-direction:column;align-items:center;gap:6px;
 height:61px;
 font:500 16px Plex,monospace;
 padding:0
}
#chapterBook .ribbon button[aria-pressed=true]{background:var(--ticket);color:var(--ink);border-color:var(--ticket)}
#chapterBook .ribbon small{opacity:.52;font-size:10px;letter-spacing:-.07em}
#chapterBook .ribbon .clear:not([aria-pressed=true]) small{color:var(--ticket);opacity:1}
#chapterBook .folioTask{margin:19px 0 16px;font-size:15px;color:#fffaed}
#chapterBook .folioTask b{display:block;margin-bottom:4px;font-size:18px;text-wrap:balance}
#chapterBook .folioTask p{margin:0;text-wrap:pretty}
#chapterBook .folioFoot{gap:8px}
#chapterBook .folioFoot button{min-height:45px;padding:8px 12px}
#chapterBook #startChapter{flex:1;background:var(--ticket);border-color:var(--ticket);color:var(--ink)}
#chapterBook #startChapter:hover{filter:brightness(.93)}
#chapterBook .earned{font-size:19px;color:var(--ticket);letter-spacing:.07em;margin-top:15px}
@media (max-width:1100px){
 .fableNav #genre{display:none}
}
@media (max-width:700px),(max-height:490px){
 .fableNav #campaignOpen{font-size:12px;padding:0 8px}
 .fableNav #campaignOpen::before{display:none}
 .fableNav #brand strong{flex:0 1 auto}
}
@media (max-width:460px){
 #chapterBook{border-radius:11px}
 #chapterBook .folio{padding:13px}
 #chapterBook .folioTop{margin-bottom:10px}
 #chapterBook .folioHead{padding:13px 15px;min-height:100px}
 #chapterBook .edition{font-size:11px}
 #chapterBook .folioHead h2{margin:4px 0;font-size:22px}
 #chapterBook .folioHead p,#chapterBook .folioTask p{font-size:13px}
 #chapterBook .ribbon{grid-template-columns:repeat(5,minmax(0,1fr))}
 #chapterBook .ribbon button{height:45px;gap:1px;font-size:15px}
 #chapterBook .ribbon small{font-size:11px}
 #chapterBook .folioLine{gap:6px;margin:9px 0}
 #chapterBook .chapterStamp strong{font-size:13px}
 #chapterBook .chapterStamp small{font-size:11px}
 #chapterBook .folioTask{margin:12px 0}
 #chapterBook .folioTask b{font-size:15px}
 #chapterBook .folioFoot button{font-size:12px;padding:5px 8px}
 #chapterBook .folioFoot{gap:5px}
}
@media(max-width:409px){
 header.fableNav{gap:4px;padding-inline:5px}
 .fableNav #campaignOpen{font-size:11px;padding:0 6px}
 .fableNav #brand strong{font-size:11px;line-height:1.1;white-space:normal;text-overflow:clip}
}
@media(max-height:500px) and (min-width:461px){
 #chapterBook .folio{display:grid;grid-template-columns:1fr 1.18fr;grid-template-rows:auto auto 1fr auto;gap:9px 16px;padding:12px 15px}
 #chapterBook .folioTop{grid-column:1;grid-row:1;margin:0}
 #chapterBook .folioHead{grid-column:1;grid-row:2/5;min-height:90px;padding:13px}
 #chapterBook .folioHead .chapterInk{width:100%}
 #chapterBook .folioHead svg{top:0;width:58%;opacity:.13}
 #chapterBook .edition{font-size:11px}
 #chapterBook .folioHead h2{font-size:22px}
 #chapterBook .folioHead p{font-size:12px}
 #chapterBook .folioProgress{font-size:11px}
 #chapterBook .folioLine,#chapterBook .earned{grid-column:2;grid-row:1;margin:0;gap:6px}
 #chapterBook .ribbon{grid-column:2;grid-row:2;grid-template-columns:repeat(5,minmax(0,1fr))}
 #chapterBook .ribbon button{height:42px;gap:0;font-size:14px}
 #chapterBook .chapterStamp strong{font-size:12px}
 #chapterBook .chapterStamp small{font-size:10px}
 #chapterBook .folioTask{grid-column:2;grid-row:3;margin:0}
 #chapterBook .folioTask b{font-size:14px}
 #chapterBook .folioTask p{font-size:12px}
 #chapterBook .folioFoot{grid-column:2;grid-row:4;gap:4px}
 #chapterBook button,#chapterBook .folioFoot button{min-height:37px;padding:5px 7px;font-size:11px}
}
`

// A single board for six games. Map access never grants a clear.
// Each objective and medal is computed by the running Veyra program.
export function campaign(app, scene, book) {
  const { $, keys, meta } = app
  const header = document.querySelector('header')
  const launcher = document.createElement('button')
  launcher.id = 'campaignOpen'
  launcher.type = 'button'
  header.classList.add('fableNav')
  header.insertBefore(launcher, header.querySelector('nav'))
  const dialog = document.createElement('dialog')
  dialog.id = 'chapterBook'
  dialog.setAttribute('aria-labelledby', 'chapterName')
  dialog.innerHTML = `
 <div class="folio">
   <div class="folioTop"><div><div class="edition" id="bookName"></div><span class="folioProgress" id="totalLevels"></span></div><button id="closeBook" aria-label="Close campaign">×</button></div>
   <div class="folioHead"><div class="chapterInk"><div class="edition" id="chapterLabel"></div><h2 id="chapterName"></h2><p id="chapterStory"></p></div><svg aria-hidden="true" viewBox="0 0 160 160" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round" stroke-linecap="round">${book.art}</svg></div>
   <div class="folioLine" id="chapters"><div class="chapterStamp"><strong id="stampName"></strong><small id="stampCount"></small></div><button id="prevChapter" aria-label="Previous chapter">←</button><button id="nextChapter" aria-label="Next chapter">→</button></div>
   <div id="levelList" class="ribbon" role="group" aria-label="Levels"></div>
   <div id="medal" class="earned" hidden></div>
   <div class="folioTask"><b id="contract"></b><p id="orders"></p></div>
   <div class="folioFoot">
     <button id="startChapter"></button>
     <button id="selectChapter" hidden>Levels</button>
     <button id="fableLeave">Original game</button>
   </div>
 </div>`
  document.body.append(dialog)
  const css = document.createElement('style')
  css.textContent = styles + '\n' + (book.style ?? '')
  document.head.append(css)
  const color = book.color ?? meta.accent
  for (const node of [header, dialog]) node.style.setProperty('--ticket', color)
  dialog.style.setProperty('--ink', book.ink ?? '#12202a')
  dialog.style.setProperty('--wash', book.wash ?? '#225962')
  const store = storage()
  const receipt = restoreProgress(meta.id, store)
  let active = 0,
    selected = receipt.next,
    score = 0,
    reported = false,
    temporary = !store,
    browsing = true
  const cap = n => Math.min(50, Math.max(1, n))
  const chapter = n => Math.floor((n - 1) / 10)
  const cleared = () => receipt.stars.filter(Boolean).length
  const award = n => receipt.stars.slice(10 * n, 10 * n + 10).filter(Boolean).length
  const save = () => {
    temporary = !keepProgress(meta.id, receipt, store)
  }
  const show = (id, text) => {
    $(id).textContent = text
  }
  function nav() {
    const label = active ? active + ' / 50' : 'Campaign'
    launcher.textContent = label
    launcher.title = active
      ? 'Campaign · ' + book.level(active).name + ' · ' + label
      : 'Campaign · 50 levels'
    launcher.setAttribute('aria-label', launcher.title)
    $('genre').textContent = active ? book.level(active).name : meta.genre
    document.body.classList.toggle('inFable', active > 0)
    document.body.dataset.chapter = active ? String(chapter(active) + 1) : ''
  }
  function populate() {
    const current = chapter(selected),
      first = current * 10 + 1
    const [title, story, stamp] = book.chapters[current]
    const count = award(current),
      goal = book.level(selected)
    show('bookName', meta.name + ' · Campaign')
    show(
      'totalLevels',
      cleared() +
        ' / 50 complete · ' +
        receipt.stars.reduce((sum, n) => sum + n, 0) +
        ' stars' +
        (temporary ? ' · Session only' : ''),
    )
    show('chapterLabel', 'Chapter ' + (current + 1) + ' / 5')
    show('chapterName', title)
    show('chapterStory', story)
    show('stampName', (count === 10 ? 'Earned · ' : '') + stamp)
    show(
      'stampCount',
      count + ' / 10 levels' + (count === 10 ? ' complete' : ' · Clear ten to earn it'),
    )
    $('prevChapter').disabled = current === 0
    $('nextChapter').disabled = current === 4
    $('chapters').hidden = !browsing
    $('levelList').hidden = !browsing
    $('selectChapter').hidden = browsing
    $('medal').hidden = browsing
    $('fableLeave').textContent = active ? 'Original game' : 'Go back'
    if (browsing) {
      const row = $('levelList')
      row.replaceChildren()
      for (let n = first; n < first + 10; n++) {
        const b = document.createElement('button'),
          stars = receipt.stars[n - 1]
        b.dataset.fableLevel = String(n)
        b.type = 'button'
        b.setAttribute('aria-pressed', String(selected === n))
        b.setAttribute(
          'aria-label',
          n + ' · ' + book.level(n).name + (stars ? ' · ' + stars + ' stars' : ''),
        )
        b.classList.toggle('clear', stars > 0)
        b.innerHTML =
          n +
          '<small aria-hidden="true">' +
          ('★'.repeat(stars) + '·'.repeat(3 - stars)) +
          '</small>'
        b.onclick = () => browse(n, true)
        row.append(b)
      }
      show('contract', selected + ' / 50 · ' + goal.name)
      show('orders', goal.goal)
      show(
        'startChapter',
        active === selected && !reported
          ? 'Resume'
          : receipt.stars[selected - 1]
            ? 'Replay ' + selected
            : 'Play ' + selected,
      )
    } else {
      const success = score > 0
      show('chapterLabel', active + ' / 50 · ' + title)
      show(
        'chapterName',
        success ? (cleared() === 50 ? 'Campaign complete' : goal.name) : 'Try again',
      )
      show('chapterStory', success ? (count === 10 ? 'Earned · ' + stamp : story) : goal.name)
      show('medal', success ? '★'.repeat(score) + '☆'.repeat(3 - score) : '')
      show('contract', success ? (book.result?.(active) ?? 'Level complete') : goal.goal)
      show('orders', success ? goal.medal : (book.tip?.(active) ?? goal.medal))
      show('startChapter', success ? 'Next · ' + receipt.next : 'Retry ' + active)
      if (success && cleared() === 50) show('startChapter', 'View all levels')
    }
  }
  function open() {
    keys.clear()
    if (!dialog.open) {
      dialog.showModal()
      $('startChapter').focus({ preventScroll: true })
    }
  }
  function browse(n, focus = false) {
    selected = cap(n)
    browsing = true
    populate()
    open()
    if (focus)
      dialog.querySelector('[data-fable-level="' + selected + '"]').focus({ preventScroll: true })
  }
  function exit() {
    keys.clear()
    if (dialog.open) dialog.close()
  }
  function move(n) {
    if (!Number.isInteger(n) || n < 1 || n > 50) return
    active = selected = n
    reported = false
    score = 0
    receipt.next = n
    exit()
    nav()
    book.start(n)
    save()
    launcher.blur()
  }
  function report() {
    if (!active || reported || dialog.open) return
    const result = book.outcome()
    if (!result) return
    reported = true
    selected = active
    score = Math.max(-1, Math.min(3, result))
    if (score > 0) {
      receipt.stars[active - 1] = Math.max(receipt.stars[active - 1], score)
      receipt.next = (active % 50) + 1
      if (active === 50 && cleared() < 50) receipt.next = receipt.stars.indexOf(0) + 1
      save()
    }
    passport.report(meta.id, score > 0 ? 'won' : 'lost', {
      mode: 'campaign',
      level: active,
      stars: Math.max(0, score),
    })
    tones.play(score > 0 ? 'win' : 'lose')
    browsing = false
    populate()
    open()
  }
  launcher.onclick = () => {
    if (!document.querySelector('dialog[open]')) browse(active || receipt.next)
  }
  $('prevChapter').onclick = () => browse((chapter(selected) - 1) * 10 + 1)
  $('nextChapter').onclick = () => browse((chapter(selected) + 1) * 10 + 1)
  $('selectChapter').onclick = () => browse(active)
  $('closeBook').onclick = exit
  $('fableLeave').onclick = () => {
    exit()
    if (active) {
      active = 0
      score = 0
      reported = false
      nav()
      book.leave()
    }
  }
  $('startChapter').onclick = () => {
    if (!browsing && score > 0 && cleared() === 50) {
      browse(active)
      return
    }
    if (browsing && selected === active && !reported) {
      exit()
      return
    }
    move(browsing ? selected : score > 0 ? receipt.next : active)
  }

  window.addEventListener(
    'keydown',
    ev => {
      if (!dialog.open) return
      ev.stopImmediatePropagation()
      if (browsing && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(ev.code)) {
        ev.preventDefault()
        const width = innerWidth <= 460 || innerHeight <= 500 ? 5 : 10
        const d =
          ev.code === 'ArrowLeft'
            ? -1
            : ev.code === 'ArrowRight'
              ? 1
              : ev.code === 'ArrowUp'
                ? -width
                : width
        browse(selected + d, true)
      }
    },
    true,
  )
  nav()
  const query = new URLSearchParams(location.search)
  if (query.get('campaign') === '1') {
    const n = Number(query.get('level'))
    if (Number.isInteger(n) && n >= 1 && n <= 50) move(n)
    else browse(selected)
  }
  return {
    ...scene,
    // A campaign level is reported above, with its stars.
    result: () => (active ? null : scene.result?.()),
    reset(...args) {
      if (active) move(active)
      else scene.reset?.(...args)
    },
    update(dt) {
      if (!dialog.open) {
        scene.update?.(dt)
        report()
      }
    },
    key(k, ev) {
      if (!dialog.open) scene.key?.(k, ev)
    },
    press(p) {
      if (!dialog.open) scene.press?.(p)
    },
    move(p) {
      if (!dialog.open) scene.move?.(p)
    },
    release(p) {
      if (!dialog.open) scene.release?.(p)
    },
  }
}
