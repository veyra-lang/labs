// Godot calls the same source generated for a native C library. No
// user-supplied method body or identifier is spliced into a script.
import { compileC } from '@veyra-lang/veyra/native'

const id = s =>
  /^[A-Za-z_][A-Za-z_0-9]*$/.test(s) && !s.startsWith('u__')
    ? s
    : 'u__' + Array.from(s, c => c.codePointAt(0).toString(16)).join('_')
const quoted = s =>
  '"' +
  Array.from(new TextEncoder().encode(s), x => '\\x' + x.toString(16).padStart(2, '0')).join('') +
  '"'
const type = {
  int: 'INT_ARG',
  bool: 'BOOL_ARG',
  real: 'FLOAT_ARG',
  double: 'FLOAT_ARG',
  void: 'EMPTY',
  series: 'SERIES',
}
const ctype = { int: 'int32_t', real: 'float', double: 'double', bool: 'int32_t' }
const hostType = { int: 'int64_t', real: 'double', double: 'double', bool: 'GDExtensionBool' }
const getter = { int: 'integer', real: 'number', double: 'number', bool: 'boolean' }

export function methods(name, prelude, entries) {
  if (typeof name !== 'string' || !/^[A-Z][A-Za-z0-9_]{1,63}$/.test(name))
    throw Error(
      'A Godot class name must begin with a capital letter and use 2 to 64 ASCII letters, digits or underscores.',
    )
  const maxArgs = Math.max(1, ...entries.map(d => d.params.length))
  if (maxArgs > 64 || entries.length > 2048)
    throw Error('Use a smaller Godot interface, up to 64 arguments and 2,048 methods.')
  if (new Set(entries.map(m => m.name)).size !== entries.length)
    throw Error('Godot methods need distinct names.')
  const list = [],
    bodies = []
  for (const [index, m] of entries.entries()) {
    if (!/^[A-Za-z_][A-Za-z_0-9]*$/.test(m.name) || !Object.hasOwn(type, m.result))
      throw Error('Unsupported method in Godot extension.')
    const args = m.params.map(a => type[a.type]).join(', ') || 'EMPTY'
    const names = m.params.map(a => quoted(a.name)).join(', ') || 'NULL'
    list.push(
      `    {"${m.name}", ${type[m.result]}, ${m.params.length}, {${args}}, {${names}}, ${index}}`,
    )
    bodies.push(`    case ${index}: {
        ${m.body.split('\n').join('\n        ')}
        break;
    }`)
  }
  return {
    'settings.h': `#define VY_CLASS "${name}"
#define VY_MAX_ARGS ${maxArgs}
`,
    'api.json':
      JSON.stringify({ name, methods: entries.map(({ body, ...m }) => m) }, null, 2) + '\n',
    'methods.inc': `${prelude}
static Method methods[] = {
${list.join(',\n')}
};

static void dispatch(Instance *self, unsigned code, const void *const *args, void *ret) {
    (void)args;
    switch (code) {
${bodies.join('\n')}
    }
}
`,
  }
}

function call(fn) {
  const { params, result } = fn,
    args = ['self->vm'],
    code = []
  const record = result === 'record'
  if (record) {
    // Godot already transports channels as PackedFloat64Array. Each
    // supported scalar, including the full int domain, fits losslessly.
    for (const [i, field] of fn.results.entries()) code.push(`${ctype[field.type]} out${i}=0;`)
  } else if (result !== 'void') {
    code.push(`${ctype[result]} out=0;`)
    code.push(`*(${hostType[result]}*)ret=0;`)
  }
  for (const [i, p] of params.entries()) {
    const raw = `${getter[p.type]}(args[${i}])`
    if (p.type === 'int' || p.type === 'real')
      code.push(`if (!${p.type === 'int' ? 'fits32' : 'fits'}(${raw})) {self->status=4;break;}`)
    args.push(`(${ctype[p.type]})${raw}`)
  }
  if (record) args.push(...fn.results.map((_, i) => '&out' + i))
  else if (result !== 'void') args.push('&out')
  code.push(`self->status=vy_call_${id(fn.name)}(${args.join(', ')});`)
  if (record) {
    code.push('if (self->status) break;')
    code.push('double *dest=series(ret,' + fn.results.length + ');')
    code.push('if (!dest) {self->status=10;break;}')
    for (const i of fn.results.keys()) code.push('dest[' + i + ']=out' + i + ';')
    return {
      ...fn,
      result: 'series',
      name: 'vy_' + id(fn.name),
      source: fn.name,
      body: code.join('\n'),
    }
  }
  if (result !== 'void') code.push(`if(!self->status) *(${hostType[result]}*)ret=out;`)
  return { ...fn, name: 'vy_' + id(fn.name), source: fn.name, body: code.join('\n') }
}
// A double cannot represent every 64-bit integer. Keep the same channel
// transport and publish two exact unsigned 32-bit words, low word first.
function wordChannels({ name, size, ty }) {
  const access = quoted(name)
  const open = `size_t bytes=0;
unsigned char *values=vy_buffer(self->vm, ${access}, &bytes);
if(!values || bytes!=8u*${size}){ self->status=4;break; }`
  const words = size * 2
  const meta = { source: name, size: words, elementType: ty, wordOrder: 'low-high' }
  return [
    {
      ...meta,
      name: 'read_' + id(name),
      params: [],
      result: 'series',
      body: `${open}
double *dest=series(ret,${words});
if(!dest){self->status=10;break;}
for(int i=0;i<${size};i++){
    uint64_t bits;
    memcpy(&bits, values+8*i, 8);
    dest[2*i]=(uint32_t)bits;
    dest[2*i+1]=(uint32_t)(bits>>32);
}
self->status=0;`,
    },
    {
      ...meta,
      name: 'write_' + id(name),
      params: [{ type: 'series', name: 'data' }],
      result: 'bool',
      body: `*(GDExtensionBool*)ret=0;
${open}
if(length(args[0])!=${words}){ self->status=4;break; }
const double *src=const_data(args[0],0);
if(!src){ self->status=4;break; }
int valid=1;
for(int i=0;i<${words};i++){
    double v=src[i];
    if(!(v>=0 && v<=UINT32_MAX && trunc(v)==v)){valid=0;break;}
}
if(!valid){ self->status=4;break; }
for(int i=0;i<${size};i++){
    uint64_t bits=(uint64_t)src[2*i]|((uint64_t)src[2*i+1]<<32);
    memcpy(values+8*i, &bits, 8);
}
self->status=0;
*(GDExtensionBool*)ret=1;`,
    },
  ]
}

function channels(array) {
  const { name, ty, size } = array
  const access = quoted(name)
  if (ty === 'i64' || ty === 'u64') return wordChannels(array)
  const inner = ty === 'u32' ? 'uint32_t' : array.storage === 'byte' ? 'uint8_t' : ctype[ty]
  const key = id(name)
  const open = `size_t bytes=0;
${inner} *values=vy_buffer(self->vm, ${access}, &bytes);
if(!values || bytes!=sizeof(${inner})*${size}){ self->status=4;break;}`
  const invalid =
    array.storage === 'byte'
      ? '!(v>=0 && v<=255 && trunc(v)==v)'
      : ty === 'u32'
        ? '!(v>=0 && v<=UINT32_MAX && trunc(v)==v)'
        : ty === 'int'
          ? '!(v>=INT32_MIN && v<=INT32_MAX && trunc(v)==v)'
          : ty === 'bool'
            ? '(v!=0 && v!=1)'
            : ty === 'real'
              ? '!fits(v)'
              : null
  return [
    {
      name: 'read_' + key,
      source: name,
      size,
      params: [],
      result: 'series',
      body: `${open}
double *dest=series(ret,${size});
if (!dest) {self->status=10;break;}
for (int i=0;i<${size};i++) dest[i]=values[i];`,
    },
    {
      name: 'write_' + key,
      source: name,
      size,
      params: [{ type: 'series', name: 'data' }],
      result: 'bool',
      body: `*(GDExtensionBool*)ret=0;
${open}
if (length(args[0])!=${size}) { self->status=4; break; }
const double *src=const_data(args[0],0);
if (!src) { self->status=4; break; }
${
  invalid
    ? `int valid=1;
for(int i=0;i<${size};i++) {
    double v=src[i];
    if(${invalid}){ valid=0; break; }
}
if(!valid) { self->status=4; break; }`
    : ''
}
for(int i=0;i<${size};i++) values[i]=(${inner})src[i];
self->status=0;
*(GDExtensionBool*)ret=1;`,
    },
  ]
}

export function kernel(source, options = {}) {
  const { code, header, manifest } = compileC(source, {
    library: true,
    budget: options.budget ?? 3000000,
    maxBytes: 16 * 1048576,
    optimize: options.size ? 'size' : true,
  })
  if (manifest.growth)
    throw Error('Godot bindings require fixed storage. Use a fixed buffer for each host channel.')
  const entries = [
    { name: 'restart', params: [], result: 'void', body: 'vy_reset(self->vm); self->status=0;' },
    { name: 'status', params: [], result: 'int', body: '*(int64_t*)ret=self->status;' },
    {
      name: 'error_line',
      params: [],
      result: 'int',
      body: '*(int64_t*)ret=self->status && self->status!=4 && self->status!=10 ? vy_error_line(self->vm) : 0;',
    },
    {
      name: 'error_column',
      params: [],
      result: 'int',
      body: '*(int64_t*)ret=self->status && self->status!=4 && self->status!=10 ? vy_error_column(self->vm) : 0;',
    },
    ...manifest.functions.map(call),
    ...manifest.arrays
      .filter(a => a.kind === 'buffer' && a.size > 0 && !a.name.startsWith('$'))
      .flatMap(channels),
    ...manifest.globals
      .filter(g => !g.name.startsWith('$'))
      .map(g => ({
        name: 'state_' + id(g.name),
        source: g.name,
        result: g.ty,
        params: [],
        body: `const ${ctype[g.ty]} *p=vy_global(self->vm,${quoted(g.name)});
*(${hostType[g.ty]}*)ret=p?*p:0;
if(!p)self->status=4;`,
      })),
  ]
  const runtime = `#include "game.h"
typedef struct {vy_state *vm; int status;} Instance;
static Instance *new_instance(void) {
    Instance *self=calloc(1,sizeof(Instance));
    if(!self)return NULL;
    self->vm=vy_new();
    if(!self->vm){free(self);return NULL;}
    return self;
}
static void release(Instance *self){
    if(self){vy_free(self->vm);free(self);}
}
`
  const outputs = methods(options.className ?? 'VeyraKernel', runtime, entries)
  const firstView = manifest.views?.[0]?.channels?.[0]?.key
  if (firstView)
    outputs['api.json'] =
      JSON.stringify({ ...JSON.parse(outputs['api.json']), first_view: firstView }, null, 2) + '\n'
  return { 'game.c': code, 'game.h': header, ...outputs }
}
