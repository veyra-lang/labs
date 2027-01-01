'use strict'
const { authenticate } = require('./verify.cjs')
const { social } = require('./friends.cjs')
const awards = new Set([
  'FIRST_FINISH',
  'FIRST_WIN',
  'FIRST_MEDAL',
  'FIRST_PUBLISH',
  'FIRST_RANKED',
  'LEVEL_10',
])
const lang = {
  english: 'en',
  spanish: 'es',
  latam: 'es',
  brazilian: 'pt-BR',
  portuguese: 'pt-BR',
  french: 'fr',
  german: 'de',
  italian: 'it',
  turkish: 'tr',
  schinese: 'zh-Hans',
  tchinese: 'zh-Hans',
  japanese: 'ja',
  russian: 'ru',
  kazakh: 'kk',
  persian: 'fa',
}
function platform(client, events, Socket, argv, notify) {
  let current = false,
    login = null,
    pending = '',
    closed = false
  const contacts = social(client, events, code => {
    if (current) notify(code)
    else pending = code
  })
  const starting = contacts.route(argv)
  const done = new Set()
  return {
    async login(print, rules) {
      if (closed || login) return { ok: false, why: 'login' }
      current = false
      login = authenticate(client, Socket, print, rules)
      try {
        const auth = await login
        if (!auth.ok || closed) return closed ? { ok: false, why: 'login' } : auth
        await Promise.race([
          starting,
          new Promise(resolve => {
            const t = setTimeout(resolve, 3200)
            t.unref?.()
          }),
        ])
        if (closed) return { ok: false, why: 'login' }
        current = true
        const start = pending ? 'room_' + pending : ''
        pending = ''
        let language = ''
        try {
          language = lang[client.apps.currentGameLanguage()] || ''
        } catch {}
        return { ...auth, language, start }
      } finally {
        login = null
      }
    },
    route: contacts.route,
    friends: () => current && contacts.friends(),
    invite: code => current && contacts.invite(code),
    presence: (state, code) => current && contacts.presence(state, code),
    achieve(id) {
      if (!current || !awards.has(id)) return false
      if (done.has(id)) return true
      // An activation is idempotent. Retry later if Steam has not yet
      // downloaded this user's stats or if its store is unavailable.
      if (!client.achievement.isActivated(id) && !client.achievement.activate(id)) return false
      if (!client.stats.store()) return false
      done.add(id)
      return true
    },
    detach() {
      if (current) contacts.presence('menu')
      current = false
    },
    close() {
      current = false
      closed = true
      contacts.close()
    },
  }
}
module.exports = { platform }
