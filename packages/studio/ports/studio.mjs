import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { choices, describeSelection } from './selection.mjs'

const encode = data => strToU8(JSON.stringify(data, null, 2) + '\n')

export function selectPlatforms(sourceZip, input) {
  const selection = describeSelection(input)
  const files = unzipSync(sourceZip)
  if (!files['ports/cli.mjs'] || !files['package.json'])
    throw Error('Rebuild Studio to include the platform exporter.')
  const pkg = JSON.parse(strFromU8(files['package.json']))
  Object.assign(pkg.scripts, selection.scripts)
  files['package.json'] = encode(pkg)
  files['PORTS.md'] = strToU8(selection.guide)
  files['ports.json'] = encode({
    format: 'veyra.ports-selection.1',
    targets: selection.list,
    ...(selection.runtime ? { mobileRuntime: selection.runtime } : {}),
  })
  if (selection.steam) files['steam.json'] = encode(selection.steam)
  return zipSync(files, { level: 6, mtime: new Date(2025, 0, 1) })
}

function element(tag, text, style) {
  const el = document.createElement(tag)
  if (text !== undefined) el.textContent = text
  if (style) Object.assign(el.style, style)
  return el
}
function button(id, title, info, icon) {
  const b = element('button')
  b.type = 'button'
  b.id = id
  b.className = 'option'
  const heading = element('strong', title)
  if (icon) heading.prepend(icon)
  b.append(heading)
  if (info) b.append(element('small', info))
  return b
}

// Both Studio editors provide their existing modal and source ZIP exporter.
// The browser creates a download. It never runs local build commands.
export function portOption({
  body,
  show,
  back,
  close,
  issue,
  save,
  archive,
  icon,
  live = false,
  draft = false,
}) {
  const entry = button(
    'exportPorts',
    'Choose platforms',
    'Web, Windows, Linux, Mac, phones, Steam and Unreal.',
    icon?.('desktop'),
  )
  entry.onclick = () => {
    show('Choose platforms')
    // Keep platform cards and Steam fields in their own scrolling region.
    // The mobile switch and download controls always occupy normal layout space.
    const panel = element('div', undefined, {
      display: 'flex',
      flexDirection: 'column',
      maxHeight: 'max(220px, calc(91dvh - 94px))',
      minWidth: '0',
      gap: '8px',
    })
    const list = element('div', undefined, {
      display: 'grid',
      minHeight: '72px',
      minWidth: '0',
      overflowY: 'auto',
      overscrollBehavior: 'contain',
      gap: '10px',
      padding: '2px',
    })
    list.id = 'portsList'
    const intro = element('small', 'The ZIP includes the compiler. In the extracted project, use ')
    const grid = element('div', undefined, {
      display: 'grid',
      gridTemplateColumns: 'repeat(auto-fit,minmax(min(190px,100%),1fr))',
      gap: '8px',
    })
    grid.setAttribute('role', 'group')
    grid.setAttribute('aria-label', 'Targets')
    const choicesById = new Map()
    const ids = new Map()
    const selected = new Set(['web'])
    const steamForm = element('div')
    const note = element('small')
    note.setAttribute('role', 'status')
    note.id = 'portsBuildNote'
    const footer = element('div', undefined, {
      display: 'grid',
      gap: '6px',
      flexShrink: '0',
      borderTop: '1px solid var(--line,#444b52)',
      paddingTop: '6px',
      background: 'var(--panel,#202731)',
    })
    footer.id = 'portsActions'
    const instructions = element('code', 'npm run build:ports', {
      fontSize: '13px',
      color: 'var(--sea,#80d9ce)',
      whiteSpace: 'nowrap',
    })
    intro.append(instructions, ' to build the selected targets.')
    const actions = element('div', undefined, { display: 'flex', flexWrap: 'wrap', gap: '8px' })
    const previous = element('button', 'Back')
    previous.id = 'portsBack'
    previous.type = 'button'
    previous.onclick = () => {
      back()
      document.getElementById('exportPorts')?.focus()
    }
    const confirm = element('button', undefined, {
      flex: '1',
      background: 'var(--sea,#80d9ce)',
      color: '#102125',
      fontWeight: '700',
      minHeight: '44px',
    })
    confirm.id = 'portsDownload'
    confirm.type = 'button'
    actions.append(previous, confirm)
    const native = t => t.desktop || t.id === 'source' || t.id === 'abi' || t.id === 'unreal'
    const mobile = element('label', undefined, {
      display: 'flex',
      gap: '10px',
      alignItems: 'center',
      minHeight: '44px',
      cursor: 'pointer',
      webkitTapHighlightColor: 'transparent',
      fontSize: '13px',
      fontWeight: '600',
    })
    const nativePhone = element('input', undefined, {
      flex: '0 0 18px',
      width: '18px',
      height: '18px',
      margin: '0',
    })
    nativePhone.type = 'checkbox'
    nativePhone.id = 'portsMobileNative'
    nativePhone.disabled = !!live
    nativePhone.setAttribute('aria-describedby', note.id)
    const caption = element('span', 'Native mobile player')
    mobile.append(nativePhone, caption)
    footer.append(mobile, note, actions)
    const hasPhone = () => selected.has('ios') || selected.has('android')
    nativePhone.onchange = () => sync()
    const desktop = () => choices.filter(t => t.desktop && selected.has(t.id))
    function field(key, title) {
      const label = element('label', title, { display: 'grid', gap: '4px', fontSize: '13px' })
      const input = element('input', undefined, { width: '100%', minHeight: '40px' })
      input.id = 'portsId-' + key
      input.inputMode = 'numeric'
      input.autocomplete = 'off'
      input.maxLength = 10
      input.value = ids.get(key) ?? ''
      input.oninput = () => ids.set(key, input.value.trim())
      label.append(input)
      return label
    }
    function sync() {
      const machines = desktop()
      if (!machines.length) selected.delete('steam')
      for (const row of choices) {
        const b = choicesById.get(row.id)
        const active = selected.has(row.id)
        b.setAttribute('aria-pressed', String(active))
        b.disabled = (live && native(row)) || (row.id === 'steam' && !machines.length)
        b.style.boxShadow = active ? 'inset 0 0 0 2px var(--sea,#80d9ce)' : 'none'
        b.style.opacity = b.disabled ? '.56' : '1'
        b.querySelector('strong').textContent = (active ? '✓ ' : '') + row.label
      }
      steamForm.replaceChildren()
      if (selected.has('steam')) {
        const box = element('div', undefined, { display: 'grid', gap: '9px' })
        box.append(
          element(
            'small',
            'Use numeric IDs from Steamworks. Only local files are prepared. No credentials or uploads.',
          ),
        )
        box.append(field('app', 'Steam App ID'))
        for (const target of machines) box.append(field(target.id, 'Depot ID for ' + target.label))
        steamForm.append(box)
      }
      const requirements = []
      if (machines.some(t => t.id !== 'macos')) requirements.push('Use Zig for cross-compilation.')
      if (selected.has('macos')) requirements.push('Build macOS on a Mac.')
      mobile.style.display = hasPhone() && !live ? 'flex' : 'none'
      if (hasPhone()) {
        const hosts = []
        if (selected.has('ios')) hosts.push('Xcode')
        if (selected.has('android')) hosts.push('Android Studio')
        const direct = nativePhone.checked && !live
        requirements.push(
          (direct ? 'Native C11' : 'Offline WebView') + ' · ' + hosts.join(' and ') + '.',
        )
        if (direct && selected.has('android')) requirements.push('Android needs CMake and NDK r28.')
      }
      if (!machines.length && !live && !hasPhone())
        requirements.push('Choose a desktop target to prepare Steam depots.')
      note.textContent = requirements.join(' ')
      note.hidden = !requirements.length
      steamForm.hidden = !selected.has('steam')
      confirm.disabled = !selected.size
      confirm.textContent = 'Download project' + ' · ' + selected.size
    }
    for (const choice of choices) {
      const b = button('ports-' + choice.id, choice.label, choice.hint)
      Object.assign(b.style, {
        minWidth: '0',
        minHeight: '72px',
        overflowWrap: 'anywhere',
        whiteSpace: 'normal',
      })
      b.onclick = () => {
        if (selected.has(choice.id)) selected.delete(choice.id)
        else selected.add(choice.id)
        sync()
      }
      grid.append(b)
      choicesById.set(choice.id, b)
    }
    confirm.onclick = () => {
      if (confirm.disabled) return
      confirm.disabled = true
      try {
        let steam
        if (selected.has('steam')) {
          const number = key => {
            const text = ids.get(key) ?? ''
            if (!/^[1-9][0-9]{0,9}$/.test(text) || Number(text) > 4294967295) {
              document.getElementById('portsId-' + key)?.focus()
              throw Error('Enter the numeric Steamworks ID for each field.')
            }
            return Number(text)
          }
          steam = {
            appId: number('app'),
            depots: Object.fromEntries(desktop().map(t => [t.id, number(t.id)])),
          }
          if (new Set(Object.values(steam.depots)).size !== desktop().length)
            throw Error('Each depot needs its own ID.')
        }
        const data = selectPlatforms(archive(), {
          targets: [...selected],
          steam,
          mobileRuntime: hasPhone() && nativePhone.checked && !live ? 'native' : undefined,
        })
        save(data, 'veyra-platforms.zip', 'application/zip')
        close()
      } catch (error) {
        issue(error)
      } finally {
        confirm.disabled = !selected.size
      }
    }
    list.append(intro)
    if (draft)
      list.append(
        element(
          'small',
          'Unapplied edits stay in Studio. The export uses the last working version.',
        ),
      )
    if (live)
      list.append(
        element(
          'small',
          'Choose a held model pose to enable native exports. Web and the mobile WebView support live clips.',
        ),
      )
    list.append(grid, steamForm)
    panel.append(list, footer)
    body.append(panel)
    sync()
    choicesById.get('web').focus({ preventScroll: true })
  }
  return entry
}
