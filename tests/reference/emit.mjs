import { wasmHistogram } from './histogram.mjs'
import { emitRun } from './expand.mjs'
import { emitLags } from './lag.mjs'
import { scanPlan, emitScan } from './integer-scan.mjs'
import { u, literal, codeOf } from './binary.mjs'
import { addressStreams } from './address-streams.mjs'
import { maskedTail, wasmReductionInputs, neighbourhood } from './reduce.mjs'

// The checker only hands us monomorphic trees. Any missing opcode is a compiler bug.
const relation = ['==', '!=', '<', '>', '<=', '>=']
const intOps = {
  '+': 0x6a,
  '-': 0x6b,
  '*': 0x6c,
  '/': 0x6d,
  '%': 0x6f,
  '&': 0x71,
  '|': 0x72,
  '^': 0x73,
  '<<': 0x74,
  '>>': 0x75,
  '>>>': 0x76,
  '==': 0x46,
  '!=': 0x47,
  '<': 0x48,
  '>': 0x4a,
  '<=': 0x4c,
  '<=u': 0x4d,
  '>=': 0x4e,
  popcnt: 0x69,
  clz: 0x67,
  ctz: 0x68,
}
const floatOps = {
  abs: 0x8b,
  neg: 0x8c,
  ceil: 0x8d,
  floor: 0x8e,
  trunc: 0x8f,
  round: 0x90,
  sqrt: 0x91,
  '+': 0x92,
  '-': 0x93,
  '*': 0x94,
  '/': 0x95,
  min: 0x96,
  max: 0x97,
}
const wideOps = {
  ceil: 0x67,
  floor: 0x68,
  trunc: 0x69,
  round: 0x6a,
  abs: 0xe0,
  neg: 0xe1,
  sqrt: 0xe3,
  '+': 0xe4,
  '-': 0xe5,
  '*': 0xe6,
  '/': 0xe7,
  min: 0xe8,
  max: 0xe9,
}
const getTy = ty => (ty === 'double' ? 3 : 2)
const loadCode = { int: 0x28, bool: 0x28, real: 0x2a, double: 0x2b }
const storeCode = { int: 0x36, bool: 0x36, real: 0x38, double: 0x39 }

import { emitReserve } from './growth.mjs'
export function emit(mod, f) {
  const compact = mod.options.optimize === 'size'
  const b = []
  const op = (...bytes) => b.push(...bytes)
  const simd = (n, ...rest) => op(0xfd, ...u(n), ...rest)
  const i32 = n => op(...literal('int', n))
  const get = s => {
    op(s.kind === 'state' ? 0x23 : 0x20, ...u(s.index))
    // Host code can write any i32 through a mutable WebAssembly.Global.
    // Normalize before using it as a 0/1 value or forming a vector mask.
    if (s.kind === 'state' && s.ty === 'bool') op(0x45, 0x45)
  }
  const set = s => op(s.kind === 'state' ? 0x24 : 0x21, ...u(s.index))
  const tee = s => op(0x22, ...u(s.index))
  const tmp = ty => {
    const v = { kind: 'local', index: f.locals.length, ty }
    f.locals.push(v)
    return v
  }
  const increment = (v, amount) => {
    get(v)
    i32(amount)
    op(0x6a)
    set(v)
  }
  let wide = false,
    laneVars = new Map(),
    laneCols = new Map(),
    dirty = new Set(),
    delta = 0
  // In a proven pointwise loop a written column cannot alias another column.
  // Cache it in a v128 local for this group of rows, and store it once at the end.
  function column(arr) {
    if (!laneCols.has(arr)) laneCols.set(arr, tmp('v128'))
    return laneCols.get(arr)
  }
  const temp = ty => tmp(wide ? 'v128' : ty)
  function lit(ty, n) {
    if (wide && ty === 'real') {
      const bytes = literal(ty, n).slice(1)
      simd(12, ...bytes, ...bytes, ...bytes, ...bytes)
    } else op(...literal(ty, n))
  }
  function arithmetic(ty, name) {
    if (wide && ty === 'real') {
      if (!(name in wideOps)) throw Error('SIMD ' + name)
      return simd(wideOps[name])
    }
    if (ty === 'bool' || ty === 'int') {
      if (!(name in intOps)) throw Error('i32 ' + name)
      return op(intOps[name])
    }
    const cmp = relation.indexOf(name)
    if (cmp >= 0) return op((ty === 'real' ? 0x5b : 0x61) + cmp)
    if (!(name in floatOps)) throw Error('float ' + name)
    op(floatOps[name] + (ty === 'real' ? 0 : 14))
  }
  let current
  const debug = mod.debug
  function argument(v) {
    if (typeof v === 'number') {
      op(...literal('double', v))
      return
    }
    get(v)
    if (v.ty === 'int' || v.ty === 'bool') op(0xb7)
    if (v.ty === 'real') op(0xbb)
  }
  function stop(t, code, left = 0, right = 0, extra = {}, site) {
    if (debug) {
      for (const [, v] of current?.visible || []) {
        argument(v)
        op(0x10, ...u(debug.value))
      }
      i32(site ?? debug.site(f, current, t, code, extra))
      argument(left)
      argument(right)
      op(0x10, ...u(debug.trap))
    }
    op(0x00)
  }
  function room(arr) {
    if (arr.flex) get(mod.growth[arr.flex.index].room)
    else i32(arr.size)
  }
  function relativeBase(arr) {
    if (arr.flex) {
      get(mod.growth[arr.flex.index].index)
      op(0x6a)
    }
  }
  function transfer(s) {
    const { src, dest, append, count, bytes } = s.transfer
    const n = () => {
      if (count) get(count)
      else i32(bytes.length)
    }
    const start = () => {
      if (append) get(s.a.sym)
      else i32(0)
    }
    // Imported hosts can access raw globals. Validate both spans even when
    // they were not produced by a Veyra collection operation.
    if (count) {
      n()
      room(src)
      op(0x4b, 0x04, 0x40)
      stop(s.t, 'V3001', count, src.size, { buffer: src.name })
      op(0x0b)
    }
    if (append) {
      start()
      room(dest)
      op(0x4b, 0x04, 0x40)
      stop(s.t, 'V3001', s.a.sym, dest.size, { buffer: dest.name })
      op(0x0b)
    }
    n()
    room(dest)
    start()
    op(0x6b, 0x4b, 0x04, 0x40)
    stop(s.t, 'V3001', count ?? bytes.length, dest.size, { buffer: dest.name })
    op(0x0b)
    if (mod.fuel) {
      get(mod.fuel)
      n()
      op(0x48, 0x04, 0x40)
      i32(0)
      set(mod.fuel)
      stop(s.t, 'V3004')
      op(0x0b)
      get(mod.fuel)
      n()
      op(0x6b)
      set(mod.fuel)
    }
    if (src) {
      start()
      i32(dest.offset)
      op(0x6a)
      relativeBase(dest)
      i32(src.offset)
      relativeBase(src)
      n()
      op(0xfc, 0x0a, 0x00, 0x00)
    } else {
      for (let j = 0; j < bytes.length; j++) {
        start()
        relativeBase(dest)
        i32(bytes[j])
        op(0x3a, 0x00, ...u(dest.offset + j))
      }
    }
  }
  function assertStatement(s) {
    const x = s.test
    if (debug && x.kind === 'binary' && relation.includes(x.op)) {
      const a = tmp(x.a.ty),
        b = tmp(x.b.ty)
      expr(x.a)
      tee(a)
      expr(x.b)
      tee(b)
      arithmetic(x.a.ty, x.op)
      op(0x45, 0x04, 0x40)
      stop(
        s.t,
        s.t.big ? 'V3007' : s.t.random ? 'V3006' : s.t.collection ? 'V3005' : 'V3003',
        a,
        b,
        {
          op: x.op,
          ty: x.a.ty,
          collection: s.t.collection,
          random: s.t.random,
          big: s.t.big,
        },
      )
      op(0x0b)
    } else {
      expr(x)
      op(0x45, 0x04, 0x40)
      if (s.t?.big && mod.bigFault) {
        i32(s.t.big.site)
        set(mod.bigFault)
      }
      if (s.t?.random && mod.randomFault) {
        i32(s.t.random.site)
        set(mod.randomFault)
      }
      if (s.t?.collection && mod.collectionFault) {
        i32(s.t.collection.site)
        set(mod.collectionFault)
      }
      stop(s.t, 'V3003')
      op(0x0b)
    }
  }
  function tick() {
    if (!mod.fuel) return
    get(mod.fuel)
    i32(0)
    op(0x4c, 0x04, 0x40)
    stop(null, 'V3004')
    op(0x0b)
    get(mod.fuel)
    i32(1)
    op(0x6b)
    set(mod.fuel)
  }
  function checkedIndex(x) {
    expr(x.index)
    if (!x.proved || x.arr.flex) {
      // The unsigned comparison also rejects negative indices.
      const saved = tmp('int')
      tee(saved)
      room(x.arr)
      op(0x4f, 0x04, 0x40)
      stop(x.index.t, 'V3001', saved, x.arr.size, { buffer: x.arr.name ?? 'slice' })
      op(0x0b)
      get(saved)
    }
  }
  let streams
  function address(x, save = false) {
    const cell = streams?.cells.get(x)
    if (cell) {
      const { group } = cell
      get(group.pointer)
      const displacement = (cell.address - group.base + streams.lane * group.stride) | 0
      // The base and each destination are proven addresses in the same
      // buffer below 2 GiB. Wasm memory offsets are unsigned. A negative
      // displacement (for example a reverse scan) needs an i32 addition.
      if (displacement >= 0) return displacement
      i32(displacement)
      op(0x6a)
      return 0
    }
    if (x.cached && x.cached.addr) {
      get(x.cached.addr)
      return x.arr.offset
    }
    checkedIndex(x)
    if (x.arr.storage !== 'byte') {
      i32(getTy(x.ty))
      op(0x74)
    }
    if (save && !wide) {
      x.addr = tmp('int')
      tee(x.addr)
    }
    return x.arr.offset
  }
  function bitIndex(x) {
    if (x.cached && x.cached.bit) return x.cached.bit
    const n = tmp('int')
    checkedIndex(x)
    set(n)
    return n
  }
  function bitAddr(n) {
    get(n)
    i32(5)
    op(0x76)
    i32(2)
    op(0x74)
  }
  function load(x) {
    if (x.arr.kind === 'mask') {
      const n = bitIndex(x)
      bitAddr(n)
      op(0x28, 2, ...u(x.arr.offset))
      get(n)
      op(0x76)
      i32(1)
      op(0x71)
      return
    }
    if (wide && laneCols.has(x.arr)) return get(laneCols.get(x.arr))
    const held = streams?.cells.get(x)?.held
    if (held) return get(held)
    const offset = address(x)
    relativeBase(x.arr)
    if (wide) {
      simd(0, 4, ...u(x.arr.offset + delta))
      tee(column(x.arr))
    } else {
      if (x.arr.storage === 'byte') op(0x2d, 0, ...u(offset))
      else op(loadCode[x.ty], getTy(x.ty), ...u(offset))
      if (x.ty === 'bool') op(0x45, 0x45)
    }
  }
  function write(s) {
    const { a, x } = s
    if (a.kind === 'read') {
      expr(x)
      set(a.sym)
      return
    }
    if (a.arr.kind === 'mask') {
      const off = u(a.arr.offset),
        idx = (a.bit = bitIndex(a)),
        value = tmp('int')
      expr(x)
      set(value)
      // Read the word after evaluating the RHS, which could set a neighbouring bit.
      bitAddr(idx)
      bitAddr(idx)
      op(0x28, 2, ...off)
      i32(1)
      get(idx)
      op(0x74)
      i32(-1)
      op(0x73, 0x71)
      get(value)
      op(0x45, 0x45)
      get(idx)
      op(0x74, 0x72, 0x36, 2, ...off)
      return
    }
    if (wide) {
      expr(x)
      set(column(a.arr))
      dirty.add(a.arr)
      return
    }
    const off = u(address(a, s.compound))
    expr(x)
    if (a.arr.flex) {
      // A call on the right can move this buffer. Only the element index
      // survives across that call. Resolve its address after evaluation.
      const value = tmp(a.ty)
      set(value)
      relativeBase(a.arr)
      get(value)
    }
    if (a.arr.storage === 'byte') op(0x3a, 0, ...off)
    else op(storeCode[a.ty], getTy(a.ty), ...off)
  }
  function convert(x) {
    expr(x.x)
    const from = x.x.ty,
      ty = x.ty
    if (ty === 'bool') {
      lit(from, 0)
      arithmetic(from, '!=')
    } else if (ty === 'int') {
      if (from !== 'bool') op(0xfc, from === 'real' ? 0 : 2) // trunc_sat_s
    } else if (ty === 'real') op(from === 'double' ? 0xb6 : 0xb2)
    else op(from === 'real' ? 0xbb : 0xb7)
  }
  function builtin({ name, ty, args }) {
    const [x, y, z] = args
    const calc = n => arithmetic(ty, n)
    const constant = n => lit(ty, n)
    const minmax = n => {
      if (ty !== 'int') return calc(n)
      const l = tmp('int'),
        r = tmp('int')
      set(r)
      tee(l)
      get(r)
      get(l)
      get(r)
      calc(n === 'min' ? '<' : '>')
      op(0x1b)
    }
    // In a hot double-precision loop the constant side can never be NaN.
    // The computed side must have gone through arithmetic first. This
    // excludes raw signalling NaNs read directly from the host. A failed
    // ordered comparison returns the computed NaN, including its payload.
    if (
      streams?.ordered &&
      ty === 'double' &&
      (name === 'max' || name === 'min') &&
      (x.kind === 'num' || y.kind === 'num')
    ) {
      const [limit, operand] = x.kind === 'num' ? [x, y] : [y, x]
      if (
        Number.isFinite(limit.value) &&
        (operand.kind === 'binary' ||
          (operand.kind === 'builtin' && ['max', 'min', 'sqr', 'sqrt'].includes(operand.name)))
      ) {
        const v = tmp(ty)
        expr(limit)
        expr(operand)
        tee(v)
        get(v)
        expr(limit)
        // min(-0, +0) must return -0. max(+0, -0) must return +0.
        const inclusive = Object.is(limit.value, name === 'min' ? -0 : 0)
        calc(name === 'max' ? (inclusive ? '<=' : '<') : inclusive ? '>=' : '>')
        op(0x1b)
        return
      }
    }
    expr(x)
    switch (name) {
      case 'floatBits':
        op(0xbc)
        break
      case 'fromBits':
        op(0xbe)
        break
      case 'min':
      case 'max':
        expr(y)
        minmax(name)
        break
      case 'clamp':
        expr(y)
        minmax('max')
        expr(z)
        minmax('min')
        break
      case 'sat':
        constant(0)
        calc('max')
        constant(1)
        calc('min')
        break
      case 'sqr': {
        const a = temp(ty)
        tee(a)
        get(a)
        calc('*')
        break
      }
      case 'mix': {
        const a = temp(ty)
        tee(a)
        expr(y)
        get(a)
        calc('-')
        expr(z)
        calc('*')
        calc('+')
        break
      }
      case 'smooth': {
        const a = temp(ty)
        constant(0)
        calc('max')
        constant(1)
        calc('min')
        tee(a)
        get(a)
        calc('*')
        constant(3)
        constant(2)
        get(a)
        calc('*')
        calc('-')
        calc('*')
        break
      }
      case 'fract': {
        const a = temp(ty)
        tee(a)
        get(a)
        calc('floor')
        calc('-')
        break
      }
      case 'abs':
        if (ty === 'int') {
          const a = tmp('int')
          tee(a)
          get(a)
          i32(31)
          op(0x75, 0x73)
          get(a)
          i32(31)
          op(0x75, 0x6b)
        } else calc(name)
        break
      default:
        calc(name)
    }
  }
  // A fixed reduction tree is shared by vector and scalar builds. Each lane
  // accumulates its own subsequence before a pairwise horizontal reduction.
  function dot(x) {
    const { a, b, left, right, len } = x
    const lanes = len >= 4
    const useWide = lanes && mod.options.simd
    function base(arr, start) {
      const s = tmp('int')
      checkedIndex({
        arr: { size: arr.size - len + 1, name: arr.name + ' slice' },
        index: start,
        proved: start.kind === 'num',
      })
      i32(2)
      op(0x74)
      set(s)
      return s
    }
    const l = base(a, left),
      r = base(b, right),
      end = len - (len % 4)
    const p = tmp('int')
    const sums = useWide ? [tmp('v128')] : Array.from({ length: 4 }, () => tmp('real'))
    const total = tmp('real')
    i32(0)
    set(p)
    function loadPair(off, widePair) {
      for (const [ptr, arr] of [
        [l, a],
        [r, b],
      ]) {
        get(ptr)
        get(p)
        op(0x6a)
        if (widePair) simd(0, 2, ...u(arr.offset + off))
        else op(0x2a, 2, ...u(arr.offset + off))
      }
      if (widePair) simd(0xe6)
      else op(0x94)
    }
    if (lanes) {
      for (const v of sums) {
        lit('real', 0)
        if (useWide) simd(19)
        set(v)
      }
      op(0x03, 0x40)
      tick()
      sums.forEach((v, i) => {
        get(v)
        loadPair(i * 4, useWide)
        if (useWide) simd(0xe4)
        else op(0x92)
        set(v)
      })
      get(p)
      i32(16)
      op(0x6a)
      tee(p)
      i32(end * 4)
      op(0x49, 0x0d, 0, 0x0b)
      for (let j = 0; j < 4; j++) {
        if (useWide) {
          get(sums[0])
          simd(31, j)
        } else get(sums[j])
        if (j % 2 === 1) op(0x92)
      }
      op(0x92)
    } else lit('real', 0)
    set(total)
    for (let i = 0; i < len - end; i++) {
      get(total)
      loadPair(i * 4, false)
      op(0x92)
      set(total)
    }
    get(total)
  }
  function expr(x) {
    switch (x.kind) {
      case 'hold':
        expr(x.x)
        tee(x.sym)
        break
      case 'num':
        lit(x.ty, x.value)
        break
      case 'dot':
        dot(x)
        break
      case 'matrix':
        checkedIndex(x.parts[0])
        i32(x.parts[1].arr.size)
        op(0x6c)
        checkedIndex(x.parts[1])
        op(0x6a)
        break
      case 'read':
        if (wide && laneVars.has(x.sym)) get(laneVars.get(x.sym))
        else {
          get(x.sym)
          if (wide && x.ty === 'real') simd(19)
        }
        break
      case 'load':
        load(x)
        break
      case 'unary':
        if (x.op === '-' && x.ty === 'int') {
          i32(0)
          expr(x.x)
          op(0x6b)
        } else {
          expr(x.x)
          if (x.op === '!') op(0x45)
          else if (x.op === '~') {
            i32(-1)
            op(0x73)
          } else arithmetic(x.ty, 'neg')
        }
        break
      case 'binary':
        expr(x.a)
        if (x.op === '&&' || x.op === '||') {
          op(0x04, 0x7f)
          if (x.op === '&&') expr(x.b)
          else i32(1)
          op(0x05)
          if (x.op === '||') expr(x.b)
          else i32(0)
          op(0x0b)
        } else if (debug && x.ty === 'int' && (x.op === '/' || x.op === '%')) {
          const left = tmp('int'),
            right = tmp('int')
          tee(left)
          expr(x.b)
          tee(right)
          get(right)
          op(0x45)
          if (x.op === '/') {
            get(left)
            i32(-2147483648)
            op(0x46)
            get(right)
            i32(-1)
            op(0x46, 0x71, 0x72)
          }
          op(0x04, 0x40)
          stop(x.t, 'V3002', left, right, { op: x.op })
          op(0x0b)
          arithmetic('int', x.op)
        } else {
          expr(x.b)
          arithmetic(x.a.ty, x.op)
        }
        break
      case 'call': {
        if (x.order) {
          const locals = new Map()
          for (const i of x.order) {
            const l = tmp(x.args[i].ty)
            expr(x.args[i])
            set(l)
            locals.set(i, l)
          }
          x.args.forEach((v, i) => (locals.has(i) ? get(locals.get(i)) : expr(v)))
        } else x.args.forEach(expr)
        op(0x10, ...u(x.sym.index))
        break
      }
      case 'builtin':
        builtin(x)
        break
      case 'convert':
        convert(x)
        break
      case 'choose':
        expr(x.test)
        if (x.select && x.yes.pure && x.no.pure) {
          // The test may update a global or a buffer used by either arm.
          // Evaluate it exactly once before loading the candidate values.
          const condition = tmp('bool')
          set(condition)
          expr(x.yes)
          expr(x.no)
          get(condition)
          op(0x1b)
          break
        }
        op(0x04, codeOf[x.ty])
        expr(x.yes)
        op(0x05)
        expr(x.no)
        op(0x0b)
        break
      case 'match': {
        const l = tmp(x.key.ty)
        expr(x.key)
        set(l)
        for (const arm of x.arms) {
          if (arm.pat) {
            get(l)
            expr(arm.pat)
            arithmetic(x.key.ty, '==')
            op(0x04, codeOf[x.ty])
            expr(arm.value)
            op(0x05)
          } else expr(arm.value)
        }
        for (let i = 1; i < x.arms.length; i++) op(0x0b)
        break
      }
      case 'count': {
        const sum = tmp('int')
        i32(0)
        set(sum)
        words(x.mask, word => {
          get(sum)
          get(word)
          op(0x69, 0x6a)
          set(sum)
        })
        get(sum)
        break
      }
      default:
        throw Error(x.kind)
    }
  }
  // Loop over 32-bit words. Bits outside the declared logical length are unobservable.
  function words(mask, visit) {
    const p = tmp('int'),
      w = tmp('int'),
      last = ((mask.size - 1) >>> 5) * 4
    i32(0)
    set(p)
    op(0x02, 0x40, 0x03, 0x40)
    tick()
    get(p)
    op(0x28, 2, ...u(mask.offset))
    if (mask.size % 32) {
      i32(-1 >>> (32 - (mask.size % 32)))
      i32(-1)
      get(p)
      i32(last)
      op(0x46, 0x1b, 0x71)
    }
    set(w)
    visit(w, p)
    increment(p, 4)
    get(p)
    i32(last)
    op(0x4d, 0x0d, 0, 0x0b, 0x0b)
  }
  function bits(s) {
    words(s.mask, (w, p) => {
      op(0x02, 0x40, 0x03, 0x40)
      get(w)
      op(0x45, 0x0d, 1)
      get(p)
      i32(3)
      op(0x74)
      get(w)
      op(0x68, 0x6a)
      set(s.idx)
      get(w)
      get(w)
      i32(1)
      op(0x6b, 0x71)
      set(w)
      tick()
      statements(s.body, { cont: 0, stop: 3 })
      op(0x0c, 0, 0x0b, 0x0b)
    })
  }
  function maskset({ dest, value }) {
    const vec = mod.options.simd && !mod.options.fuel,
      step = vec ? 16 : 4,
      p = tmp('int')
    const length = vec ? dest.bytes : Math.ceil(dest.size / 32) * 4
    const unroll = !compact && !mod.options.fuel && length % (step * 4) === 0 ? 4 : 1
    function term(x, offset) {
      if (x.kind === 'mask') {
        get(p)
        const off = u(x.sym.offset + offset)
        if (vec) simd(0, 4, ...off)
        else op(0x28, 2, ...off)
      } else if (x.kind === 'not') {
        term(x.a, offset)
        if (vec) simd(77)
        else {
          i32(-1)
          op(0x73)
        }
      } else if (vec && x.kind === '&' && x.b.kind === 'not') {
        term(x.a, offset)
        term(x.b.a, offset)
        simd(79)
      } else {
        term(x.a, offset)
        term(x.b, offset)
        if (vec) simd({ '&': 78, '|': 80, '^': 81 }[x.kind])
        else op(intOps[x.kind])
      }
    }
    i32(0)
    set(p)
    op(0x03, 0x40)
    tick()
    for (let i = 0; i < unroll; i++) {
      const delta = step * i
      get(p)
      term(value, delta)
      const off = u(dest.offset + delta)
      if (vec) simd(11, 4, ...off)
      else op(0x36, 2, ...off)
    }
    get(p)
    i32(step * unroll)
    op(0x6a)
    tee(p)
    i32(length)
    op(0x49, 0x0d, 0, 0x0b)
    if (dest.size % 32) {
      const tail = u(dest.offset + ((dest.size - 1) >>> 5) * 4)
      i32(0)
      i32(0)
      op(0x28, 2, ...tail)
      i32(-1 >>> (32 - (dest.size % 32)))
      op(0x71, 0x36, 2, ...tail)
    }
    for (let i = Math.ceil(dest.size / 32) * 4; i < length; i += 4) {
      i32(0)
      i32(0)
      op(0x36, 2, ...u(dest.offset + i))
    }
  }
  // Values are packed only across independent rows. The last lane is copied
  // back for assigned scratch locals so a caller can inspect them after the loop.
  function reduce(s, upper) {
    const { final, shifted } = s.reduction,
      { idx } = s
    const prepared = compact ? null : wasmReductionInputs(s.reduction)
    const plan = prepared?.plan ?? s.reduction.plan
    const keep = !upper && !compact ? maskedTail(s, plan) : null
    const taps = !compact && !upper && !prepared ? neighbourhood(s, plan) : null
    const pointer = taps ? tmp('int') : null
    const reused = new Map()
    function prepareTaps() {
      expr(taps.first)
      i32(2)
      op(0x74)
      set(pointer)
      reused.clear()
    }
    if (taps) {
      prepareTaps()
      mod.optimizations.push({ kind: 'i32x4-taps', fn: f.name, size: taps.offsets.size })
    }
    if (keep && plan.length > keep.size)
      mod.optimizations.push({ kind: 'vector-liveness', fn: f.name, size: plan.length - keep.size })
    let baseShift = 0
    const stop = upper ? tmp('int') : null
    if (stop) {
      // Round the trip count down to four lanes, then restore the starting
      // index. Reject reversed ranges before subtracting. A positive trip
      // count may exceed INT_MAX, but the resulting stop is in [idx, upper].
      op(0x02, 0x40)
      if (shifted) {
        get(upper)
        get(idx)
        op(0x4c, 0x0d, 0)
      }
      get(upper)
      if (shifted) {
        get(idx)
        op(0x6b)
      }
      i32(-4)
      op(0x71)
      if (shifted) {
        get(idx)
        op(0x6a)
      }
      tee(stop)
      if (shifted) get(idx)
      else i32(0)
      op(0x4c, 0x0d, 0)
    }
    // Nothing crosses the empty-range guard. The scalar tail below
    // continues to use the original addresses and expression order.
    if (prepared) {
      for (const [x, input] of prepared.inputs) {
        if (input.scalar) {
          input.local = tmp('v128')
          expr(input.scalar)
          simd(17)
        } else {
          input.local = tmp('int')
          expr(x.index)
          i32(2)
          op(0x74)
          if (x.arr.offset) {
            i32(x.arr.offset)
            op(0x6a)
          }
        }
        set(input.local)
      }
      mod.optimizations.push({ kind: 'i32x4-inputs', fn: f.name, size: prepared.inputs.size })
    }
    const carry = new Map()
    for (const { value } of plan)
      if (value.kind === 'edge') {
        const local = tmp('v128')
        carry.set(value, local)
        get(value.previous)
        op(0x45, 0x45)
        simd(17)
        set(local)
      }
    const registers = plan.map(() => tmp('v128')),
      end = upper ? 0 : s.end.value - ((s.end.value - s.start.value) % 4)
    const vop = {
      '+': 174,
      '-': 177,
      '*': 181,
      '&': 78,
      '|': 80,
      '^': 81,
      '<<': 171,
      '>>': 172,
      '>>>': 173,
      '==': 55,
      '!=': 56,
      '<': 57,
      '>': 59,
      '<=': 61,
      '<=u': 62,
      '>=': 63,
      min: 182,
      max: 184,
      abs: 160,
    }
    function vector(x) {
      const input = prepared?.inputs.get(x)
      if (input?.scalar) return get(input.local)
      switch (x.kind) {
        case 'edge': {
          const values = registers[x.flag]
          get(values)
          get(carry.get(x))
          get(values)
          // Previous lane 3, then current lanes 0, 1, 2. Flags are 0 or 1.
          simd(13, ...Array.from({ length: 16 }, (_, i) => 12 + i))
          simd(79)
          get(values)
          set(carry.get(x))
          return
        }
        case 'slot':
          get(registers[x.slot])
          return
        case 'num':
          i32(x.ty === 'bool' ? -x.value : x.value)
          simd(17)
          return
        case 'read':
          get(x.sym)
          if (x.ty === 'bool') {
            i32(-1)
            op(0x6c)
          }
          simd(17)
          return
        case 'gather': {
          const base = input?.local ?? tmp('int')
          if (!input) {
            expr(x.index)
            i32(2)
            op(0x74)
            set(base)
          }
          // load32_lane takes an address below the running vector. Each
          // lane reads exactly one proven element of the original range.
          for (let lane = 0; lane < 4; lane++) get(base)
          const offset = input ? 0 : x.arr.offset + baseShift * x.step * 4
          simd(92, 2, ...u(offset))
          for (let lane = 1; lane < 4; lane++) simd(86, 2, ...u(offset + lane * x.step * 4), lane)
          return
        }
        case 'broadcast':
          load(x)
          simd(17)
          return
        case 'induction':
          get(idx)
          if (baseShift) {
            i32(baseShift)
            op(0x6a)
          }
          simd(17)
          simd(12, 0, 0, 0, 0, 1, 0, 0, 0, 2, 0, 0, 0, 3, 0, 0, 0)
          simd(174)
          return
        case 'load':
          if (taps) {
            const displacement = taps.offsets.get(x) + baseShift * 4
            if (reused.has(displacement)) return get(reused.get(displacement))
            get(pointer)
            simd(0, 2, ...u(taps.array.offset + displacement))
            if (s.reduction.search) return
            const stored = tmp('v128')
            tee(stored)
            reused.set(displacement, stored)
            return
          }
          if (input) {
            get(input.local)
            simd(0, 2, 0)
            return
          }
          expr(x.index)
          if (x.arr.storage === 'byte') {
            // Load exactly four bytes. Widen unsigned first to i16 and then i32.
            simd(92, 0, ...u(x.arr.offset + baseShift))
            simd(137)
            simd(169)
          } else {
            i32(2)
            op(0x74)
            simd(0, 2, ...u(x.arr.offset + baseShift * 4))
          }
          return
        case 'unary':
          vector(x.x)
          simd(x.op === '-' ? 161 : 77)
          return
        case 'convert':
          vector(x.x)
          simd(161)
          return
        case 'quotient': {
          // Truncate signed division toward zero, including INT_MIN.
          const original = tmp('v128')
          vector(x.value)
          set(original)
          if (x.remainder) get(original)
          if (x.factor != null) {
            const factor = tmp('v128')
            i32(x.factor)
            simd(17)
            set(factor)
            for (const instruction of [220, 221]) {
              get(original)
              get(factor)
              simd(instruction)
            }
            simd(13, 4, 5, 6, 7, 12, 13, 14, 15, 20, 21, 22, 23, 28, 29, 30, 31)
            // The stored reciprocal is signed. Adding the dividend to
            // the high half restores the missing 2^32 coefficient.
            get(original)
            simd(174)
            i32(x.shift)
            simd(172)
            get(original)
            i32(31)
            simd(173)
            simd(174)
          } else {
            get(original)
            get(original)
            i32(31)
            simd(172)
            i32(32 - x.shift)
            simd(173)
            simd(174)
            i32(x.shift)
            simd(172)
          }
          if (x.remainder) {
            i32(x.d)
            simd(17)
            simd(181)
            simd(177)
          }
          return
        }
        case 'binary':
          vector(x.a)
          if (x.op === '<<' || x.op === '>>' || x.op === '>>>') i32(x.b.value)
          else vector(x.b)
          simd(vop[x.op])
          return
        case 'builtin':
          vector(x.args[0])
          if (x.name === 'sqr') {
            const saved = tmp('v128')
            tee(saved)
            get(saved)
            simd(181)
          } else if (x.name === 'popcnt') {
            simd(98)
            simd(125)
            simd(127)
          } else {
            if (x.args[1]) vector(x.args[1])
            simd(vop[x.name])
          }
          return
        case 'choose':
          vector(x.yes)
          vector(x.no)
          vector(x.test)
          simd(82)
          return
        default:
          throw Error('Missing reduction instruction ' + x.kind)
      }
    }
    // Independent stripes break a long integer dependency chain. Scratch
    // values and transition state still advance in source order. No floating
    // expression uses this transformation.
    const span = upper ? 0 : end - s.start.value
    const sums = plan.filter(p => p.op)
    const narrow =
      !compact &&
      span >= 256 &&
      span % 64 === 0 &&
      plan.length <= 4 &&
      !s.reduction.write &&
      sums.length === 1 &&
      sums[0].op === '+' &&
      sums[0].value.kind === 'builtin' &&
      sums[0].value.name === 'popcnt'
    const stripeCount =
      compact || narrow || s.reduction.search
        ? 1
        : taps && span >= 48 && span % 12 === 0 && plan.length <= 18
          ? 3
          : span >= 128 && span % 16 === 0 && plan.length <= 6
            ? 4
            : span >= 64 && span % 8 === 0 && plan.length <= 9
              ? 2
              : 1
    const stripes = Array.from({ length: stripeCount }, (_, i) =>
      i === 0 ? registers : plan.map(v => (v.op ? tmp('v128') : registers[v.slot])),
    )
    for (const stripe of stripes)
      for (const { op: name, dest, slot } of plan)
        if (name) {
          if (name === '+' || name === '^' || name === '|') i32(0)
          else get(dest)
          simd(17)
          set(stripe[slot])
        }
    op(0x03, 0x40)
    if (narrow) {
      // A byte has at most eight set bits. Sixteen consecutive vectors
      // fit in unsigned bytes (16 * 8 = 128), so widen only once per block.
      const totals = Array.from({ length: 4 }, () => tmp('v128'))
      for (let j = 0; j < 16; j++) {
        baseShift = j * 4
        for (const v of plan) {
          if (!v.op) {
            vector(v.value)
            set(registers[v.slot])
            continue
          }
          if (j >= 4) get(totals[j & 3])
          vector(v.value.args[0])
          simd(98)
          if (j >= 4) simd(110)
          set(totals[j & 3])
        }
      }
      baseShift = 0
      const total = registers[sums[0].slot]
      get(total)
      for (let j = 0; j < 4; j += 2) {
        get(totals[j])
        get(totals[j + 1])
        simd(110)
      }
      simd(110)
      simd(125)
      simd(127)
      simd(174)
      set(total)
      mod.optimizations.push({ kind: 'packed-popcnt', fn: f.name, size: span })
    } else
      for (const [j, stripe] of stripes.entries()) {
        // Each widened load has a proven unit stride. Use the static memory
        // offset instead of creating a chain of additions to the index.
        baseShift = j * 4
        for (const { op: name, slot, value, write } of plan) {
          if (keep && !keep.has(slot)) continue
          if (write) {
            get(idx)
            i32(2)
            op(0x74)
            vector(value)
            simd(11, 2, ...u(write.arr.offset + baseShift * 4))
            continue
          }
          if (name) get(stripe[slot])
          // A true comparison is an all-ones vector lane. Subtracting
          // this mask adds one directly, without materialising a vector of ones.
          if (name === '+' && value.kind === 'convert') {
            vector(value.x)
            simd(vop['-'])
          } else {
            vector(value)
            if (name) simd(vop[name])
          }
          set(stripe[slot])
        }
      }
    baseShift = 0
    if (prepared)
      for (const input of prepared.inputs.values())
        if (!input.scalar) increment(input.local, 16 * input.step)
    if (taps) increment(pointer, narrow ? 256 : 16 * stripeCount)
    get(idx)
    i32(narrow ? 64 : 4 * stripeCount)
    op(0x6a)
    tee(idx)
    if (stop) get(stop)
    else i32(end)
    op(0x48, 0x0d, 0, 0x0b)
    if (keep) {
      // Only a fixed, pure, read-only reduction with an unconditional
      // overwrite of each scratch local. Recompute the final four values,
      // but ignore lanes already counted by the vector loop above.
      const tail = s.end.value - end
      i32(s.end.value - 4)
      set(idx)
      if (taps) prepareTaps()
      for (const { op: name, slot, value } of plan) {
        if (name) get(registers[slot])
        vector(value)
        if (name) {
          if (['+', '|', '^'].includes(name)) {
            simd(12, ...Array.from({ length: 16 }, (_, i) => (i >= 16 - 4 * tail ? 255 : 0)))
            simd(78)
          } else {
            get(registers[slot])
            simd(12, ...Array.from({ length: 16 }, (_, i) => (i >= 16 - 4 * tail ? 255 : 0)))
            simd(82)
          }
          simd(vop[name])
        }
        set(registers[slot])
      }
      i32(s.end.value)
      set(idx)
      mod.optimizations.push({ kind: 'i32x4-last', fn: f.name, size: tail })
    }
    for (const { op: name, dest, slot } of plan)
      if (name) {
        if (stripes.length > 1) {
          if (stripes.length === 3) {
            get(stripes[0][slot])
            get(stripes[2][slot])
            simd(vop[name])
            set(stripes[0][slot])
          }
          for (let offset = stripes.length >> 1; offset > 0; offset >>= 1) {
            for (let i = 0; i < offset; i++) {
              get(stripes[i][slot])
              get(stripes[i + offset][slot])
              simd(vop[name])
              set(stripes[i][slot])
            }
          }
        }
        if (name === 'min' || name === 'max') {
          // Pair adjacent lanes, then pair the two halves.
          const acc = registers[slot]
          for (const perm of [
            [1, 0, 3, 2],
            [2, 3, 0, 1],
          ]) {
            get(acc)
            get(acc)
            get(acc)
            simd(13, ...perm.flatMap(j => [0, 1, 2, 3].map(b => j * 4 + b)))
            simd(vop[name])
            set(acc)
          }
          get(acc)
          simd(27, 0)
        } else {
          get(dest)
          for (let lane = 0; lane < 4; lane++) {
            get(registers[slot])
            simd(27, lane)
            op(intOps[name])
          }
        }
        set(dest)
      }
    for (const { dest, slot } of final) {
      get(registers[slot])
      simd(27, 3)
      set(dest)
    }
    if (stop) op(0x0b)
    return !!keep || (!stop && end === s.end.value)
  }
  function tiled(s) {
    const { idx } = s
    const { a, b, c, acc, lanes, blocks, width, k, end, initial, expose, depth } = s.tile
    const real = lanes === 4,
      shift = real ? 2 : 3,
      splat = real ? 19 : 20
    const sums = Array.from({ length: blocks }, () => tmp('v128')),
      left = tmp('v128'),
      ptr = tmp('int')
    op(0x03, 0x40)
    for (const sum of sums) {
      expr(initial)
      simd(splat)
      set(sum)
    }
    i32(0)
    set(depth)
    op(0x03, 0x40)
    load(a)
    simd(splat)
    set(left)
    expr(b.index)
    i32(shift)
    op(0x74)
    set(ptr)
    for (const [j, sum] of sums.entries()) {
      get(sum)
      get(left)
      get(ptr)
      simd(0, shift, ...u(b.arr.offset + 16 * j))
      simd(real ? 0xe6 : 0xf2)
      simd(real ? 0xe4 : 0xf0)
      set(sum)
    }
    get(depth)
    i32(1)
    op(0x6a)
    tee(depth)
    i32(k)
    op(0x48, 0x0d, 0, 0x0b)
    expr(c.index)
    i32(shift)
    op(0x74)
    set(ptr)
    for (const [j, sum] of sums.entries()) {
      get(ptr)
      get(sum)
      simd(11, shift, ...u(c.arr.offset + 16 * j))
    }
    if (expose) {
      get(sums.at(-1))
      simd(real ? 31 : 33, lanes - 1)
      set(acc)
    }
    get(idx)
    i32(width)
    op(0x6a)
    tee(idx)
    i32(end)
    op(0x48, 0x0d, 0, 0x0b)
    return end === s.end.value
  }
  function floatMap({ idx, floatRows: { type, lanes, blocks, steps, locals, addresses, limit } }) {
    const shift = type === 'real' ? 2 : 3
    const extract = type === 'real' ? 31 : 33
    const splat = type === 'real' ? 19 : 20
    const slots = steps.map(() => tmp('v128'))
    let offset = 0
    function address(cell) {
      expr(cell.at)
      i32(shift)
      op(0x74)
    }
    function vector(x) {
      if (x.slot != null) get(slots[x.slot])
      else if (x.scalar) {
        expr(x.scalar)
        simd(splat)
      } else if (x.load) {
        address(x.load)
        if (x.load.broadcast) {
          op(loadCode[type], shift, ...u(x.load.arr.offset))
          simd(splat)
        } else simd(0, shift, ...u(x.load.arr.offset + offset))
      } else {
        for (const arg of x.args) vector(arg)
        if (x.op === 'sqr') {
          const value = tmp('v128')
          tee(value)
          get(value)
        }
        const code = wideOps[x.op === 'sqr' ? '*' : x.op]
        if (code == null) throw Error('Missing float SIMD operation ' + x.op)
        simd(code + (type === 'real' ? 0 : 12))
      }
    }
    op(0x03, 0x40)
    for (let j = 0; j < blocks; j++) {
      offset = j * 16
      for (const [k, { value, target, sum, combine }] of steps.entries()) {
        if (target) address(target)
        vector(value)
        if (target) {
          tee(slots[k])
          simd(11, shift, ...u(target.arr.offset + offset))
        } else set(slots[k])
        if (sum) {
          get(sum)
          for (let lane = 0; lane < lanes; lane++) {
            get(slots[k])
            simd(extract, lane)
            arithmetic(type, combine)
          }
          set(sum)
        }
      }
    }
    get(idx)
    i32(blocks * lanes)
    op(0x6a)
    tee(idx)
    i32(limit)
    op(0x48, 0x0d, 0, 0x0b)
    for (const [sym, { slot }] of locals) {
      get(slots[slot])
      simd(extract, lanes - 1)
      set(sym)
    }
    if (addresses.size) {
      i32(limit - 1)
      set(idx)
      for (const [sym, { expr: x }] of addresses) {
        expr(x)
        set(sym)
      }
      i32(limit)
      set(idx)
    }
    return limit
  }
  function findBest({ idx, start, bestRow: { min, best, at, values, filter, limit } }) {
    const value = tmp('v128'),
      key = tmp('v128'),
      next = tmp('v128'),
      index = tmp('v128')
    const blocks = !compact && (limit - start.value) % 16 === 0 ? 4 : 1
    function row(array, j) {
      get(idx)
      i32(2)
      op(0x74)
      simd(0, 2, ...u(array.offset + 16 * j))
    }
    function horizontal(local, instruction) {
      for (const perm of [
        [1, 0, 3, 2],
        [2, 3, 0, 1],
      ]) {
        get(local)
        get(local)
        get(local)
        simd(13, ...perm.flatMap(j => [0, 1, 2, 3].map(b => j * 4 + b)))
        simd(instruction)
        set(local)
      }
    }
    get(best)
    simd(17)
    set(value)
    i32(2147483647)
    simd(17)
    set(key)
    get(idx)
    simd(17)
    simd(12, 0, 0, 0, 0, 1, 0, 0, 0, 2, 0, 0, 0, 3, 0, 0, 0)
    simd(174)
    set(index)
    op(0x03, 0x40)
    for (let j = 0; j < blocks; j++) {
      row(values, j)
      if (filter) {
        i32(min ? 2147483647 : -2147483648)
        simd(17)
        row(filter.arr, j)
        i32(filter.value)
        simd(17)
        simd(filter.eq ? 55 : 56)
        simd(82)
      }
      set(next)
      get(index)
      get(key)
      get(next)
      get(value)
      simd(min ? 57 : 59)
      simd(82)
      set(key)
      get(next)
      get(value)
      simd(min ? 182 : 184)
      set(value)
      get(index)
      i32(4)
      simd(17)
      simd(174)
      set(index)
    }
    get(idx)
    i32(4 * blocks)
    op(0x6a)
    tee(idx)
    i32(limit)
    op(0x48, 0x0d, 0, 0x0b)
    get(value)
    set(next)
    horizontal(value, min ? 182 : 184)
    get(value)
    simd(27, 0)
    set(best)
    // Keep only indices that belong to the best value. The sentinel
    // INT_MAX is greater than every index of an exclusive i32 range.
    get(key)
    i32(2147483647)
    simd(17)
    get(next)
    get(value)
    simd(55)
    simd(82)
    set(key)
    horizontal(key, 182)
    get(key)
    simd(27, 0)
    get(at)
    get(key)
    simd(27, 0)
    i32(2147483647)
    op(0x47, 0x1b)
    set(at)
  }
  function accumulateColumns({ idx, start, end, body, columns: { adjacent, type, blocks } }) {
    const [inner] = body
    const packed = inner.body.map(({ a, x }) => ({
      arr: a.arr,
      value: x.b,
      update: x.op,
      registers: Array.from({ length: blocks }, () => tmp('v128')),
    }))
    const shift = getTy(type)
    const splat = type === 'double' ? 20 : 19
    const operation = name => simd(wideOps[name] + (type === 'double' ? 12 : 0))
    function vector(x, offset) {
      if (x.kind === 'binary') {
        vector(x.a, offset)
        vector(x.b, offset)
        operation(x.op)
      } else if (adjacent.has(x)) {
        expr(x.index)
        i32(shift)
        op(0x74)
        simd(0, shift, ...u(x.arr.offset + offset))
      } else {
        expr(x)
        simd(splat)
      }
    }
    for (const p of packed)
      for (const [k, reg] of p.registers.entries()) {
        i32(0)
        simd(0, shift, ...u(p.arr.offset + 16 * k))
        set(reg)
      }
    // The column index in each input expression is zero. Its displacement
    // comes from the current group of lanes, in whole 16-byte vectors.
    i32(0)
    set(inner.idx)
    expr(start)
    set(idx)
    op(0x03, 0x40)
    for (let k = 0; k < blocks; k++)
      for (const p of packed) {
        get(p.registers[k])
        vector(p.value, k * 16)
        operation(p.update)
        set(p.registers[k])
      }
    get(idx)
    i32(1)
    op(0x6a)
    tee(idx)
    expr(end)
    op(0x48, 0x0d, 0, 0x0b)
    for (const p of packed)
      for (const [k, reg] of p.registers.entries()) {
        i32(0)
        get(reg)
        simd(11, shift, ...u(p.arr.offset + 16 * k))
      }
  }
  function streamRange(s, limit) {
    if (debug || mod.fuel || f.kernel || compact || mod.options.optimize === false) return false
    streams = addressStreams(s)
    if (!streams) return false
    const { idx, start, end } = s
    const { groups, cells, steps } = streams
    if (streams.ordered) mod.optimizations.push({ kind: 'ordered-blocks', fn: f.name, size: steps })
    mod.optimizations.push({ kind: 'address-streams', fn: f.name, size: groups.length })
    op(0x02, 0x40)
    // Both endpoints have already been evaluated. Do not fetch an
    // invariant cell if this range has no iterations.
    if (start.kind !== 'num' || end.kind !== 'num') {
      get(idx)
      limit()
      op(0x4e, 0x0d, 0)
    }
    for (const group of groups) {
      const terms = group.stride ? [[idx, group.stride], ...group.terms] : group.terms
      for (const [i, [sym, scale]] of terms.entries()) {
        get(sym)
        if (scale !== 1) {
          i32(scale)
          op(0x6c)
        }
        if (i) op(0x6a)
      }
      if (!terms.length || group.base) {
        i32(group.base)
        if (terms.length) op(0x6a)
      }
      group.pointer = tmp('int')
      set(group.pointer)
    }
    for (const [x, cell] of cells) {
      if (!cell.fixed) continue
      load(x)
      cell.held = tmp(x.ty)
      set(cell.held)
    }
    op(0x03, 0x40)
    for (let lane = 0; lane < steps; lane++) {
      streams.lane = lane
      if (lane) increment(idx, 1)
      statements(s.body)
    }
    for (const group of groups)
      if (group.stride) increment(group.pointer, Math.imul(steps, group.stride))
    get(idx)
    i32(1)
    op(0x6a)
    tee(idx)
    limit()
    op(0x48, 0x0d, 0, 0x0b, 0x0b)
    streams = undefined
    return true
  }
  // Fill a fixed integer slice with its indices, without re-materialising
  // a scalar address and a scalar value for every cell.
  function fillIndices(s) {
    const { idx, start, end, body } = s
    if (
      !mod.options.simd ||
      mod.options.optimize === false ||
      compact ||
      debug ||
      mod.fuel ||
      s.inclusive ||
      s.reduction ||
      s.tile ||
      s.pointwise ||
      s.vector ||
      s.blit ||
      s.floatRows ||
      s.bestRow ||
      start.kind !== 'num' ||
      end.kind !== 'num' ||
      start.value < 0 ||
      end.value - start.value < 64 ||
      (end.value - start.value) % 4 ||
      body.length !== 1
    )
      return false
    const store = body[0]
    if (store.kind !== 'set' || store.transfer || store.x.kind !== 'read' || store.x.sym !== idx)
      return false
    const dest = store.a
    if (
      dest.kind !== 'load' ||
      dest.arr.kind !== 'buffer' ||
      dest.arr.storage === 'byte' ||
      dest.arr.flex ||
      dest.ty !== 'int' ||
      dest.index.kind !== 'read' ||
      dest.index.sym !== idx ||
      !dest.proved ||
      dest.arr.size < end.value
    )
      return false
    const lanes = tmp('v128'),
      ptr = tmp('int'),
      n = end.value - start.value
    const groups = n % 16 === 0 ? 4 : 1
    i32(start.value * 4)
    set(ptr)
    simd(
      12,
      ...Array.from({ length: 16 }, (_, i) => ((start.value + (i >> 2)) >>> (8 * (i & 3))) & 255),
    )
    set(lanes)
    op(0x03, 0x40)
    for (let j = 0; j < groups; j++) {
      get(ptr)
      get(lanes)
      if (j) {
        i32(j * 4)
        simd(17)
        simd(174)
      }
      simd(11, 2, ...u(dest.arr.offset + j * 16))
    }
    get(lanes)
    i32(4 * groups)
    simd(17)
    simd(174)
    set(lanes)
    get(ptr)
    i32(16 * groups)
    op(0x6a)
    tee(ptr)
    i32(end.value * 4)
    op(0x49, 0x0d, 0, 0x0b)
    i32(end.value)
    set(idx)
    mod.optimizations.push({ kind: 'i32x4-index-fill', fn: f.name, size: n })
    return true
  }
  // Count a run across a 32-lane boundary. An all-one word extends the
  // earlier run. Otherwise ctz/clz of the complement give the prefix and
  // suffix. Each intersection with a shifted copy removes one member of
  // every run, so the longest run inside the word dies last.
  function runs(s) {
    const { arr, run, best, shift, invert } = s.runs
    const base = tmp('int'),
      mask = tmp('int'),
      pending = tmp('int'),
      inner = tmp('int')
    i32(s.start.value * 4)
    set(base)
    op(0x03, 0x40)
    for (let i = 0; i < 8; i++) {
      get(base)
      simd(0, 2, ...u(arr.offset + i * 16))
      if (shift) {
        i32(shift)
        simd(171)
      }
      // Signed narrowing preserves the sign bit even on saturation.
      // Pack four groups of four i32 lanes to collect sixteen signs.
      if (i % 2 !== 0) simd(133)
      if (i % 4 === 3) {
        simd(101)
        simd(100)
        if (i >= 4) {
          i32(16)
          op(0x74, 0x72)
        }
      }
    }
    if (invert) {
      i32(-1)
      op(0x73)
    }
    tee(mask)
    i32(-1)
    op(0x46, 0x04, 0x40)
    increment(run, 32)
    get(run)
    set(inner)
    op(0x05)
    get(mask)
    i32(-1)
    op(0x73, 0x68)
    get(run)
    op(0x6a)
    set(pending)
    get(mask)
    i32(-1)
    op(0x73, 0x67)
    set(run)
    i32(0)
    set(inner)
    op(0x02, 0x40)
    get(mask)
    op(0x45, 0x0d, 0)
    op(0x03, 0x40)
    increment(inner, 1)
    get(mask)
    get(mask)
    i32(1)
    op(0x74, 0x71)
    tee(mask)
    op(0x0d, 0, 0x0b, 0x0b)
    get(inner)
    get(pending)
    get(inner)
    get(pending)
    op(0x4a, 0x1b)
    set(inner)
    op(0x0b)
    get(inner)
    get(best)
    get(inner)
    get(best)
    op(0x4a, 0x1b)
    set(best)
    get(base)
    i32(128)
    op(0x6a)
    tee(base)
    i32(4 * s.end.value)
    op(0x49, 0x0d, 0, 0x0b)
    i32(s.end.value)
    set(s.idx)
    mod.optimizations.push({
      kind: 'i32x4-bit-runs',
      fn: f.name,
      size: s.end.value - s.start.value,
    })
  }
  function range(s) {
    if (s.fillRun) return emitRun(s, { tmp, op, get, set, tee, expr, i32, simd, u })
    if (s.runs) return runs(s)
    if (fillIndices(s)) return
    if (s.columns) return accumulateColumns(s)
    if (
      mod.options.simd &&
      !debug &&
      !mod.fuel &&
      !compact &&
      mod.options.optimize !== false &&
      !f.kernel &&
      !s.vector &&
      !s.tile &&
      !s.reduction &&
      !s.bestRow &&
      !s.floatRows &&
      !s.blit &&
      !s.pointwise
    ) {
      const plans = scanPlan(s)
      if (plans) {
        mod.optimizations.push({
          kind: 'i32x4-prefix',
          fn: f.name,
          size: s.end.value - s.start.value,
        })
        emitScan(plans, { tmp, i32, op, simd, get, set, tee, u })
        i32(s.end.value)
        set(s.idx)
        return
      }
    }
    const { idx, start, end, inclusive } = s
    if (s.blit) {
      const { src, dest, bytes, at, from, byte } = s.blit
      i32(dest.offset + at)
      if (src) {
        i32(src.offset + from)
        i32(bytes)
        op(0xfc, 10, 0, 0)
      } else {
        i32(byte)
        i32(bytes)
        op(0xfc, 11, 0)
      }
      return
    }
    expr(start)
    set(idx)
    if (
      s.lags &&
      emitLags(s, { tmp, op, get, set, tee, expr, i32, simd, statements, u, arithmetic, increment })
    )
      return
    if (s.histogram) wasmHistogram(s, { tmp, op, get, set, tee, i32, simd, u })
    if (s.floatRows && floatMap(s) === end.value) return
    if (s.bestRow) {
      findBest(s)
      if (s.bestRow.limit === s.end.value) return
    }
    if (s.tile && tiled(s)) return
    let upper
    if (end.kind !== 'num' || s.reduction?.variable) {
      upper = tmp('int')
      expr(end)
      set(upper)
    }
    if (s.reduction && reduce(s, upper)) return
    const limit = () => (upper ? get(upper) : i32(end.value))
    if (streamRange(s, limit)) return
    if (s.vector) {
      const n = end.value - (end.value % 4)
      const unroll = !compact && n % 8 === 0 && s.body.length <= 12 && !mod.fuel ? 2 : 1
      wide = true
      op(0x03, 0x40)
      tick()
      for (let j = 0; j < unroll; j++) {
        delta = j * 16
        laneVars = new Map()
        laneCols = new Map()
        dirty = new Set()
        statements(s.body)
        for (const arr of dirty) {
          get(idx)
          i32(2)
          op(0x74)
          get(column(arr))
          simd(11, 4, ...u(arr.offset + delta))
        }
      }
      get(idx)
      i32(4 * unroll)
      op(0x6a)
      tee(idx)
      i32(n)
      op(0x49, 0x0d, 0, 0x0b)
      wide = false
      delta = 0
      if (n === end.value) return
    }
    op(0x02, 0x40, 0x03, 0x40)
    get(idx)
    limit()
    op(inclusive ? 0x4a : 0x4e, 0x0d, 1)
    tick()
    op(0x02, 0x40)
    statements(s.body, { cont: 0, stop: 2 })
    op(0x0b)
    if (inclusive) {
      get(idx)
      limit()
      op(0x46, 0x0d, 1)
    } // no overflow at INT_MAX
    increment(idx, 1)
    op(0x0c, 0, 0x0b, 0x0b)
  }
  function sweep({
    sym,
    forward,
    test,
    margin,
    search,
    arr,
    needle,
    value,
    blocks,
    adjust,
    op: change,
    comparison,
  }) {
    const cache = new Map()
    function prepare(x) {
      if (x?.scalar) {
        const id = tmp('v128')
        expr(x.scalar)
        simd(17)
        set(id)
        cache.set(x, id)
      } else if (x?.l) {
        prepare(x.l)
        prepare(x.r)
      }
    }
    const find = search ? { scalar: needle } : null
    prepare(find ?? value)
    const scalar = adjust ? { scalar: adjust } : null
    if (scalar) prepare(scalar)
    let offset = 0
    function lane(x) {
      if (x.scalar) {
        get(cache.get(x))
      } else if (x.vector) {
        expr(x.vector.index)
        i32(2)
        op(0x74)
        simd(0, 2, ...u(x.vector.arr.offset + offset))
      } else {
        lane(x.l)
        lane(x.r)
        simd({ '+': 174, '-': 177, '*': 181, '&': 78, '|': 80, '^': 81, min: 182, max: 184 }[x.op])
      }
    }
    for (const n of blocks > 1 ? [blocks, 1] : [1]) {
      const width = n * 4
      op(0x02, 0x40, 0x03, 0x40)
      get(sym)
      expr(test.b)
      i32(margin + (forward ? -1 : 1) * (width - 4))
      op(0x6a, forward ? 0x4a : 0x48, 0x0d, 1)
      if (!forward) increment(sym, 1 - width)
      // Gather the complete block before writing. A descending traversal
      // may read an earlier address inside the block with any displacement.
      const values = []
      for (let j = 0; j < n; j++) {
        offset = j * 16
        if (search) {
          get(sym)
          i32(2)
          op(0x74)
          simd(0, 2, ...u(arr.offset + offset))
          if (scalar) {
            lane(scalar)
            simd({ '+': 174, '-': 177, '&': 78, '|': 80, '^': 81 }[change])
          }
          lane(find)
          simd(
            comparison
              ? { '>': 61, '>=': 57, '<': 63, '<=': 59, '==': 56, '!=': 55 }[comparison]
              : 55,
          )
          if (j) simd(80)
        } else {
          lane(value)
          const local = tmp('v128')
          set(local)
          values.push(local)
        }
      }
      if (search) {
        simd(83)
        op(0x0d, 1)
      }
      for (const [j, id] of values.entries()) {
        get(sym)
        i32(2)
        op(0x74)
        get(id)
        simd(11, 2, ...u(arr.offset + j * 16))
      }
      increment(sym, forward ? width : -1)
      op(0x0c, 0, 0x0b, 0x0b)
    }
  }
  function statements(body, labels) {
    const outer = current
    for (const s of body) {
      current = s
      if (debug?.frame != null) {
        // Record user statements. Expensive library loops are represented by
        // their public operations, with the result observed at the return.
        if (!f.generated || (s.kind === 'return' && /_(train|mesh|pack|unpack)$/.test(f.name))) {
          const site = debug.site(f, s, s.t, 'V0000', { kind: s.kind })
          i32(site)
          op(0x10, ...u(debug.step), 0x04, 0x40)
          for (const [, v] of (s.visible || []).slice(0, 32)) {
            argument(v)
            op(0x10, ...u(debug.value))
          }
          i32(site)
          op(0x10, ...u(debug.frame), 0x0b)
        }
      } else if (debug) {
        const site = debug.site(f, s, s.t, 'V0000')
        i32(site)
        op(0x10, ...u(debug.step), 0x04, 0x40)
        stop(s.t, null, 0, 0, {}, site)
        op(0x0b)
      }
      switch (s.kind) {
        case 'init':
          expr(s.x)
          if (wide) {
            const l = tmp('v128')
            laneVars.set(s.sym, l)
            set(l)
          } else set(s.sym)
          break
        case 'assert':
          assertStatement(s)
          break
        case 'set':
          if (s.transfer) transfer(s)
          write(s)
          break
        case 'maskset':
          maskset(s)
          break
        case 'pair':
          expr(s.x)
          expr(s.y)
          set(s.b.sym)
          set(s.a.sym)
          break
        case 'discard':
          expr(s.x)
          if (s.x.ty !== 'void') op(0x1a)
          break
        case 'return':
          if (s.x) expr(s.x)
          op(0x0f)
          break
        case 'branch': {
          const child = labels && { cont: labels.cont + 1, stop: labels.stop + 1 }
          expr(s.test)
          if (s.negate) op(0x45)
          op(0x04, 0x40)
          statements(s.yes, child)
          if (s.no.length) {
            op(0x05)
            statements(s.no, child)
          }
          op(0x0b)
          break
        }
        case 'while':
          if (s.pairedGuard) {
            op(0x02, 0x40)
            expr(s.test.a)
            op(0x45, 0x0d, 0)
            expr(s.test.b)
            op(0x45, 0x0d, 0)
            op(0x03, 0x40)
            statements(s.body)
            expr(s.test.a)
            op(0x45, 0x0d, 1)
            expr(s.test.b)
            op(0x0d, 0, 0x0b, 0x0b)
            break
          }
          if (s.sweep) sweep(s.sweep)
          op(0x02, 0x40, 0x03, 0x40)
          if (
            !debug &&
            !compact &&
            !mod.fuel &&
            mod.options.optimize !== false &&
            s.test.kind === 'binary' &&
            s.test.op === '&&' &&
            s.test.a.b?.kind === 'num'
          ) {
            expr(s.test.a)
            op(0x45, 0x0d, 1)
            expr(s.test.b)
          } else expr(s.test)
          op(0x45, 0x0d, 1)
          tick()
          statements(s.body, { cont: 0, stop: 1 })
          op(0x0c, 0, 0x0b, 0x0b)
          break
        case 'bits':
          bits(s)
          break
        case 'range':
          range(s)
          break
        case 'break':
          op(0x0c, ...u(labels.stop))
          break
        case 'continue':
          op(0x0c, ...u(labels.cont))
          break
        default:
          throw Error('Statement ' + s.kind)
      }
    }
    current = outer
  }
  tick()
  // Keep the foreign representation of booleans canonical, even for an external call with 42.
  for (const param of f.locals.slice(0, f.params.length))
    if (param.ty === 'bool') {
      get(param)
      op(0x45, 0x45)
      set(param)
    }
  if (f.grow) emitReserve(mod, f, { op, i32, tmp, get, set, tee, increment })
  else statements(f.checked)
  if (f.ty !== 'void') op(0x00)
  f.bodyBytes = b
}
