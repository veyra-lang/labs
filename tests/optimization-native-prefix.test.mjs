import test from 'node:test'
import assert from 'node:assert/strict'
import {
  mkdtempSync,
  writeFileSync as write,
  readFileSync as read,
  existsSync,
  rmSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'
import { compileC } from '../src/native.mjs'

const library = `state vy_state=11
buffer vy_new:int[2]
pub fn tick(delta:int)->int{
    vy_state+=delta
    vy_new[0]=vy_state
    return vy_state
}
pub fn depth(n:int)->int=if n>0 {depth(n-1)+1} else {n}
`
function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), 'veyra-library-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  write(join(dir, 'module.vey'), library)
  const cli = (...args) =>
    spawnSync(process.execPath, [resolve('src/cli.mjs'), ...args, '--json'], {
      encoding: 'utf8',
      cwd: dir,
    })
  return { dir, cli }
}
test('native symbol prefixes affect only the host ABI and have a strict portable grammar', t => {
  const old = compileC(library, { library: true })
  assert.deepEqual(compileC(library, { library: true, prefix: 'vy' }), old)
  const current = compileC(library, { library: true, prefix: 'player_2' })
  const { library: originalABI, ...original } = old.manifest
  const { library: namedABI, ...renamed } = current.manifest
  assert.deepEqual(renamed, original)
  assert.equal(originalABI.prefix, 'vy')
  assert.equal(namedABI.prefix, 'player_2')
  assert.deepEqual(
    namedABI.functions,
    originalABI.functions.map(({ name }) => ({
      name,
      cName: 'player_2_call_' + name,
    })),
  )
  assert.match(current.header, /typedef struct player_2_state player_2_state;/)
  assert.match(current.header, /player_2_call_tick\(player_2_state/)
  assert.match(current.code, /strcmp\(name,"vy_new"\)/)
  assert.match(current.code, /strcmp\(name,"vy_state"\)/)
  assert.doesNotMatch(current.header, /\bvy_[a-z]/)
  assert.throws(() => compileC(library, { prefix: 'a' }), /native library/)
  for (const prefix of [
    '',
    'a\n',
    'a\nb',
    'x;y',
    '_start',
    '9abc',
    'bad__word',
    'bad_',
    'hello world',
    'x.y',
    'αβγ',
    null,
    7,
  ]) {
    assert.throws(
      () => compileC(library, { library: true, prefix }),
      /ASCII letter/,
      String(prefix),
    )
  }
  const { dir, cli } = temp(t)
  for (const args of [
    ['check', 'module.vey', '--prefix', 'one'],
    ['build', 'module.vey', '--prefix', 'one'],
    ['build', 'module.vey', '--native', '--prefix', 'one'],
    ['build', 'module.vey', '--lib', '--prefix', '9x'],
    ['build', 'module.vey', '--lib', '--fast', '--prefix', 'bad__name'],
  ]) {
    const event = cli(...args)
    assert.equal(event.status, 1, args.join(' '))
    assert.match(JSON.parse(event.stderr).error, /prefix/i)
  }
  for (const file of ['module.wasm', 'module.a', 'module.h', 'module'])
    assert(!existsSync(join(dir, file)))
})
test(
  'C and C++ hosts can link two prefixed modules and the unchanged default archive',
  {
    skip: spawnSync('cc', ['--version']).status !== 0 || !!spawnSync('ar', ['-V']).error,
  },
  t => {
    const { dir, cli } = temp(t)
    const names = ['round', 'Round', 'vy']
    for (const [i, prefix] of names.entries()) {
      const result = cli(
        'build',
        'module.vey',
        '--lib',
        '--budget',
        '3000',
        '-o',
        'part' + i + '.a',
        ...(i === 1 ? ['--fast', '--size'] : []),
        ...(prefix === 'vy' ? [] : ['--prefix', prefix]),
      )
      assert.equal(result.status, 0, result.stderr)
      if (i === 1) assert.equal(JSON.parse(result.stdout).compiler, 'veyrac')
      const header = read(join(dir, 'part' + i + '.h'), 'utf8')
      assert.match(header, new RegExp('int ' + prefix + '_call_tick'))
      assert.match(header, /9 recursive call limit/)
    }
    const host = `
#include "part1.h"
#include "part0.h"
#include "part2.h"
#include "part1.h"
#include <stdio.h>
int main(void){
  round_state *a=round_new();
  Round_state *b=Round_new();
  vy_state *c=vy_new();
  if(!a||!b||!c)return 1;
  int32_t x,y,z;
  size_t bytes=0;
  if(round_call_tick(a,1,&x)||Round_call_tick(b,3,&y)||vy_call_tick(c,8,&z))return 2;
  if(x!=12||y!=14||z!=19)return 3;
  if(*(int32_t*)round_global(a,"vy_state")!=12)return 4;
  if(*(int32_t*)Round_buffer(b,"vy_new",&bytes)!=14||bytes!=8)return 5;
  round_reset(a);
  if(round_call_depth(a,450,&x)!=9||!round_error_line(a)||!round_error_column(a))return 6;
  if(Round_error_line(b)||vy_error_line(c))return 7;
  if(round_call_tick(a,1,&x)||Round_call_tick(b,3,&y)||vy_call_tick(c,8,&z))return 8;
  round_free(a); Round_free(b); vy_free(c);
  printf("%d %d %d\\n",x,y,z);
  return 0;
}`
    const archives = names.map((_, i) => 'part' + i + '.a')
    for (const [compiler, ext, standard] of [
      ['cc', 'c', 'c11'],
      ['c++', 'cc', 'c++17'],
    ]) {
      if (compiler === 'c++' && spawnSync(compiler, ['--version']).status !== 0) continue
      const path = join(dir, 'host.' + ext)
      const executable = join(dir, process.platform === 'win32' ? 'host.exe' : 'host')
      write(path, host)
      execFileSync(compiler, ['-std=' + standard, path, ...archives, '-lm', '-o', executable], {
        cwd: dir,
      })
      assert.equal(execFileSync(executable, [], { cwd: dir, encoding: 'utf8' }).trim(), '12 17 27')
    }
  },
)
