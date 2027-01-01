// Send only explicit edits. A linked device can have an old name saved
// locally, so at login it follows the server unless it has an offline edit.
const NAME = /^[\p{L}\p{M}\p{N}_. '’-]{1,16}$/u

export function driverName(host, pack) {
  const {
    net,
    profile: { seen },
  } = pack
  const supported = () => net?.state?.features?.profiles
  let sending = null

  function apply(name, pending = false) {
    const me = host.profile()
    if (me.name === name && !!seen.pendingName === pending) return
    const prior = me.name
    me.name = name
    if (pending) seen.pendingName = true
    else delete seen.pendingName
    pack.save()
    const entry = host.ui.querySelector('.personal #call-sign')
    if (entry && (entry !== entry.ownerDocument.activeElement || entry.value === prior))
      entry.value = name
    const badge = host.ui.querySelector('.top button.me')
    if (badge) {
      badge.querySelector('strong').textContent = name
      const label = badge.getAttribute('aria-label')
      if (label)
        badge.setAttribute(
          'aria-label',
          label.replace(/^Player: [^,]*/, () => 'Player: ' + name),
        )
    }
  }

  function send(name) {
    // A new profile may emit a temporary default name before rename returns.
    // Start the request synchronously so it goes out ahead of queued laps.
    sending = net
      .rename(name)
      .then(
        answer => {
          if (!answer.ok) {
            if (seen.pendingName) apply(net.me?.name ?? 'Racer')
            host.notice(answer.text ?? 'Choose another name.')
            return false
          }
          apply(answer.name)
          return true
        },
        () => {
          apply(name, true)
          return true
        },
      )
      .finally(() => {
        sending = null
      })
    return sending
  }

  function sync() {
    if (sending || !supported()) return sending
    const name = host.profile().name
    const confirmed = net.me?.name
    if (seen.pendingName && confirmed !== name) {
      if (pack.garage.canWrite()) return send(name)
    } else if (confirmed) apply(confirmed)
    return null
  }

  net?.on?.(event => {
    if (event.type === 'me' || event.type === 'link') void sync()
  })
  pack.syncName = async () => {
    await sync()
    return !seen.pendingName
  }

  return async function rename(raw) {
    const name = raw.trim()
    if (!name) return true
    if (!NAME.test(name)) {
      host.notice('Use letters and numbers, up to 16.')
      return false
    }
    if (sending) await sending
    if (name === host.profile().name) return true
    if (!pack.garage.canWrite()) return false
    if (supported()) return send(name)
    apply(name, true)
    return true
  }
}
