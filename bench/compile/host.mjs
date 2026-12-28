// Untimed native library runner. Capture the host's public calls, array
// writes, array reads and global reads. Replay that finite transcript in
// a C11 main linked into the same translation unit as the generated module.
// Arguments and observations travel on stdin. Source values never become C.
import assert from 'node:assert/strict'

const numericIndex = key => typeof key === 'string' && /^(0|[1-9]\d*)$/.test(key)
const tolerance = type => (type === 'real' ? '1e-5' : type === 'double' ? '1e-9' : '0')
const compare = (expr, type, pos) =>
  `expect_value((double)(${expr}),p[${pos}],${tolerance(type)},step);`

export function recordHost(vm) {
  const operations = new Map(),
    events = []
  const e = Object.create(null),
    a = Object.create(null)
  const { manifest } = vm
  let width = 2,
    checks = 0
  function event(code, args, observe = false) {
    if (!operations.has(code)) operations.set(code, operations.size + 1)
    events.push([operations.get(code), ...args])
    width = Math.max(width, args.length + 1)
    if (observe) checks++
  }
  for (const { name, params, result } of manifest.functions) {
    assert.match(name, /^[a-zA-Z_]\w*$/)
    const call = 'vx_' + name + '(' + params.map((arg, i) => 'p[' + (i + 1) + ']').join(',') + ')'
    const body = result === 'void' ? call + ';' : compare(call, result, params.length + 1)
    e[name] = (...args) => {
      const value = vm.exports[name](...args)
      const input = params.map((p, i) => {
        const x = args[i]
        if (p.type === 'int' || p.type === 'bool') return x | 0
        return p.type === 'real' ? Math.fround(x) : Number(x)
      })
      event(body, result === 'void' ? input : input.concat(Number(value)), result !== 'void')
      return value
    }
  }
  for (const [index, { name, ty }] of manifest.globals.entries()) {
    e[name] = {
      get value() {
        const result = vm.exports[name].value
        event(compare('g' + index, ty, 1), [result], true)
        return result
      },
    }
  }
  for (const [index, { name, ty }] of manifest.arrays.entries()) {
    const data = vm.arrays[name]
    const subscript = 'a' + index + '[(int)p[1]]'
    const load = compare(subscript, ty, 2)
    const save = subscript + '=p[2];'
    const write = i => event(save, [i, data[i]])
    a[name] = new Proxy(data, {
      get(target, key) {
        if (key === 'length') return data.length
        if (key === 'set')
          return (list, offset = 0) => {
            data.set(list, offset)
            for (let i = 0; i < list.length; i++) write(offset + i)
          }
        if (key === 'fill')
          return (value, start = 0, end = data.length) => {
            assert.ok(start >= 0 && end <= data.length && start < end)
            data.fill(value, start, end)
            event('for(int i=(int)p[1];i<(int)p[2];i++)a' + index + '[i]=p[3];', [
              start,
              end,
              data[start],
            ])
          }
        assert.ok(numericIndex(key) && +key < data.length, 'Unexpected array read on ' + name)
        event(load, [+key, data[key]], true)
        return data[key]
      },
      set(target, key, value) {
        assert.ok(numericIndex(key) && +key < data.length)
        data[key] = value
        write(+key)
        return true
      },
    })
  }
  return {
    api: {
      exports: e,
      arrays: a,
      manifest,
      call(name, ...args) {
        const fn = manifest.functions.find(x => x.name === name)
        const value = e[name](...fn.params.map((p, i) => args[i] ?? p.default))
        return fn.result === 'bool' ? !!value : value
      },
    },
    finish() {
      assert.ok(events.length > 0 && checks > 0, 'Expected at least one observable native value')
      const table = new Float64Array(events.length * width)
      for (const [i, row] of events.entries()) table.set(row, i * width)
      const input = Buffer.from(table.buffer)
      const code = `
static void expect_value(double actual,double expected,double tolerance,int step) {
  if(actual==expected || (isnan(actual)&&isnan(expected)))return;
  if(isfinite(actual)&&isfinite(expected)&&fabs(actual-expected)<=tolerance*fmax(1.0,fabs(expected)))return;
  fprintf(stderr,"native observation %d returned %.17g, expected %.17g\\n",step,actual,expected);
  exit(1);
}
int main(void){
  double p[${width}];
  for(int step=0;step<${events.length};step++){
    if(fread(p,sizeof(double),${width},stdin)!=${width})return 2;
    switch((int)p[0]){
${Array.from(operations, ([body, id]) => '      case ' + id + ': ' + body + ' break;').join('\n')}
      default: return 3;
    }
  }
  puts("ok");
  return 0;
}
`
      return { code, input, checks }
    },
  }
}
