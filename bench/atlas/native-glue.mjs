export function nativeGlue(info) {
  return `
static vy_state* state;
void* ptr(int index) {
  if(!state)state=vy_new();
  char key[2]={"abrtxyzw"[index],0};
  return vy_buffer(state,key,NULL);
}
${info.map((v, i) => `${v.kind === 'double' ? 'double' : 'int32_t'} task${i}(void){${v.kind === 'double' ? 'double' : 'int32_t'} x;if(vy_call_task${i}(state,&x))abort();return x;}`).join('\n')}
`
}

// The standalone module stores its arrays directly and exposes vx_* entries.
// The timed functions take no arguments and return one scalar, as in the
// Rust and C++ libraries. The driver accesses pointers before timing only.
export function standaloneGlue(info) {
  const buffers = [...'abrtxyzw'].map((key, i) => 'case ' + i + ': return vx_' + key + '();')
  const exports = info.map(
    ({ kind }, i) =>
      `${kind === 'double' ? 'double' : 'int32_t'} task${i}(void) { return vx_task${i}(); }`,
  )
  return `
void* ptr(int index) {
    switch (index) {
        ${buffers.join('\n        ')}
        default: abort();
    }
}
${exports.join('\n')}
`
}
