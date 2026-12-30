const keyBits = {
  Space: 2,
  ShiftLeft: 4,
  ShiftRight: 4,
  KeyR: 8,
  KeyQ: 32,
  KeyC: 64,
  ControlLeft: 64,
  KeyE: 128,
  KeyF: 256,
  KeyX: 512,
}
const tau = 2 * Math.PI,
  clamp = (n, a, b) => Math.max(a, Math.min(b, n))
export function controls(canvas, c, action) {
  const keys = new Set(),
    holds = new Map(),
    latch = new Map()
  const input = { yaw: 0, pitch: 0, forward: 0, side: 0, keys: 0, gun: -1 }
  let fire = 0,
    touchBits = 0,
    look = null,
    mouse = null,
    stick = null,
    relX = 0,
    relY = 0,
    lastX = 0,
    lastY = 0
  const active = () => c.phase === 'play' && !c.panel
  const pulse = bit => latch.set(bit, performance.now() + 65)
  const turn = (dx, dy, mult = 1) => {
    const k = c.o.sensitivity * 0.000022 * mult * ((fire | touchBits) & 16 ? 0.46 : 1)
    input.yaw = (input.yaw + dx * k) % tau
    input.pitch = clamp(input.pitch - dy * k, -1.44, 1.44)
  }
  const request = () => {
    if (c.o.touch || document.pointerLockElement || !canvas.requestPointerLock) return
    try {
      const task = canvas.requestPointerLock()
      if (task?.catch) task.catch(() => {})
    } catch {}
  }
  const release = () => {
    if (document.pointerLockElement === canvas) document.exitPointerLock()
  }
  function clear() {
    keys.clear()
    holds.clear()
    latch.clear()
    fire = touchBits = 0
    look = stick = mouse = null
    relX = relY = 0
    input.keys = 0
    input.forward = 0
    input.side = 0
    input.gun = -1
    const knob = document.querySelector('#stick i')
    if (knob) knob.style.transform = 'none'
  }
  const choose = dir => {
    if (c.vm.s.mode === 4) return
    const current = input.gun < 0 ? c.vm.a.player.gun[c.me] : input.gun
    input.gun = (current + dir + 6) % 6
  }
  function keyboard(e, down) {
    if (e.target.tagName === 'INPUT') return
    if (!down) {
      keys.delete(e.code)
      if (e.code === 'Tab' && c.panel === 'board') action('close')
      return
    }
    if (e.code === 'Escape') {
      e.preventDefault()
      if (!e.repeat) action(c.panel ? 'close' : 'pause')
      return
    }
    if (e.code === 'Enter' && c.phase === 'menu' && !c.panel && e.target === document.body) {
      action('play')
      return
    }
    if (!active()) return
    if (e.metaKey || e.altKey) return
    if (e.code === 'Tab' || keyBits[e.code] || /^(Key[WASD]|Arrow|Digit[1-6])/.test(e.code))
      e.preventDefault()
    if (e.repeat) return
    if (e.code === 'Tab') {
      action('board')
      return
    }
    if (e.code === 'KeyP') {
      action('pause')
      return
    }
    if (e.code === 'KeyM') {
      action('sound')
      return
    }
    if (/^Digit[1-6]$/.test(e.code) && c.vm.s.mode !== 4) input.gun = Number(e.code[5]) - 1
    keys.add(e.code)
    if (keyBits[e.code]) pulse(keyBits[e.code])
  }
  document.addEventListener('keydown', e => keyboard(e, true))
  document.addEventListener('keyup', e => keyboard(e, false))
  document.addEventListener('contextmenu', e => {
    if (active()) e.preventDefault()
  })
  document.addEventListener('pointerlockchange', () => {
    mouse = null
    if (!document.pointerLockElement && active() && !c.o.touch) action('pause')
  })
  window.addEventListener('blur', () => {
    clear()
    if (active()) action('pause')
  })
  document.addEventListener(
    'wheel',
    e => {
      if (active()) {
        e.preventDefault()
        choose(Math.sign(e.deltaY))
      }
    },
    { passive: false },
  )
  document.addEventListener('pointerdown', e => {
    if (!active()) return
    const b = e.target.closest('[data-bit]')
    if (b) {
      const bit = Number(b.dataset.bit)
      if (bit === -1) {
        choose(1)
        return
      }
      if (bit === 16 || bit === 64) {
        touchBits ^= bit
        b.classList.toggle('on', !!(touchBits & bit))
      } else {
        holds.set(e.pointerId, bit)
        pulse(bit)
        if (bit === 1 && !look) look = { id: e.pointerId, x: e.clientX, y: e.clientY }
        b.classList.add('on')
        b.setPointerCapture?.(e.pointerId)
      }
      return
    }
    if (e.target.closest('[data-act]')) return
    if (e.pointerType === 'touch' || c.o.touch) {
      if ((e.target.closest('#stick') || e.clientX < innerWidth * 0.39) && stick === null) {
        stick = e.pointerId
        const b = document.getElementById('stick')?.getBoundingClientRect()
        if (b) {
          lastX = b.left + b.width * 0.5
          lastY = b.top + b.height * 0.5
        } else {
          lastX = e.clientX
          lastY = e.clientY
        }
        drag(e)
      } else if (!look) look = { id: e.pointerId, x: e.clientX, y: e.clientY }
      return
    }
    if (e.pointerType === 'mouse') mouse = { id: e.pointerId, x: e.clientX, y: e.clientY }
    if (e.button === 0) {
      fire |= 1
      pulse(1)
    }
    if (e.button === 2) fire |= 16
    request()
  })
  function drag(e) {
    if (!active()) return
    if (stick === e.pointerId) {
      const span = Math.min(innerWidth, innerHeight) * 0.1
      const x = e.clientX - lastX,
        y = e.clientY - lastY
      const length = Math.max(span, Math.hypot(x, y))
      relX = x / length
      relY = y / length
      const knob = document.querySelector('#stick i')
      if (knob) knob.style.transform = 'translate(' + relX * 72 + '%,' + relY * 72 + '%)'
    } else if (look?.id === e.pointerId) {
      turn(e.clientX - look.x, e.clientY - look.y, 2.4)
      look.x = e.clientX
      look.y = e.clientY
    } else if (mouse?.id === e.pointerId && e.buttons && document.pointerLockElement !== canvas) {
      // Visible drags use CSS coordinates. WebKit can report zero relative motion.
      turn(e.clientX - mouse.x, e.clientY - mouse.y)
      mouse.x = e.clientX
      mouse.y = e.clientY
    }
  }
  document.addEventListener('pointermove', drag)
  // Under lock the cursor stays fixed. Consume just one stream of relative deltas.
  document.addEventListener('mousemove', e => {
    if (active() && !c.o.touch && document.pointerLockElement === canvas)
      turn(e.movementX, e.movementY)
  })
  // Only the first button down and last button up generate pointerdown/up.
  function buttons(e) {
    if (!active() || c.o.touch || (!mouse && document.pointerLockElement !== canvas)) return
    if (e.buttons & 1 && !(fire & 1)) pulse(1)
    fire = (e.buttons & 1) | (e.buttons & 2 ? 16 : 0)
  }
  document.addEventListener('mousedown', buttons)
  document.addEventListener('mouseup', buttons)
  function releaseButton(e) {
    if (mouse?.id === e.pointerId) mouse = null
    if (e.pointerType === 'mouse' && !c.o.touch)
      fire = (e.buttons & 1 ? 1 : 0) | (e.buttons & 2 ? 16 : 0)
    if (holds.has(e.pointerId)) {
      e.target.closest('[data-bit]')?.classList.remove('on')
      holds.delete(e.pointerId)
    }
    if (look?.id === e.pointerId) look = null
    if (stick === e.pointerId) {
      stick = null
      relX = relY = 0
      const knob = document.querySelector('#stick i')
      if (knob) knob.style.transform = 'none'
    }
  }
  document.addEventListener('pointerup', releaseButton)
  document.addEventListener('pointercancel', releaseButton)
  const down = k => Number(keys.has(k))
  function sample(dt) {
    const now = performance.now()
    if (!active()) {
      input.keys = 0
      input.forward = 0
      input.side = 0
      return input
    }
    input.forward = clamp(down('KeyW') - down('KeyS') - relY, -1, 1)
    input.side = clamp(down('KeyD') - down('KeyA') + relX, -1, 1)
    input.keys = touchBits | fire
    for (const k of keys) input.keys |= keyBits[k] || 0
    for (const bit of holds.values()) input.keys |= bit
    for (const [bit, time] of latch)
      if (now < time) input.keys |= bit
      else latch.delete(bit)
    if (keys.has('KeyZ')) input.keys |= 1
    if (c.o.touch && input.forward > 0.91) input.keys |= 512
    turn(
      (down('ArrowRight') - down('ArrowLeft')) * dt * 1180,
      (down('ArrowDown') - down('ArrowUp')) * dt * 860,
    )
    if (c.o.touch && c.o.steady && input.keys & 17) {
      c.vm.e.steady(c.me, input.yaw, input.pitch, dt * 4.8)
      input.yaw = c.vm.s.assistedYaw
      input.pitch = c.vm.s.assistedPitch
    }
    return input
  }
  return { input, clear, sample, request, release }
}
