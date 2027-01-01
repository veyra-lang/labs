// Accounts is a small sheet over the driver page. Switching is local.
// Only a deliberate send and a confirmed import touch the transfer service.
import { avatar } from './avatar.mjs'
import { blank, levelOf } from './driver.mjs'
import { money } from './decals.mjs'
import { esc } from './hud.mjs'
import { rallyQR } from './invite.mjs'
import { clientAccount, platformName, localPreview } from './mini/identity.mjs'
import { miniDriver, forgetMini } from './mini/driver.mjs'
import {
  codeFromLink,
  codeOf,
  freshCode,
  getParts,
  grouped,
  legacyCode,
  lookup,
  newDevice,
  seal,
  sendParts,
  transferLink,
  TRANSFER_TTL,
  unseal,
} from './account-code.mjs'
import { install, snapshot, unpack } from './account-save.mjs'
import { transferJournal } from './progress/sync.mjs'
import { saveGroup } from './saves.mjs'
import {
  ACTIVE,
  BOOK,
  FLEET,
  DEVICE,
  INDEX,
  indexOfSlots,
  swapSaved,
  LEGACY,
  PILOT,
  activate,
  remembered,
  savedDrivers,
  slotName,
} from './slots.mjs'

// Fragments never travel with requests. Drop this one from browser history
// before the first menu, without putting it in storage or a data attribute.
function incoming() {
  if (!globalThis.location?.hash?.startsWith('#driver=')) return null
  const code = codeFromLink(location.href)
  try {
    history.replaceState(history.state, '', location.pathname + location.search)
  } catch {
    return null
  }
  return code || ''
}
let landing = clientAccount || localPreview ? null : incoming()
const timerText = ms =>
  Math.floor(ms / 60000) + ':' + String(Math.floor(ms / 1000) % 60).padStart(2, '0')
const localError = 'Enable browser storage and try again. Your current driver stays here.'
const invalid = 'Use all 20 characters of the transfer code or 16 for an older online profile.'
const wait = ms => new Promise(done => setTimeout(done, ms))

export function accounts(host, pack) {
  const { ui, icon } = host
  const net = pack.net
  const online = () => net?.state?.features?.transfers
  const secure = () => !!globalThis.crypto?.subtle && globalThis.isSecureContext
  const secretError = 'Use the secure game website on both devices to transfer a save.'
  let dialog = null,
    step = '',
    outgoing = null,
    busy = null,
    clock = 0
  const $ = selector => dialog?.querySelector(selector)
  const notice = text => {
    const line = $('[data-message]')
    if (line) line.textContent = text
  }
  const saveError = () =>
    pack.garage.store?.stale ? 'Progress changed in another tab. Reload to continue.' : localError
  const transfer = (proof, task, more) => net.transfer({ proof, task, ...more })
  function remember() {
    try {
      if (net.me?.tag) localStorage.setItem(slotName(PILOT), net.me.tag)
      else if (net.state?.server === 2 && net.state.link === 'on')
        localStorage.removeItem(slotName(PILOT))
    } catch {
      /* Local storage can be disabled. The game remains playable. */
    }
  }
  const driver = (who, current = false) => `<div class="acct-driver${current ? ' is-me' : ''}">
    ${avatar(who)}<div><b>${esc(who.name ?? 'Racer')}</b>
    <small>${who.tag ? '#' + esc(who.tag) : 'On this device'}${who.xp !== undefined ? ' · Level ' + levelOf(who.xp).level : ''}</small></div>
    ${who.credits !== undefined ? money(who.credits) : ''}
  </div>`
  const button = (task, text, style = '') =>
    `<button type="button" data-account="${task}" class="acct-button ${style}">${text}</button>`
  function content(next, title, body) {
    if (!dialog) return
    step = next
    clearInterval(clock)
    const back = next !== 'list' && next !== 'working' && next !== 'compare'
    dialog.innerHTML = `<header>${back ? button('back', icon('back') + '<span>Back</span>', 'acct-back') : ''}
      <h2>${title}</h2>${button(next === 'working' ? 'stop' : 'close', next === 'working' ? 'Cancel' : 'Close', 'acct-close')}</header>
      <section class="acct-scroll scroll">${body}</section>
      <p role="status" aria-live="polite" data-message></p>`
    dialog.querySelector('[data-account=close],[data-account=stop]')?.focus({ preventScroll: true })
  }
  function status() {
    if (!dialog) return
    const n = $('[data-status]')
    if (n)
      n.textContent = pack.sync?.linked
        ? pack.sync.status
        : online()
          ? 'Connected'
          : net?.state.link === 'connecting'
            ? 'Connecting…'
            : 'Offline'
    const send = $('[data-account=send]')
    if (send) send.disabled = !secure()
    const hint = $('[data-hint]')
    if (hint)
      hint.textContent = !secure()
        ? secretError
        : online()
          ? net.state.features.progress
            ? pack.sync?.linked
              ? 'Garage, credits, designs and records sync across linked devices.'
              : 'Link once to sync progress, including designs and saved tracks.'
            : 'Send a copy of your garage and records to another device.'
          : 'Connect to transfer. You can still switch drivers on this device.'
  }
  function list() {
    if (clientAccount) {
      content(
        'list',
        platformName,
        `
       <div class="acct-eyebrow"><span>Active driver</span><span data-status></span></div>
       ${driver({ ...net.me, xp: pack.profile.xp, credits: host.profile().credits }, true)}
       <details><summary>Online data</summary>
        <p class="acct-note">This profile belongs to ${platformName}.</p>
        ${button('review-erase', 'Delete online data', 'danger')}</details>`,
      )
      status()
      return
    }
    let other = []
    let available = true
    let previous
    try {
      previous = indexOfSlots(localStorage).previous?.[ACTIVE]
      other = savedDrivers(localStorage).filter(d => d.id !== ACTIVE)
    } catch {
      available = false
    }
    const local = host.profile()
    const me = {
      ...net?.me,
      name: local.name,
      xp: pack.profile.xp,
      avatar: pack.profile.avatar,
      credits: local.credits,
      mine: true,
    }
    content(
      'list',
      'Accounts',
      `
      <div class="acct-eyebrow"><span>Active driver</span><span data-status></span></div>
      ${driver(me, true)}
      <div class="acct-actions">
        ${button('send', icon('save') + 'Send to device', 'primary')}
        ${button('receive', icon('online') + 'Use a code')}
      </div>
      <p class="acct-note" data-hint></p>
      ${
        pack.sync?.backup
          ? `<details><summary>Saved before sync</summary>
        <p class="acct-note">Open the local copy as a separate driver. Your linked save and online results stay intact.</p>
        ${button('backup', 'Open local copy', 'muted')}</details>`
          : ''
      }
      ${
        previous
          ? `<details><summary>Previous local save</summary>
        ${saveLine('Backup', readCopy(previous))}
        <p class="acct-note">Swap local saves for this driver. The current one will become the backup. Online records and Elo stay the same.</p>
        ${button('swap', 'Swap saves', 'muted')}</details>`
          : ''
      }
      ${
        other.length
          ? `<div class="acct-eyebrow">Switch driver</div>
        <div class="acct-list">${other.map(p => `<button type="button" data-slot="${p.id}">${driver(p)}${icon('arrow')}</button>`).join('')}</div>`
          : ''
      }
      ${
        net?.me?.tag
          ? `<details><summary>Online data</summary>
      <p class="acct-note">Deletes this online profile, rating and records on every device. Your garage stays on this device.</p>
      ${button('review-erase', 'Delete online data', 'danger')}</details>`
          : ''
      }`,
    )
    status()
    if (!available) notice(localError)
  }
  function progress(title, message) {
    content(
      'working',
      title,
      `<p class="acct-note">${message}</p>
      <div class="acct-progress"><progress max="1"></progress><b data-done>…</b></div>`,
    )
    const run = { abort: new AbortController(), cancel: null }
    busy = run
    return {
      run,
      signal: run.abort.signal,
      update(n) {
        if (busy !== run || !dialog) return
        $('progress').value = n
        $('[data-done]').textContent = Math.round(n * 100) + '%'
      },
    }
  }
  function stop() {
    if (!busy) return
    const job = busy
    busy = null
    job.abort?.abort()
    job.cancel?.().catch(() => {})
  }
  async function connect(signal) {
    if (!secure()) throw Error(secretError)
    // On a cold invitation the simulation may still be loading. The normal
    // pack connection waits for it and negotiates the modern protocol.
    if (!online()) await pack.connect?.()
    for (let i = 0; !online() && i < 65; i++) {
      signal.throwIfAborted()
      if (i > 25 && net.state.link === 'on' && net.state.server === 1)
        throw Error('Update the game and try again.')
      await wait(100)
    }
    signal.throwIfAborted()
    if (!online()) throw Error('Connect to the internet to transfer progress.')
  }
  function problem(error, run) {
    if (busy !== run) return
    stop()
    if (!dialog) return
    list()
    const why =
      error?.text ||
      (error?.constructor === Error && error.message.length < 120 ? error.message : null)
    notice(
      why ||
        'Could not transfer this save. Your current driver is unchanged. Check storage and try again.',
    )
  }
  function countdown() {
    if (!outgoing || step !== 'send') return
    const left = outgoing.until - performance.now()
    if (left <= 0) {
      outgoing = null
      list()
      notice('Code expired. You can make a new one.')
    } else $('[data-ttl]').textContent = timerText(left)
  }
  const hidden = () => {
    const box = $('[data-reveal]')
    if (box) box.replaceChildren()
    const reveal = $('[data-account=show]')
    if (reveal) reveal.textContent = 'Show QR & code'
  }
  function showCode() {
    if (!outgoing) return
    const box = $('[data-reveal]')
    if (box.childElementCount) return hidden()
    const { code } = outgoing
    const link = transferLink(location.href, code)
    box.innerHTML = `<figure>${rallyQR(link, icon('race'))}</figure><div>
      <span>One-time code</span><input readonly autocomplete="off" aria-label="One-time code">
      <p class="acct-note">Scan on your other device or enter this code under Accounts.</p></div>`
    box.querySelector('input').value = grouped(code)
    $('[data-account=show]').textContent = 'Hide QR & code'
  }
  function showSent() {
    const item = outgoing
    content(
      'send',
      'Send progress',
      `
      <div class="acct-eyebrow"><span>Private · one use</span><span data-ttl></span></div>
      <p class="acct-note">Keep this private. Anyone with the code or link can use this account.</p>
      <div class="acct-actions">${button('show', 'Show QR & code', 'primary')}${button('copy', 'Copy link')}</div>
      <div data-reveal></div>
      ${button('cancel', 'Cancel transfer', 'muted')}`,
    )
    countdown()
    let next = performance.now() + 2500
    clock = setInterval(async () => {
      countdown()
      if (
        !dialog ||
        step !== 'send' ||
        item !== outgoing ||
        document.hidden ||
        performance.now() < next
      )
        return
      next = performance.now() + 8000
      try {
        const state = await transfer(item.proof, 'state')
        if (!dialog || step !== 'send' || item !== outgoing) return
        if (!state.active) {
          outgoing = null
          list()
          notice('This code was used or cancelled.')
        } else {
          item.until = performance.now() + state.remaining
          if (state.receiving) {
            hidden()
            notice('The other device is receiving your save.')
          }
        }
      } catch {
        /* The code still expires on the server. */
      }
    }, 500)
  }
  async function send() {
    // A driver may have raced, repainted or bought another rover since
    // the previous code was issued. A new Send always takes a fresh copy.
    outgoing = null
    const { run, signal, update } = progress(
      'Send progress',
      'Preparing a private copy of your driver and garage…',
    )
    try {
      await connect(signal)
      if (!(await pack.syncName())) throw Error('Waiting for name confirmation. Try again.')
      signal.throwIfAborted()
      const me = net.me ?? (await net.self())
      remember()
      if (!pack.garage.keep()) throw Error(saveError())
      if (
        localStorage.getItem(slotName(BOOK)) !== JSON.stringify(pack.profile) ||
        localStorage.getItem(slotName(LEGACY)) !== JSON.stringify(host.profile())
      )
        throw Error(localError)
      const marker = await pack.sync?.pair(signal)
      const save = await snapshot(me.tag)
      if (marker) save.sync = marker
      if (!pack.garage.canWrite()) throw Error(saveError())
      const code = freshCode()
      const proof = await lookup(code)
      const bytes = await seal(save, code, me.tag)
      signal.throwIfAborted()
      const call = (task, more) => transfer(proof, task, more)
      run.cancel = () => call('cancel')
      await call('begin', { size: bytes.byteLength })
      await sendParts(call, bytes, update, signal)
      busy = null
      outgoing = { code, proof, until: performance.now() + TRANSFER_TTL }
      showSent()
    } catch (e) {
      problem(e, run)
    }
  }
  const useSlot = id => {
    if (!dialog) return
    try {
      if (!pack.garage.keep()) return notice(saveError())
      activate(localStorage, id)
      location.replace(location.pathname)
    } catch {
      notice(localError)
    }
  }
  function receive() {
    content(
      'receive',
      'Add driver',
      `<p class="acct-note">On your other device, open your profile and choose Accounts, then Send to device.</p>
      <form><label for="acct-code">One-time code or link</label>
      <input id="acct-code" aria-label="One-time code or link" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX" maxlength="512" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go">
      <button class="acct-button primary">Find driver ${icon('arrow')}</button></form>
      <p class="acct-note">Your current driver stays on this device.</p>`,
    )
    $('form').onsubmit = e => {
      e.preventDefault()
      const input = $('#acct-code')
      const code =
        codeOf(input.value) || codeFromLink(input.value.trim()) || legacyCode(input.value)
      if (!code) return notice(invalid)
      input.value = ''
      void peek(code)
    }
    $('#acct-code').focus()
  }
  function readCopy(id) {
    return Object.fromEntries(
      [LEGACY, BOOK, FLEET].map(key => [key, JSON.parse(localStorage.getItem(slotName(key, id)))]),
    )
  }
  function saveLine(label, saves) {
    const garage = saves[FLEET],
      p = saves[BOOK]
    const count = Object.keys(garage.fleet).length
    return `<div class="acct-driver"><div><b>${label}</b><small>Level ${levelOf(p.xp).level} · ${count} ${count === 1 ? 'rover' : 'rovers'} · ${Number(p.stats?.races) || 0} races</small></div>${money(saves[LEGACY].credits)}</div>`
  }
  function compare(who, save, prior, signal) {
    unpack(save, who, host.settings())
    const older = indexOfSlots(localStorage).previous?.[prior]
    content(
      'compare',
      'Choose progress',
      `
      <div class="acct-eyebrow"><span>${esc(who.name)} · #${esc(who.tag)}</span></div>
      ${saveLine('On this device', readCopy(prior))}
      ${saveLine('Incoming', save.saves)}
      <p class="acct-note">The incoming save includes your garage, credits and designs. Your current save becomes a backup in Accounts.${older ? ' This replaces the older backup.' : ''} Online records and Elo stay the same.</p>
      <div class="acct-actions">${button('close', 'Keep local', 'muted')}${button('update', 'Use incoming', 'primary')}</div>`,
    )
    return new Promise(resolve => {
      const cancel = () => resolve(false)
      signal.addEventListener('abort', cancel, { once: true })
      $('[data-account=update]').onclick = () => {
        signal.removeEventListener('abort', cancel)
        content('working', 'Update progress', '<p class="acct-note">Saving the new copy…</p>')
        resolve(true)
      }
    })
  }
  const existing = (who, id, compareCopy) => {
    content(
      'existing',
      'Already here',
      `${driver(who)}<p class="acct-note">This driver is saved here. We’ll keep this device’s progress.</p>
      ${id === ACTIVE ? button('close', 'Continue', 'primary') : button('switch', 'Switch driver', 'primary')}
      ${compareCopy ? button('compare', 'Compare saves', 'muted') + '<p class="acct-note">Comparing uses this code. Choose which save to keep before anything changes.</p>' : ''}`,
    )
    const pick = $('[data-account=switch]')
    if (pick) pick.onclick = () => useSlot(id)
    if (compareCopy) $('[data-account=compare]').onclick = compareCopy
  }
  async function peek(code) {
    const { run, signal } = progress('Find driver', 'Checking this one-time code…')
    try {
      await connect(signal)
      const legacy = legacyCode(code)
      const proof = legacy ? null : await lookup(code)
      const who = legacy ? await net.legacyDevice(legacy) : await transfer(proof, 'peek')
      signal.throwIfAborted()
      remember()
      const prior = remembered(localStorage, who.tag)
      busy = null
      if (prior)
        return existing(who, prior, legacy ? null : () => void restore(who, proof, code, prior))
      content(
        'confirm',
        'Add driver',
        `${driver(who)}
        <p class="acct-note">${legacy ? 'Older code · Online profile only. Restores your name, Elo and verified records. For your credits, upgrades and designs, send a new link from the original device.' : net.state.features.progress ? 'Your current driver stays available. Changes sync on linked devices.' : 'Your current driver stays available.'}</p>
        ${button('import', 'Add and switch ' + icon('arrow'), 'primary')}`,
      )
      $('[data-account=import]').onclick = () => void restore(who, proof, code)
    } catch (e) {
      problem(e, run)
    }
  }
  async function restore(who, proof, code, replace = null) {
    const { run, signal, update } = progress(
      'Add driver',
      'Receiving your garage, records and saved designs…',
    )
    try {
      await connect(signal)
      const prior = remembered(localStorage, who.tag)
      if (prior && prior !== replace) {
        busy = null
        return existing(who, prior)
      }
      if (!pack.garage.keep()) throw Error(saveError())
      if (replace && prior !== replace) throw Error('The local account changed. Reopen the link.')
      const old = replace ? saveGroup(localStorage, replace) : null
      const key = replace ? localStorage.getItem(slotName(DEVICE, replace)) : null
      if (replace && !key) throw Error('This device is no longer linked.')
      const device = await newDevice(key)
      signal.throwIfAborted()
      const call = (task, more) => transfer(proof, task, more)
      if (proof) run.cancel = () => call('discard')
      const legacy = legacyCode(code)
      let save
      if (legacy) {
        // Local balances and designs never lived on the pre-transfer server.
        // Use an independent, migrated factory garage for this old profile.
        const book = blank()
        book.seen.name = true
        if (who.avatar != null) book.avatar = who.avatar
        const skin = who.skin ?? 0
        save = {
          version: 1,
          tag: who.tag,
          files: [],
          saves: {
            [LEGACY]: {
              name: who.name,
              credits: 60,
              kit: { skin },
              settings: { ...host.settings() },
              choices: [],
            },
            [BOOK]: book,
            [FLEET]: { v: 2, kind: 'courier', fleet: { courier: { skin } } },
          },
        }
      } else {
        const claimed = await call('claim', { device: device.device, refresh: !!replace })
        if (claimed.tag !== who.tag) throw Error('This driver changed. Request another code.')
        const bytes = await getParts(call, claimed.size, update, signal)
        save = await unseal(bytes, code, who.tag)
      }
      signal.throwIfAborted()
      if (replace && !(await compare(who, save, replace, signal))) return
      signal.throwIfAborted()
      const result = await install(
        save,
        who,
        device,
        host.settings(),
        async () => {
          signal.throwIfAborted()
          $('[data-account=stop]').disabled = true
          run.committing = true
          if (!pack.garage.canWrite()) throw Error(saveError())
          if (old && !old.current())
            throw Error('The local save changed during transfer. Try again.')
          if (legacy) await net.legacyDevice(legacy, { device: device.device, tag: who.tag })
          else await call('commit')
        },
        { replace, journal: (!legacy && transferJournal(save)) || undefined },
      )
      if (result.prior) {
        stop()
        return existing(who, result.prior)
      }
      busy = null
      net.disconnect()
      location.replace(location.pathname)
    } catch (e) {
      problem(e, run)
    }
  }
  async function copy() {
    if (!outgoing) return
    const link = transferLink(location.href, outgoing.code)
    try {
      await navigator.clipboard.writeText(link)
      notice('Private link copied. Open it on your other device.')
    } catch {
      if (!dialog || step !== 'send') return
      hidden()
      const input = document.createElement('input')
      input.readOnly = true
      input.value = link
      input.setAttribute('aria-label', 'Private link')
      $('[data-reveal]').append(input)
      input.focus()
      input.select()
      notice('Copy the selected link. Do not post it publicly.')
    }
  }
  function reviewErase() {
    const tag = net?.me?.tag
    if (!tag || net.state.link !== 'on' || net.state.server !== 2)
      return notice('Connect before deleting your online data.')
    content(
      'erase',
      'Delete online data',
      `
      ${driver(net.me, true)}
      <p class="acct-note">${clientAccount ? `Permanently delete your ${platformName} garage, rating and records on every device. This cannot be undone.` : 'Permanently delete your online driver, rating, records and synced save on all devices. This cannot be undone. Your garage on this device stays here.'}</p>
      <label for="acct-delete">Type <strong>#${esc(tag)}</strong> to confirm</label>
      <input id="acct-delete" type="text" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" maxlength="12">
      <div class="acct-actions">${button('back', 'Keep my driver', 'primary')}${button('erase', 'Delete forever', 'danger')}</div>`,
    )
    const input = $('#acct-delete'),
      accept = $('[data-account=erase]')
    accept.disabled = true
    const matches = () =>
      net.me?.tag === tag && input.value.trim().toUpperCase().replace(/^#/, '') === tag
    input.oninput = () => {
      accept.disabled = !matches()
    }
    accept.onclick = async event => {
      event.stopPropagation()
      if (accept.disabled || !matches() || busy) return
      if (!pack.garage.keep()) return notice(saveError())
      if (net.state.link !== 'on' || net.state.server !== 2)
        return notice('Reconnect and try again.')
      const box = dialog
      busy = { committing: true }
      for (const n of box.querySelectorAll('button,input')) n.disabled = true
      try {
        const result = await net.erase(tag)
        if (!result.ok) throw Error()
        pack.sync?.erased()
        box.close()
        if (clientAccount) return forgetMini(clientAccount)
        host.notice('Online data deleted. Garage kept on this device.')
        if (host.screen() === 'player') pack.screens.player()
      } catch (e) {
        if (box.open) {
          for (const n of box.querySelectorAll('button,input')) n.disabled = false
          input.value = ''
          accept.disabled = true
          notice(
            e?.why === 'who'
              ? 'Use the original linked device for this driver.'
              : 'Deletion not confirmed. Reconnect to check your profile.',
          )
        }
      } finally {
        busy = null
      }
    }
    input.focus()
  }
  const tasks = {
    'review-erase': reviewErase,
    async backup() {
      if (!pack.garage.keep()) return notice(saveError())
      const target = $('[data-account=backup]')
      target.disabled = true
      try {
        const saved = await pack.sync.previous()
        if (!saved) throw Error()
        await install(
          saved,
          { tag: saved.tag, name: saved.saves[LEGACY].name },
          null,
          host.settings(),
          async () => {},
          { detached: true },
        )
        net.disconnect()
        location.replace(location.pathname)
      } catch {
        target.disabled = false
        notice(localError)
      }
    },
    send,
    receive,
    swap: () => {
      if (!pack.garage.keep()) return notice(saveError())
      try {
        swapSaved(localStorage, ACTIVE)
        net.disconnect()
        location.replace(location.pathname)
      } catch {
        notice(localError)
      }
    },
    show: showCode,
    copy,
    back: list,
    stop: () => {
      stop()
      list()
    },
    close: () => dialog.close(),
    cancel: async () => {
      const item = outgoing
      if (!item) return
      try {
        await transfer(item.proof, 'cancel')
        if (item !== outgoing) return
        outgoing = null
        if (dialog && step === 'send') {
          list()
          notice('Transfer cancelled.')
        }
      } catch {
        notice('Reconnect before cancelling this code.')
      }
    },
  }
  function open(code) {
    if (dialog || ui.querySelector('dialog[open]')) return
    dialog = document.createElement('dialog')
    dialog.className = 'account-sheet'
    dialog.setAttribute('aria-label', 'Driver accounts')
    dialog.onkeydown = e => e.stopPropagation()
    dialog.oncancel = e => {
      if (busy?.committing) e.preventDefault()
    }
    dialog.onclick = e => {
      e.stopPropagation()
      const target = e.target.closest('button')
      if (!target || target.disabled) return
      if (clientAccount && !['review-erase', 'back', 'close'].includes(target.dataset.account))
        return
      if (target.dataset.slot) useSlot(target.dataset.slot)
      else tasks[target.dataset.account]?.()
    }
    dialog.onclose = () => {
      clearInterval(clock)
      stop()
      dialog.remove()
      dialog = null
      step = ''
    }
    ui.append(dialog)
    dialog.showModal()
    list()
    if (code) void peek(code)
    else if (code === '') notice(invalid)
  }
  if (localPreview) {
    pack.onFirstRover = () => pack.home()
    return
  }
  if (clientAccount) {
    miniDriver(host, pack, clientAccount)
    pack.acts['mini-data'] = () => open()
    pack.sync?.on(status)
    return
  }
  let pending = 0
  function arrive() {
    clearTimeout(pending)
    if (landing === null) return
    const available =
      ['player', 'home'].includes(host.screen()) ||
      (pack.garage.first && ['name', 'rover'].includes(host.screen()))
    if (dialog || !available || ui.querySelector('dialog[open]')) {
      pending = setTimeout(arrive, 900)
      return
    }
    const code = landing
    landing = null
    open(code)
  }
  const boot = pack.boot
  pack.boot = () => {
    if (!pack.garage.first) boot()
    arrive()
  }
  pack.onFirstRover = () => {
    if (pack.garage.first) return
    const code = new URLSearchParams(location.search).get('room')
    if (/^[A-Z2-9]{5}$/i.test(code ?? '')) pack.lounge('code')
    else pack.home()
    // Continue an incoming lap, custom circuit or sticker after the purchase.
    boot()
  }
  pack.acts['starter-restore'] = () => {
    if (dialog) return
    if (landing !== null) return arrive()
    open()
    if (dialog) receive()
  }
  pack.acts.keys = () => (landing === null ? open() : arrive())
  pack.sync?.on(status)
  net?.on(e => {
    if (e.type === 'me') remember()
    if (e.type === 'link') status()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && step === 'send') hidden()
  })
  addEventListener('hashchange', () => {
    const code = incoming()
    if (code === null) return
    landing = code
    arrive()
  })
  addEventListener('storage', e => {
    if (e.key !== INDEX) return
    try {
      if (
        (JSON.parse(e.oldValue)?.active ?? 'first') === (JSON.parse(e.newValue)?.active ?? 'first')
      )
        return
    } catch {
      return
    }
    if (step === 'list') list()
    if (host.screen() === 'home' || host.screen() === 'player')
      host.notice('Another tab switched drivers. This tab keeps its current driver until reload.')
  })
}
