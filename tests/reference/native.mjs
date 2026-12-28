// Standalone C11 back end. It consumes checked Veyra IR before any Wasm is emitted.
// All mutable storage belongs to a vy_state. Export wrappers turn traps into status codes.
import { singleCharge, recursiveFunctions, frameCharge, recursionLimit } from './native-calls.mjs'
import { nativeHistogram } from './histogram.mjs'
import { emitStripe } from './native-stripes.mjs'
import { emitPairSum, emitGuardCounts } from './native-filters.mjs'
import { emitNativeLags } from './native-lags.mjs'
import { emitPrefix } from './native-prefix.mjs'
import { emitScan } from './native-scans.mjs'
import { emitGroupedChecks, emitPrefixFill, indexBest } from './native-indices.mjs'
import { helpers as rowHelpers, emitRows } from './native-rows.mjs'
import { analyze } from './index.mjs'
const ct = { bool: 'int32_t', int: 'int32_t', real: 'float', double: 'double', void: 'void' }
const carray = a => (a.kind === 'mask' ? 'uint32_t' : a.storage === 'byte' ? 'uint8_t' : ct[a.ty])
const id = s =>
  /^[A-Za-z_][A-Za-z_0-9]*$/.test(s) && !s.startsWith('u__')
    ? s
    : 'u__' + Array.from(s, c => c.codePointAt(0).toString(16)).join('_')
const lit = (ty, v) => {
  if (ty === 'bool' || ty === 'int') return v === -2147483648 ? 'INT32_MIN' : String(v)
  if (!Number.isFinite(v)) return Number.isNaN(v) ? 'NAN' : v > 0 ? 'INFINITY' : '(-INFINITY)'
  const s = Object.is(v, -0) ? '-0' : String(v)
  return s + (/[.e]/.test(s) ? '' : '.0') + (ty === 'real' ? 'f' : '')
}
const cast = (ty, x) => '((' + ct[ty] + ')(' + x + '))'
const field = s => (s.kind === 'state' ? 's->g' + s.index : 'l' + s.index)
const fnName = f => 'vf' + f.index
const argDecl = (f, name = 'vy_state') => [
  name + ' *s',
  ...f.params.map((p, i) => ct[p.ty] + ' l' + i),
]
const exported = (f, prefix) =>
  `int ${prefix}_call_${id(f.name)}(${[...argDecl(f, prefix + '_state'), ...(f.ty !== 'void' ? [ct[f.ty] + ' *out'] : [])].join(', ')})`
const decl = (f, name = fnName(f)) => `static ${ct[f.ty]} ${name}(${argDecl(f).join(', ')})`
const callArgs = f => ['s', ...f.params.map((p, i) => 'l' + i)].join(', ')
const rt = tag => `
#include <stdlib.h>
#include <stdio.h>
#include <stdint.h>
#include <stddef.h>
#include <math.h>
#include <string.h>
#include <setjmp.h>
#include <errno.h>
#include <limits.h>
#ifndef __has_builtin
#define __has_builtin(x) 0
#endif

_Static_assert(sizeof(int32_t)==4 && sizeof(float)==4 && sizeof(double)==8,"Unsupported number representation");
_Static_assert((-2 >> 1)==-1 && INT32_MIN==(-2147483647-1),"Requires two's complement arithmetic shifts");
typedef struct ${tag} ${tag};${tag === 'vy_state' ? '' : '\ntypedef ' + tag + ' vy_state;'}
`
const common =
  `
static _Noreturn void vy_fail(vy_state *s,int code){s->error=code;longjmp(s->jump,1);}
#if defined(__clang__) || defined(__GNUC__)
typedef uint32_t vy_vec __attribute__((vector_size(16)));
typedef int32_t vy_signed __attribute__((vector_size(16)));
static inline vy_vec vy_load4(const int32_t *p){ vy_vec v; memcpy(&v,p,16);return v; }
static inline vy_vec vy_broadcast(int32_t x){ uint32_t u=(uint32_t)x;return (vy_vec){u,u,u,u}; }
static inline vy_vec vy_vmin(vy_vec a, vy_vec b){vy_vec m=(vy_vec)((vy_signed)a<(vy_signed)b);return (a&m)|(b&~m);}
static inline vy_vec vy_vmax(vy_vec a, vy_vec b){vy_vec m=(vy_vec)((vy_signed)a>(vy_signed)b);return (a&m)|(b&~m);}
${rowHelpers}
#endif
static inline int32_t vy_fbits(float x){int32_t i;memcpy(&i,&x,4);return i;}
static inline float vy_frombits(int32_t i){float x;memcpy(&x,&i,4);return x;}
static inline int32_t vy_index(vy_state *s,int32_t i,uint32_t n){
  if((uint32_t)i>=n)vy_fail(s,1);
  return i;
}
static inline int32_t vy_div(vy_state *s,int32_t a,int32_t b){
  if(!b||(a==INT32_MIN&&b==-1))vy_fail(s,2);
  return a/b;
}
static inline int32_t vy_rem(vy_state *s,int32_t a,int32_t b){
  if(!b)vy_fail(s,2);
  return b==-1?0:a%b;
}
static inline int32_t vy_trunc(double x){
  // Keep the clamp in floating point so every value that reaches the
  // cast is representable, including in an auto-vectorized reduction.
  double y=x<2147483647.0?x:2147483647.0;
  y=y>-2147483648.0?y:-2147483648.0;
  return isnan(x)?0:(int32_t)y;
}
static inline int32_t vy_min_i(int32_t x,int32_t y){return x<y?x:y;}
static inline int32_t vy_max_i(int32_t x,int32_t y){return x>y?x:y;}
static inline int32_t vy_abs_i(int32_t x){return x<0?(int32_t)(0u-(uint32_t)x):x;}
static inline int32_t vy_clz(uint32_t x){return x?__builtin_clz(x):32;}
static inline int32_t vy_ctz(uint32_t x){return x?__builtin_ctz(x):32;}
static inline int32_t vy_popcnt(uint32_t x){return __builtin_popcount(x);}
static inline float vy_dot(const float *a,const float *b,int n){
  float s0=0,s1=0,s2=0,s3=0;
  int i=0;
  for(;i+3<n;i+=4){
    s0+=a[i]*b[i];s1+=a[i+1]*b[i+1];s2+=a[i+2]*b[i+2];s3+=a[i+3]*b[i+3];
  }
  float sum=(s0+s1)+(s2+s3);
  for(;i<n;i++)sum+=a[i]*b[i];
  return sum;
}
` +
  ['float', 'double']
    .map(
      ty => `
static inline ${ty} vy_min_${ty}(${ty} a,${ty} b){
#if __has_builtin(__builtin_elementwise_minimum)
  return __builtin_elementwise_minimum(a,b);
#else
  if(isnan(a)||isnan(b))return NAN;
  if(a==b)return signbit(a)?a:b;
  return a<b?a:b;
#endif
}
static inline ${ty} vy_near_min_${ty}(${ty} a,${ty} b){
#if defined(__aarch64__) && (defined(__GNUC__) || defined(__clang__)) && !__has_builtin(__builtin_elementwise_minimum)
  ${ty} r;
  __asm__("fmin %${ty === 'float' ? 's' : 'd'}0, %${ty === 'float' ? 's' : 'd'}1, %${ty === 'float' ? 's' : 'd'}2" : "=w"(r) : "w"(a), "w"(b));
  return r;
#else
  return vy_min_${ty}(a,b);
#endif
}
static inline ${ty} vy_max_${ty}(${ty} a,${ty} b){
#if __has_builtin(__builtin_elementwise_maximum)
  return __builtin_elementwise_maximum(a,b);
#else
  if(isnan(a)||isnan(b))return NAN;
  if(a==b)return signbit(a)?b:a;
  return a>b?a:b;
#endif
}
static inline ${ty} vy_near_max_${ty}(${ty} a,${ty} b){
#if defined(__aarch64__) && (defined(__GNUC__) || defined(__clang__)) && !__has_builtin(__builtin_elementwise_minimum)
  ${ty} r;
  __asm__("fmax %${ty === 'float' ? 's' : 'd'}0, %${ty === 'float' ? 's' : 'd'}1, %${ty === 'float' ? 's' : 'd'}2" : "=w"(r) : "w"(a), "w"(b));
  return r;
#else
  return vy_max_${ty}(a,b);
#endif
}
static inline ${ty} vy_round_${ty}(${ty} a){
  ${ty} lo=floor(a),r=a-lo;
  ${ty} y=lo+(r>0.5||(r==0.5&&fmod(lo,2.0)!=0.0));
  return y==0?copysign(0.0,a):y;
}
`,
    )
    .join('')

function emitFunction(mod, f, array) {
  const lines = []
  const calls = mod.fuel ? new Set() : null
  let literals = 0
  let indent = 1,
    index = 0
  function ln(s) {
    lines.push('  '.repeat(indent) + s)
  }
  function open(s) {
    ln(s + ' {')
    indent++
  }
  function close() {
    indent--
    ln('}')
  }
  function tmp(ty, body) {
    const n = 't' + index++
    ln(ct[ty] + ' ' + n + (body == null ? '' : ' = ' + body) + ';')
    return n
  }
  const charge = mod.fuel
    ? 'if(' + field(mod.fuel) + '<=0)vy_fail(s,3); --' + field(mod.fuel) + ';'
    : ''
  const fuel = () => {
    if (charge) ln(charge)
  }
  const saved = new Map()
  const capacity = a =>
    a.flex ? '(uint32_t)' + field(mod.growth[a.flex.index].room) : a.size + 'u'
  function idx(q) {
    if (q.cached && saved.has(q.cached)) return saved.get(q.cached)
    const i = expr(q.index)
    return q.proved && !q.arr.flex ? i : tmp('int', `vy_index(s,${i},${capacity(q.arr)})`)
  }
  function load(q) {
    const i = idx(q),
      base = array(q.arr)
    if (q.arr.kind === 'mask') return tmp('bool', `(${base}[${i}>>5] >> (${i}&31)) & 1u`)
    return tmp(q.ty, (q.ty === 'bool' ? '!!' : '') + base + '[' + i + ']')
  }
  function binary(ty, op, x, y) {
    if (ty === 'int') {
      if (op === '<=u') return `(uint32_t)(${x}) <= (uint32_t)(${y})`
      if (op === '/') return `vy_div(s,${x},${y})`
      if (op === '%') return `vy_rem(s,${x},${y})`
      if (op === '<<' || op === '>>>' || op === '>>')
        return `(int32_t)(${op === '>>' ? '' : '(uint32_t)'}(${x}) ${op === '>>>' ? '>>' : op} ((uint32_t)(${y})&31u))`
      if (['+', '-', '*'].includes(op)) return `(int32_t)((uint32_t)(${x}) ${op} (uint32_t)(${y}))`
    }
    return `(${x}) ${op} (${y})`
  }
  function builtin(q) {
    const [x, y, z] = q.args.map(expr),
      op = q.name,
      ty = q.ty
    // Use the propagating IEEE instruction for dynamic operands. Keep
    // constants in C so Clang can fold clamps and vectorise adjacent rows.
    const hardware =
      ty !== 'int' && ['min', 'max'].includes(op) && q.args.every(v => v.kind !== 'num')
    const calc = op => (hardware ? 'vy_near_' : 'vy_') + op + '_' + (ty === 'int' ? 'i' : ct[ty])
    const min = (a, b) => `${calc('min')}(${a},${b})`
    const max = (a, b) => `${calc('max')}(${a},${b})`
    const sat = v => min(max(v, lit(ty, 0)), lit(ty, 1))
    switch (op) {
      case 'floatBits':
        return 'vy_fbits(' + x + ')'
      case 'fromBits':
        return 'vy_frombits(' + x + ')'
      case 'min':
        return min(x, y)
      case 'max':
        return max(x, y)
      case 'abs':
        return ty === 'int'
          ? 'vy_abs_i(' + x + ')'
          : (ty === 'real' ? 'fabsf' : 'fabs') + '(' + x + ')'
      case 'sqr':
        return binary(ty, '*', x, x)
      case 'clamp':
        return min(max(x, y), z)
      case 'sat':
        return sat(x)
      case 'smooth': {
        const t = tmp(ty, sat(x))
        return `(${t}*${t}) * (3 - 2*${t})`
      }
      case 'mix':
        return `(${x}) + ((${y}) - (${x})) * (${z})`
      case 'fract':
        return `(${x}) - ${ty === 'real' ? 'floorf' : 'floor'}(${x})`
      case 'round':
        return calc(op) + '(' + x + ')'
      case 'clz':
      case 'ctz':
      case 'popcnt':
        return 'vy_' + op + '(' + x + ')'
      default:
        return op + (ty === 'real' ? 'f' : '') + '(' + x + ')'
    }
  }
  function word(mask, j) {
    const m = array(mask) + '[' + j + ']',
      n = mask.size % 32
    return n ? `(${m} & (${j}==${mask.size >>> 5}?${-1 >>> (32 - n)}u:~0u))` : m
  }
  function expr(q) {
    const ty = q.ty
    switch (q.kind) {
      case 'num':
        return lit(ty, q.value)
      case 'read':
        return q.sym.kind === 'state'
          ? tmp(ty, (ty === 'bool' ? '!!' : '') + field(q.sym))
          : field(q.sym)
      case 'load':
        return load(q)
      case 'matrix': {
        const i = idx(q.parts[0]),
          j = idx(q.parts[1])
        return tmp('int', i + '*' + q.parts[1].arr.size + '+' + j)
      }
      case 'dot': {
        const l = tmp('int', `vy_index(s,${expr(q.left)},${q.a.size - q.len + 1}u)`)
        const r = tmp('int', `vy_index(s,${expr(q.right)},${q.b.size - q.len + 1}u)`)
        if (mod.fuel) {
          const budget = field(mod.fuel)
          ln(`if(${budget}<${q.len >> 2}) { ${budget}=0; vy_fail(s,3); } ${budget}-=${q.len >> 2};`)
        }
        return tmp('real', `vy_dot(${array(q.a)}+${l},${array(q.b)}+${r},${q.len})`)
      }
      case 'convert': {
        const x = expr(q.x)
        return tmp(
          ty,
          ty === 'int'
            ? q.x.ty === 'bool'
              ? x
              : `vy_trunc(${x})`
            : ty === 'bool'
              ? `(${x})!=0`
              : cast(ty, x),
        )
      }
      case 'binary': {
        const x = expr(q.a)
        if (q.op === '&&' || q.op === '||') {
          const t = tmp('bool', x)
          open('if(' + (q.op === '||' ? '!' : '') + t + ')')
          ln(t + ' = ' + expr(q.b) + ';')
          close()
          return t
        }
        const y = expr(q.b)
        return tmp(ty, binary(q.a.ty, q.op, x, y))
      }
      case 'unary': {
        const x = expr(q.x)
        return tmp(
          ty,
          q.op === '-' && ty === 'int'
            ? '(int32_t)(0u-(uint32_t)(' + x + '))'
            : q.op + '(' + x + ')',
        )
      }
      case 'choose': {
        const test = expr(q.test)
        const t = tmp(ty)
        open('if(' + test + ')')
        ln(t + ' = ' + expr(q.yes) + ';')
        close()
        open('else')
        ln(t + ' = ' + expr(q.no) + ';')
        close()
        return t
      }
      case 'match': {
        const key = expr(q.key),
          t = tmp(ty)
        for (const [i, arm] of q.arms.entries()) {
          open((i ? 'else ' : '') + (arm.pat ? `if(${key}==${expr(arm.pat)})` : ''))
          ln(t + ' = ' + expr(arm.value) + ';')
          close()
        }
        return t
      }
      case 'builtin':
        return tmp(ty, builtin(q))
      case 'call': {
        const params = []
        if (q.order) for (const j of q.order) params[j] = expr(q.args[j])
        for (let i = 0; i < q.args.length; i++) params[i] ??= expr(q.args[i])
        const math = mod.imports.includes(q.sym)
        if (!math) calls?.add(q.sym)
        const call = math
          ? `${q.sym.name}(${params.map(s => '(double)(' + s + ')').join(',')})`
          : `${fnName(q.sym)}(${['s', ...params].join(',')})`
        if (ty === 'void') {
          ln(call + ';')
          return ''
        }
        return tmp(ty, call)
      }
      case 'count': {
        const n = tmp('int', '0'),
          j = 'j' + index++
        open(`for(int32_t ${j}=0;${j}<${Math.ceil(q.mask.size / 32)};${j}++)`)
        fuel()
        ln(n + ' += vy_popcnt(' + word(q.mask, j) + ');')
        close()
        return n
      }
      default:
        throw Error('Unsupported expression ' + q.kind)
    }
  }
  function maskTerm(x, j) {
    if (x.kind === 'mask') return array(x.sym) + '[' + j + ']'
    if (x.kind === 'not') return '(~' + maskTerm(x.a, j) + ')'
    return '(' + maskTerm(x.a, j) + ' ' + x.kind + ' ' + maskTerm(x.b, j) + ')'
  }
  function sweep({ sym, forward, test, margin, search, arr, needle, value, blocks }) {
    const fixed = new Map()
    function cache(x) {
      if (x.scalar) {
        const name = 'broadcast' + index++
        ln('vy_vec ' + name + '=vy_broadcast(' + expr(x.scalar) + ');')
        fixed.set(x, name)
      } else if (x.l) {
        cache(x.l)
        cache(x.r)
      }
    }
    const find = search ? { scalar: needle } : null
    let shift = 0
    function lane(x) {
      if (x.scalar) return fixed.get(x)
      if (x.vector)
        return 'vy_load4(' + array(x.vector.arr) + '+(' + expr(x.vector.index) + ')+' + shift + ')'
      const l = lane(x.l),
        r = lane(x.r)
      if (x.op === 'min' || x.op === 'max') return 'vy_v' + x.op + '(' + l + ',' + r + ')'
      return '(' + l + x.op + r + ')'
    }
    const id = field(sym)
    ln('#if defined(__clang__) || defined(__GNUC__)')
    cache(find ?? value)
    for (const n of blocks > 1 ? [blocks, 1] : [1]) {
      const width = n * 4
      const edge = margin + (forward ? -1 : 1) * (width - 4)
      open('while(' + id + (forward ? ' <= ' : ' >= ') + '(' + expr(test.b) + ')+(' + edge + '))')
      if (!forward) ln(id + '-=' + (width - 1) + ';')
      for (let j = 0; j < n; j++) {
        shift = j * 4
        if (search) {
          ln(
            (j === 0 ? 'vy_vec match=' : 'match|=') +
              '(vy_vec)(vy_load4(' +
              array(arr) +
              '+' +
              id +
              '+' +
              shift +
              ')==' +
              lane(find) +
              ');',
          )
        } else {
          ln('vy_vec item' + j + '=' + lane(value) + ';')
        }
      }
      if (search) ln('if(match[0]|match[1]|match[2]|match[3])break;')
      else
        for (let j = 0; j < n; j++)
          ln('memcpy(' + array(arr) + '+' + id + '+' + j * 4 + ',&item' + j + ',16);')
      ln(id + (forward ? '+=' + width + ';' : '-=1;'))
      close()
    }
    ln('#endif')
  }
  function findBest({ best, at, values, min, filter, limit }, start) {
    const pos = field(at),
      sign = min ? '<' : '>'
    ln('#if defined(__clang__) || defined(__GNUC__)')
    open('')
    const old = best ? field(best) : tmp('int', array(values) + '[' + pos + ']')
    ln('vy_vec best=vy_broadcast(' + old + '), slot=vy_broadcast(INT32_MAX);')
    ln('vy_vec indices=vy_broadcast(' + start + ')+(vy_vec){0,1,2,3};')
    open('for(;' + start + '<' + limit + ';' + start + '+=4)')
    ln('vy_vec x=vy_load4(' + array(values) + '+' + start + ');')
    ln('vy_vec take=(vy_vec)((vy_signed)x' + sign + '(vy_signed)best);')
    if (filter)
      ln(
        'take&=(vy_vec)(vy_load4(' +
          array(filter.arr) +
          '+' +
          start +
          ')' +
          (filter.eq ? '==' : '!=') +
          'vy_broadcast(' +
          lit('int', filter.value) +
          '));',
      )
    ln('best=(x&take)|(best&~take);')
    ln('slot=(indices&take)|(slot&~take);')
    ln('indices+=vy_broadcast(4);')
    close()
    ln('int32_t first=INT32_MAX;')
    open('for(int i=0;i<4;i++)')
    ln('int32_t candidate=(int32_t)best[i];')
    open('if(candidate' + sign + old + ' || (candidate==' + old + ' && (int32_t)slot[i]<first))')
    ln(old + '=candidate;first=(int32_t)slot[i];')
    close()
    close()
    ln('if(first!=INT32_MAX)' + pos + '=first;')
    close()
    ln('#endif')
  }
  function tiled(s, start) {
    const { a, b, c, acc, lanes, blocks, width, k, end, initial, expose, depth } = s.tile
    const jt = field(s.idx),
      kt = field(depth)
    const scalar = ct[acc.ty],
      zeros = Array(lanes).fill(expr(initial)).join(',')
    ln('#if defined(__clang__) || defined(__GNUC__)')
    open(`for(int32_t ${jt}=0;${jt}<${end};${jt}+=${width})`)
    ln(`typedef ${scalar} packed_t __attribute__((vector_size(16)));`)
    for (let i = 0; i < blocks; i++) ln(`packed_t acc${i}={${zeros}};`)
    open(`for(int32_t ${kt}=0;${kt}<${k};${kt}++)`)
    const l = load(a),
      r = idx(b)
    ln(`packed_t coeff={${Array(lanes).fill(l).join(',')}};`)
    for (let i = 0; i < blocks; i++) {
      ln(`packed_t rhs${i}; memcpy(&rhs${i},${array(b.arr)}+(${r})+${i * lanes},16);`)
      ln(`acc${i}+=coeff*rhs${i};`)
    }
    close()
    const out = idx(c)
    for (let i = 0; i < blocks; i++)
      ln(`memcpy(${array(c.arr)}+(${out})+${i * lanes},&acc${i},16);`)
    if (expose) ln(`${field(acc)}=acc${blocks - 1}[${lanes - 1}];`)
    close()
    ln(start + ' = ' + end + ';')
    ln('#endif')
  }
  const fast =
    !mod.fuel && !f.kernel && mod.options.optimize !== false && mod.options.optimize !== 'size'
  const report = (kind, size) => mod.optimizations.push({ kind, fn: f.name, size })
  const tools = { ln, open, close, field, array, expr, lit, statements, report }
  // A fill handles its complete range. Other plans advance start through
  // a verified prefix, leaving the ordinary checked loop as the remainder.
  function prepareRange(s, start, end) {
    if (!fast || s.inclusive || s.pointwise || s.bestRow || s.reduction || s.tile || s.vector)
      return false
    if (s.histogram) {
      nativeHistogram(s, start, end, tools)
      if (s.histogram.sum) return false
    }
    if (emitPrefixFill(s, end, tools)) {
      report('checked-prefix-fill', s.body[0].a.arr.size)
      return true
    }
    if (s.start.kind !== 'num' || s.end.kind !== 'num' || s.start.value < 0) return false
    const span = s.end.value - s.start.value
    if (s.lags) {
      emitNativeLags(s, s.lags, start, tools)
      return false
    }
    const stripe = mod.options.simd && !s.histogram && emitStripe(s, start, end, tools)
    if (stripe) {
      report('i32x4-displaced-prefix', stripe)
      return false
    }
    if (span < 32) return false
    const counts = mod.options.simd && emitGuardCounts(s, start, tools)
    if (counts) {
      report('i32x4-guard-counts', counts)
      return false
    }
    const best = mod.options.simd && indexBest(s)
    if (best) {
      findBest(best, start)
      report(best.min ? 'argmin-index' : 'argmax-index', span)
    } else if (emitGroupedChecks(s, start, end, tools)) {
      report('grouped-indices', s.body.length)
    } else if (mod.options.simd) {
      const method = emitScan(s, start, tools) || emitPrefix(s, start, tools)
      if (method) report(method, span)
    }
    return false
  }
  function shortRuns(s) {
    const { value, cursor } = s.fillRun
    const a = array(s.body[0].a.arr),
      p = field(cursor)
    open('')
    const n = tmp('int', expr(s.end)),
      v = tmp('int', expr(value))
    ln('int32_t *current=' + a + '+' + p + ';')
    open('if(' + n + '<4)')
    ln('current[0]=' + v + ';')
    ln('current[' + n + '/2]=' + v + ';')
    ln('current[' + n + '-1]=' + v + ';')
    close()
    open('else')
    ln('const int32_t fill[4]={' + Array(4).fill(v).join(',') + '};')
    ln('memcpy(current,fill,sizeof fill);')
    ln('memcpy(current+(' + n + '-4),fill,sizeof fill);')
    close()
    ln(p + '+=' + n + ';')
    close()
  }
  function statements(body, stop = 'break;') {
    for (const s of body) {
      switch (s.kind) {
        case 'init':
          ln(`${ct[s.sym.ty]} ${field(s.sym)} = ${expr(s.x)};`)
          break
        case 'set': {
          const q = s.a
          if (s.transfer) {
            const { src, dest, append, count, bytes } = s.transfer
            if (!src) literals += bytes.length
            const n = count ? field(count) : String(bytes.length)
            const at = append ? field(q.sym) : '0'
            if (src) ln(`if((uint32_t)${n}>${capacity(src)})vy_fail(s,1);`)
            ln(
              `if((uint32_t)${at}>${capacity(dest)} || (uint32_t)${n}>${capacity(dest)}-(uint32_t)${at})vy_fail(s,1);`,
            )
            if (mod.fuel) {
              const budget = field(mod.fuel)
              ln(`if(${budget}<${n}){${budget}=0;vy_fail(s,3);} ${budget}-=${n};`)
            }
            if (src || bytes.length) {
              const from = src ? array(src) : '(const uint8_t[]){' + bytes.join(',') + '}'
              ln(`if(${n})memmove(${array(dest)}+${at},${from},(size_t)${n});`)
            }
          }
          if (q.kind === 'read') {
            ln(field(q.sym) + ' = ' + expr(s.x) + ';')
            break
          }
          const i = idx(q)
          if (s.compound) saved.set(q, i)
          const val = expr(s.x)
          if (q.arr.kind === 'mask') {
            const l = array(q.arr) + '[' + i + '>>5]'
            ln(`${l} = (${l} & ~(1u<<(${i}&31))) | ((uint32_t)!!(${val})<<(${i}&31));`)
          } else ln(array(q.arr) + '[' + i + '] = ' + val + ';')
          break
        }
        case 'maskset': {
          const m = s.dest,
            j = 'j' + index++
          open(`for(int32_t ${j}=0;${j}<${Math.ceil(m.size / 32)};${j}++)`)
          fuel()
          ln(array(m) + '[' + j + '] = ' + maskTerm(s.value, j) + ';')
          close()
          if (m.size % 32) ln(`${array(m)}[${m.size >>> 5}] &= ${-1 >>> (32 - (m.size % 32))}u;`)
          break
        }
        case 'pair': {
          const x = tmp(s.x.ty, expr(s.x)),
            y = tmp(s.y.ty, expr(s.y))
          ln(field(s.a.sym) + ' = ' + x + ';')
          ln(field(s.b.sym) + ' = ' + y + ';')
          break
        }
        case 'assert': {
          const guard = expr(s.test)
          if (s.t?.big)
            ln(`if(!(${guard})){s->line=${s.t.line};s->column=${s.t.col};vy_fail(s,8);}`)
          else if (s.t?.random)
            ln(`if(!(${guard})){s->line=${s.t.line};s->column=${s.t.col};vy_fail(s,7);}`)
          else if (s.t?.collection)
            ln(`if(!(${guard})){s->line=${s.t.line};s->column=${s.t.col};vy_fail(s,6);}`)
          else ln('if(!(' + guard + '))vy_fail(s,5);')
          break
        }
        case 'discard':
          expr(s.x)
          break
        case 'return':
          ln(s.x ? 'return ' + expr(s.x) + ';' : 'return;')
          break
        case 'branch': {
          const test = expr(s.test)
          open('if(' + (s.negate ? '!' : '') + test + ')')
          statements(s.yes, stop)
          close()
          if (s.no.length) {
            open('else')
            statements(s.no, stop)
            close()
          }
          break
        }
        case 'while': {
          if (fast && mod.options.simd && !s.sweep) {
            const pairs = emitPairSum(s, tools)
            if (pairs) report('i32x4-pair-sum', pairs)
          }
          if (s.sweep) sweep(s.sweep)
          open('for(;;)')
          ln('if(!(' + expr(s.test) + ')) break;')
          fuel()
          statements(s.body)
          close()
          break
        }
        case 'range': {
          if (s.fillRun) {
            shortRuns(s)
            break
          }
          if (s.blit) {
            const { src, dest, bytes, at, from, byte } = s.blit
            const to = '(uint8_t*)' + array(dest) + '+' + at
            if (src)
              ln(
                'memmove(' +
                  to +
                  ', (const uint8_t*)' +
                  array(src) +
                  '+' +
                  from +
                  ', ' +
                  bytes +
                  ');',
              )
            else ln('memset(' + to + ', ' + byte + ', ' + bytes + ');')
            break
          }
          const start = tmp('int', expr(s.start)),
            end = tmp('int', expr(s.end)),
            k = 'r' + index++
          if (prepareRange(s, start, end)) break
          if (s.bestRow) findBest(s.bestRow, start)
          if (s.reduction && !s.tile)
            emitRows(s, start, end, {
              ln,
              open,
              close,
              field,
              array,
              expr,
              load,
              lit,
              report,
              compact: mod.options.optimize === 'size',
            })
          if (s.tile) tiled(s, start)
          open(`for(int64_t ${k}=${start};${k}${s.inclusive ? '<=' : '<'}${end};++${k})`)
          fuel()
          ln(`int32_t ${field(s.idx)}=(int32_t)${k};`)
          statements(s.body)
          close()
          break
        }
        case 'bits': {
          const j = 'w' + index++,
            m = 'm' + index++,
            done = 'done' + index++
          open(`for(int32_t ${j}=0;${j}<${Math.ceil(s.mask.size / 32)};${j}++)`)
          fuel()
          ln('uint32_t ' + m + ' = ' + word(s.mask, j) + ';')
          open('while(' + m + ')')
          ln(`int32_t ${field(s.idx)}=${j}*32+vy_ctz(${m});`)
          ln(m + ' &= ' + m + '-1;')
          fuel()
          statements(s.body, 'goto ' + done + ';')
          close()
          close()
          ln(done + ': ;')
          break
        }
        case 'break':
          ln(stop)
          break
        case 'continue':
          ln('continue;')
          break
        default:
          throw Error('Unsupported statement ' + s.kind)
      }
    }
  }
  const entry = charge && '  ' + charge
  f.params.forEach((p, i) => {
    if (p.ty === 'bool') ln('l' + i + ' = !!l' + i + ';')
  })
  if (f.grow) {
    const { array: a, room } = f.grow
    const cap = field(room),
      data = array(a)
    ln(`if(l0 < 0 || l0 > ${a.size}) return 0;`)
    ln(`if(l0 <= ${cap}) return 1;`)
    ln(`int32_t next = 2 * ${cap};`)
    ln('if(next < 8) next = 8;')
    ln('if(next < l0) next = l0;')
    ln(`if(next > ${a.size}) next = ${a.size};`)
    ln(`${carray(a)} *grown = realloc(${data},(size_t)next * sizeof(*grown));`)
    ln('if(!grown) return 0;')
    ln(`memset(grown + ${cap},0,(size_t)(next - ${cap}) * sizeof(*grown));`)
    ln(`${data}=grown; ${cap}=next; return 1;`)
  } else statements(f.checked)
  if (f.ty !== 'void') ln('vy_fail(s,4);')
  return { entry, calls, text: lines.join('\n'), cost: frameCharge(f, index, literals) }
}

function definition(f, body, recursive) {
  if (!recursive) {
    const charge = body.entry ? body.entry + (body.text ? '\n' : '') : ''
    return decl(f) + ' {\n' + charge + body.text + '\n}\n'
  }
  // Centralise the release after all early returns, including a return
  // expression that recursively calls this function. Bound the depth
  // before entering the private body with its locals and temporaries.
  const implementation = 'vr' + f.index
  const assign = f.ty === 'void' ? '' : ct[f.ty] + ' result='
  return `#if defined(__clang__) || defined(__GNUC__)
__attribute__((noinline))
#endif
${decl(f, implementation)} {
${body.text}
}
${decl(f)} {
${body.entry}
  if(s->recursion>${recursionLimit - body.cost}u) { s->line=${f.id.line}; s->column=${f.id.col}; vy_fail(s,9); }
  s->recursion+=${body.cost}u;
  ${assign}${implementation}(${callArgs(f)});
  s->recursion-=${body.cost}u;
  ${f.ty === 'void' ? 'return;' : 'return result;'}
}
`
}
function mainFunction(f, shown, recursive) {
  if (!f)
    throw Error(
      'Native executables require a public entry. Define pub fn main(), choose --entry, or use --lib.',
    )
  const param = f.params
    .map((p, i) => {
      const expr =
        p.ty === 'int' || p.ty === 'bool'
          ? `vy_int(argv[${i + 1}])`
          : `vy_real(argv[${i + 1}],${p.ty === 'real' ? 1 : 0})`
      const rhs = p.defaultValue
        ? `argc>${i + 1} ? ${expr} : ${lit(p.ty, p.defaultValue.value)}`
        : expr
      return `  ${ct[p.ty]} l${i} = ${rhs};`
    })
    .join('\n')
  const print = {
    int: 'printf("%d\\n",(int)result);',
    bool: 'puts(result?"true":"false");',
    real: 'printf("%.9g\\n",(double)result);',
    double: 'printf("%.17g\\n",result);',
    void: '',
  }
  return `
static void bad_arg(void){fputs("Invalid numeric argument\\n",stderr);exit(2);}
static int32_t vy_int(const char* x){
  if(!strcmp(x,"true"))return 1;
  if(!strcmp(x,"false"))return 0;
  if(!*x||strspn(x,"+-0123456789")!=strlen(x))bad_arg();
  char *end; errno=0; long n=strtol(x,&end,10);
  if(errno || end==x || *end || n<INT32_MIN || n>INT32_MAX)bad_arg();
  return (int32_t)n;
}
static double vy_real(const char* x,int single){
  if(!*x||strspn(x,"+-0123456789.eE")!=strlen(x))bad_arg();
  char *end;errno=0;double n=strtod(x,&end);
  if(end==x||*end||!isfinite(n)||(single&&fabs(n)>=0x1.ffffffp127))bad_arg();
  return n;
}
int main(int argc,char **argv){
  if(argc<${f.params.filter(p => !p.init).length + 1} || argc>${f.params.length + 1}){
    fputs("Incorrect number of arguments\\n",stderr);return 2;
  }
${param}
  vy_state *s=vy_new();
  if(!s){ fputs("Cannot allocate state\\n",stderr);return 2; }
  ${f.ty === 'void' ? '' : ct[f.ty] + ' result;'}
  int status=vy_call_${id(f.name)}(${callArgs(f)}${f.ty === 'void' ? '' : ', &result'});
${
  recursive
    ? `  if(status==9){
    fprintf(stderr,"V3008 at line %d, column %d: recursive call limit reached\\n",s->line,s->column);
    vy_free(s);return 1;
  }
`
    : ''
}  if(status==8){
    fprintf(stderr,"V3007 at line %d, column %d: too many digits or zero divisor\\n",s->line,s->column);
    vy_free(s);return 1;
  }
  if(status==7){
    fprintf(stderr,"V3006 at line %d, column %d: empty random range, expected lo < hi\\n",s->line,s->column);
    vy_free(s);return 1;
  }
  if(status==6){
    fprintf(stderr,"V3005 at line %d, column %d: invalid collection access or insufficient capacity\\n",s->line,s->column);
    vy_free(s);return 1;
  }
  if(status){fprintf(stderr,"Veyra trap %d\\n",status);vy_free(s);return 1;}
  ${shown || print[f.ty]}
  vy_free(s);
  return 0;
}`
}
export function compileC(
  input,
  { library = false, entry = 'main', budget = 0, show, prefix, ...options } = {},
) {
  if (prefix !== undefined) {
    if (!library) throw TypeError('Use a symbol prefix only for a native library.')
    if (typeof prefix !== 'string' || !/^[A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)*$/.test(prefix))
      throw TypeError(
        'Start the native prefix with an ASCII letter. Use letters, digits and single underscores between words.',
      )
  } else prefix = 'vy'
  // Apply the prefix only at C declarations and uses. Veyra names passed
  // to buffer and global lookups retain their original spelling.
  const tag = prefix + '_state'
  const guardName = prefix === 'vy' ? 'VEYRA_MODULE_H' : 'VEYRA_' + prefix + '_MODULE_H'
  if (!Number.isInteger(budget) || budget < 0 || budget > 2147483647)
    throw RangeError('Invalid execution budget.')
  if (options.debug) throw TypeError('The source debugger requires WebAssembly.')
  const { mod, manifest } = analyze(input, { ...options, target: 'native', fuel: budget > 0 })
  if (mod.fuel) mod.fuel.value = budget
  const arrays = new Map(mod.arrays.map((a, i) => [a, 'a' + i]))
  let shown = ''
  if (show) {
    const value = manifest.big?.find(s => s.name === show)
    if (!value || library) throw Error('Choose a declared big integer in an executable for --show.')
    const data = arrays.get(mod.arrays.find(a => a.name === '_wide_data'))
    const live = arrays.get(mod.arrays.find(a => a.name === '_wide_live'))
    shown = `int32_t *p=s->${data}+${value.offset}+s->${live}[${value.index}]*${value.span};
  int32_t count=*p;
  if(count<0){putchar('-');count=-count;}
  if(count==0)putchar('0');
  else {printf("%d",(int)p[count]);while(--count>0)printf("%04d",(int)p[count]);}
  putchar('\\n');`
  }
  const api = mod.funcs.filter(f => f.pub && !f.grow)
  const bodies = new Map(mod.funcs.map(f => [f, emitFunction(mod, f, a => 's->' + arrays.get(a))]))
  const recursive = mod.fuel ? recursiveFunctions(bodies) : new Set()
  const recovery = recursive.size
    ? 'if(setjmp(s->jump)){ s->recursion=0; return s->error; }'
    : 'if(setjmp(s->jump))return s->error;'
  function guard(f) {
    if (!mod.fuel && !f.canTrap) return ''
    if (mod.fuel && mod.options.optimize !== false && singleCharge(f, bodies.get(f))) {
      manifest.optimizations.push({ fn: f.name, kind: 'native-scalar-entry' })
      return ''
    }
    return recovery
  }
  const releaseHeap = (mod.growth ?? [])
    .map(r => '  free(s->' + arrays.get(r.array) + ');')
    .join('\n')
  const sizes = new Set((mod.growth ?? []).flatMap(r => [r.room.name, r.index.name]))
  const header = `#ifndef ${guardName}
#define ${guardName}
#include <stdint.h>
#include <stddef.h>
#ifdef __cplusplus
extern "C" {
#endif
typedef struct ${tag} ${tag};
${tag} *${prefix}_new(void);
void ${prefix}_free(${tag} *);
void ${prefix}_reset(${tag} *);
void *${prefix}_buffer(${tag} *, const char *name, size_t *bytes);
void *${prefix}_global(${tag} *, const char *name);
int ${prefix}_error_line(const ${tag} *);
int ${prefix}_error_column(const ${tag} *);
/* Return 0 on success, 1 bounds, 2 arithmetic, 3 fuel, 4 bad arguments, 5 assertion, 6 collection, 7 invalid random range, 8 big integer${recursive.size ? ', 9 recursive call limit' : ''}. */
${api.map(f => exported(f, prefix) + ';').join('\n')}
#ifdef __cplusplus
}
#endif
#endif
`
  const code = `/* Generated by Veyra. C11, strict FP, no WebAssembly runtime. */
${rt(tag)}
struct ${tag} {
  jmp_buf jump;
  int error, line, column;${recursive.size ? '\n  uint32_t recursion;' : ''}
${mod.states.map(s => '  ' + ct[s.ty] + ' g' + s.index + ';').join('\n')}
${mod.arrays.map((a, i) => (a.flex ? '  ' + carray(a) + ' *a' + i + ';' : '  _Alignas(16) ' + carray(a) + ' a' + i + '[' + (a.kind === 'mask' ? Math.ceil(a.size / 32) : a.size) + '];')).join('\n')}
};
${common}
void ${prefix}_reset(${tag} *s) {
  if(!s)return;
${releaseHeap}
  memset(s,0,sizeof(*s));
${(mod.images ?? []).map(({ target, offset, words }) => '  memcpy(s->' + arrays.get(target) + '+' + offset + ', (const int32_t[]){' + words.join(',') + '}, ' + words.length + ' * sizeof(int32_t));').join('\n')}
${mod.states
  .filter(s => s.value !== 0 || Object.is(s.value, -0))
  .map(s => '  ' + field(s) + '=' + lit(s.ty, s.value) + ';')
  .join('\n')}
}
${tag} *${prefix}_new(void){
  ${tag} *s=${mod.growth ? 'calloc(1,sizeof(*s))' : 'malloc(sizeof(*s))'};
  if(s)${prefix}_reset(s);
  return s;
}
void ${prefix}_free(${tag} *s){if(!s)return;\n${releaseHeap}\nfree(s);}
int ${prefix}_error_line(const ${tag} *s){return s?s->line:0;}
int ${prefix}_error_column(const ${tag} *s){return s?s->column:0;}
void *${prefix}_buffer(${tag} *s,const char *name,size_t *bytes){
  if(!s||!name)return NULL;
${mod.arrays.map((a, i) => '  if(!strcmp(name,"' + a.name + '")){if(bytes)*bytes=' + (a.flex ? '(size_t)' + field(mod.growth[a.flex.index].room) + '*sizeof(*s->a' + i + ')' : 'sizeof(s->a' + i + ')') + ';return s->a' + i + ';}').join('\n')}
  return NULL;
}
void *${prefix}_global(${tag} *s,const char *name){
  if(!s||!name)return NULL;
${mod.states
  .filter(g => !sizes.has(g.name))
  .map(g => '  if(!strcmp(name,"' + g.name + '"))return &' + field(g) + ';')
  .join('\n')}
  return NULL;
}

${mod.funcs.map(f => decl(f) + ';').join('\n')}
${mod.funcs.map(f => definition(f, bodies.get(f), recursive.has(f))).join('\n')}
${api
  .map(
    f => `${exported(f, prefix)} {
  if(!s${f.ty === 'void' ? '' : ' || !out'})return 4;
  s->line=s->column=0;
  ${guard(f)}
  ${mod.fuel ? field(mod.fuel) + '=' + budget + ';' : ''}
  ${f.ty === 'void' ? '' : '*out='}${fnName(f)}(${callArgs(f)});
  return 0;
}`,
  )
  .join('\n')}
${
  library
    ? ''
    : mainFunction(
        api.find(f => f.name === entry),
        shown,
        recursive.size,
      )
}
`
  return { code, header, manifest }
}
