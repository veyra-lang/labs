'use strict'
// Runs in the main process. The renderer can supply its rules and print,
// never an address, ticket, identity, or untrusted Web API endpoint.
const { randomBytes } = require('node:crypto')
const URL_RALLY = 'wss://mp.leonida-drive.io/rally/ws'
const IDENTITY = 'rover-rally'
const ORIGIN = 'rover://app'

function exchange(Socket, print, rules, ticket, timeout = 12000) {
  return new Promise(resolve => {
    let ws,
      done = false,
      expect = 'hello'
    const bind = randomBytes(16).toString('hex')
    const timer = setTimeout(() => finish('offline'), timeout)
    function finish(why, answer) {
      if (done) return
      done = true
      ticket = ''
      clearTimeout(timer)
      try {
        ws?.close()
      } catch {}
      resolve(answer || { ok: false, why })
    }
    try {
      ws = new Socket(URL_RALLY, {
        origin: ORIGIN,
        handshakeTimeout: 6500,
        maxPayload: 32768,
        perMessageDeflate: false,
        followRedirects: false,
      })
      ws.on('error', () => finish('offline'))
      ws.on('close', () => finish('offline'))
      ws.on('message', (bytes, binary) => {
        if (done) return
        try {
          if (binary || bytes.length > 32768) return finish('login')
          const msg = JSON.parse(bytes.toString())
          if (msg.op === 'pong' || msg.op === 'event') return
          if (msg.op !== expect) return finish('login')
          if (expect === 'hello') {
            if (msg.protocol !== 1 || !(msg.upto >= 2) || msg.print !== print)
              return finish('rules')
            expect = 'ready'
            ws.send(JSON.stringify({ op: 'speak', protocol: 2, print, rules }))
          } else if (expect === 'ready') {
            if (msg.me || msg.rules !== rules || !msg.features?.steam || !msg.features.progress)
              return finish('rules')
            expect = 'answer'
            ws.send(JSON.stringify({ op: 'ask', what: 'steam', id: 1, bind, ticket }))
            ticket = ''
          } else {
            const b = msg.body
            if (
              msg.id !== 1 ||
              msg.why ||
              b?.platform !== 'steam' ||
              !Number.isSafeInteger(b.id) ||
              b.id <= 0 ||
              !/^[A-Z2-9]{5}$/.test(b.tag) ||
              !/^st2_[a-zA-Z0-9_-]{40}$/.test(b.key) ||
              !Number.isSafeInteger(b.rev) ||
              b.rev < 0 ||
              b.newDriver !== (b.rev === 0) ||
              typeof b.name !== 'string' ||
              !b.name ||
              b.name.length > 64
            )
              return finish(msg.why === 'slow' ? 'slow' : 'login')
            finish(null, {
              ok: true,
              platform: 'steam',
              key: b.key,
              id: b.id,
              tag: b.tag,
              name: b.name,
              rev: b.rev,
              newDriver: b.newDriver,
            })
          }
        } catch {
          finish('login')
        }
      })
    } catch {
      finish('offline')
    }
  })
}

async function authenticate(client, Socket, print, rules) {
  if (typeof print !== 'string' || !/^[0-9a-f]{16}$/.test(print) || rules !== 2)
    return { ok: false, why: 'rules' }
  let ticket
  try {
    ticket = await client.auth.getAuthTicketForWebApi(IDENTITY, 10)
    const bytes = ticket.getBytes()
    if (!Buffer.isBuffer(bytes) || bytes.length < 32 || bytes.length > 4096)
      return { ok: false, why: 'login' }
    return await exchange(Socket, print, rules, bytes.toString('hex'))
  } catch {
    return { ok: false, why: 'login' }
  } finally {
    try {
      ticket?.cancel()
    } catch {}
  }
}
module.exports = { authenticate, exchange, ORIGIN, IDENTITY, URL_RALLY }
