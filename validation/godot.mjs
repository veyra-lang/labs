// Compile the production generated dispatch C with the smallest local host
// implementing the scalar and packed-array calls. No Godot editor required.
import { kernel } from '../engine/packages/studio/godot/methods.mjs'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
const outputs = kernel(`struct P { x: real, y: double, live: bool, value: int }
buffer stamps: u64[2] = [9007199254740993, 18446744073709551615]
buffer offsets: i64[2] = [-9223372036854775808, -1]
buffer flags: u32[2] = [2147483648, 4294967295]
pub fn move(p: P) -> P = P(..p,x:p.x + 1.0)
pub fn exact() -> bool = stamps[0] == 18446744073709551615 && stamps[1] == 9007199254740993
pub fn signed() -> bool = offsets[0] == -1 && offsets[1] == -9223372036854775808`)
const methods = JSON.parse(outputs['api.json']).methods
const index = name => {
  const i = methods.findIndex(m => m.name === name)
  assert.ok(i >= 0, name)
  return i
}
const dir = mkdtempSync(join(tmpdir(), 'veyra-bridge-'))
try {
  for (const file of ['game.c', 'game.h', 'settings.h', 'methods.inc'])
    writeFileSync(join(dir, file), outputs[file])
  writeFileSync(
    join(dir, 'call.c'),
    `#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <float.h>
#include <stdint.h>
#include "settings.h"
typedef uint8_t GDExtensionBool;
typedef enum {EMPTY,INT_ARG,BOOL_ARG,FLOAT_ARG,SERIES} Type;
typedef struct {const char *name;Type result;int argc;Type args[VY_MAX_ARGS];const char *names[VY_MAX_ARGS];unsigned code;} Method;
typedef struct {int n;double values[8];} Series;
static double *series(void *out,int n) {Series *s=out; s->n=n;return n>8?NULL:s->values;}
static int length(const void *data) {return ((const Series*)data)->n;}
static const double *const_data(const void *data,int i){return ((const Series*)data)->values+i;}
static int64_t integer(const void *p){return *(const int64_t*)p;}
static double number(const void *p){return *(const double*)p;}
static int boolean(const void *p){return *(const GDExtensionBool*)p!=0;}
static int fits32(int64_t n){return n>=INT32_MIN&&n<=INT32_MAX;}
static int fits(double n){return n>=-FLT_MAX&&n<=FLT_MAX;}
#include "methods.inc"
#define VERIFY(cond) do { if(!(cond)) return __LINE__; } while(0)
int main(void){
 Instance *s=new_instance();
 VERIFY(s);
 Series a={0},b={0};
 double x=1.25,y=9007199254740991.0;
 int64_t value=-2147483648;
 GDExtensionBool live=1,ok=0;
 const void *p[]={&x,&y,&live,&value};
 dispatch(s,${index('vy_move')},p,&a);
 VERIFY(!s->status&&a.n==4&&a.values[0]==2.25&&a.values[1]==y&&a.values[2]==1&&a.values[3]==value);
 dispatch(s,${index('read_stamps')},NULL,&a);
 VERIFY(a.n==4&&a.values[0]==1&&a.values[1]==2097152&&a.values[2]==UINT32_MAX&&a.values[3]==UINT32_MAX);
 const void *arg[]={&b};
 b=a; b.values[0]=17; b.values[3]=0.5;
 dispatch(s,${index('write_stamps')},arg,&ok);
 VERIFY(!ok&&s->status==4);
 dispatch(s,${index('read_stamps')},NULL,&b);
 VERIFY(!memcmp(b.values,a.values,4*sizeof(double)));
 b.values[0]=b.values[1]=UINT32_MAX; b.values[2]=1; b.values[3]=2097152;
 dispatch(s,${index('write_stamps')},arg,&ok);
 VERIFY(ok && !s->status);
 dispatch(s,${index('vy_exact')},NULL,&ok); VERIFY(ok);
 dispatch(s,${index('read_offsets')},NULL,&a);
 VERIFY(a.n==4&&a.values[0]==0&&a.values[1]==2147483648.0&&a.values[2]==UINT32_MAX&&a.values[3]==UINT32_MAX);
 b.values[2]=0;b.values[3]=2147483648.0;
 dispatch(s,${index('write_offsets')},arg,&ok); VERIFY(ok);
 dispatch(s,${index('vy_signed')},NULL,&ok); VERIFY(ok);
 dispatch(s,${index('read_flags')},NULL,&a);VERIFY(a.n==2&&a.values[0]==2147483648.0&&a.values[1]==UINT32_MAX);
 b.n=2;b.values[0]=1;b.values[1]=4294967296.0;
 dispatch(s,${index('write_flags')},arg,&ok);VERIFY(!ok&&s->status==4);
 dispatch(s,${index('read_flags')},NULL,&a);VERIFY(a.values[0]==2147483648.0);
 release(s);
 return 0;
}
`,
  )
  execFileSync(
    'cc',
    [
      '-std=c11',
      '-fno-fast-math',
      '-ffp-contract=off',
      '-O2',
      'call.c',
      'game.c',
      '-lm',
      '-o',
      'probe',
    ],
    { cwd: dir },
  )
  execFileSync(join(dir, 'probe'), [], { cwd: dir })
  console.log(
    'Godot dispatch C passed record, unsigned, signed, last-bit and atomic channel checks.',
  )
} finally {
  rmSync(dir, { recursive: true, force: true })
}
