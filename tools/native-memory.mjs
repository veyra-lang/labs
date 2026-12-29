// Optional macOS exit-time leak check of a program built from this checkout.
// No existing process is attached. No heap contents or stack traces are saved.
import { compileC } from '../src/native.mjs'
import { execFileSync, spawnSync } from 'node:child_process'
import { writeFileSync as write, mkdirSync, mkdtempSync } from 'node:fs'
import { resolve } from 'node:path'
import { cpus, release } from 'node:os'
if (process.platform !== 'darwin')
  throw Error('Use tools/sanitize.mjs on a host with LeakSanitizer support.')
const source = `
  buffer frame:byte[1048576]
  world Region[16,16,16] chunk 8 {air,rock}
  net Controller[8] {16 tanh 4 linear}
  list commands:int[] limit 16384
  text label[] limit 512
  pub fn stage(count:int)->int{
    commands.clear()
    label.set("Commands ")
    for i in 0..count {
      if !commands.tryPush(i) { break }
    }
    label.appendInt(commands.len)
    return commands.len
  }
  pub fn tick(seed:int)->int{
    for i in 0..256 {frame[i*4096]=(i+seed)&255}
    Region.set(7,7,7,Region.rock)
    Controller.seed(seed)
    Controller.predict()
    return Region.mesh(0)
  }
`
const { code, manifest } = compileC(source, { library: true })
const host = `
int main(void){
  for(int i=1;i<=1000;i++){
    vy_state *s=vy_new();
    if(!s)return 1;
    int32_t n=0;
    if(vy_call_tick(s,i,&n)||n!=6)return 2;
    size_t size=0;
    uint8_t *frame=vy_buffer(s,"frame",&size);
    if(!frame||size!=1048576||frame[255*4096]!=((255+i)&255))return 3;
    if(vy_call_stage(s,20000,&n)||n!=16384)return 5;
    int32_t *items=vy_buffer(s,"_seq_commands_data",&size);
    if(!items||size!=65536||items[16383]!=16383)return 6;
    size_t labelBytes=0;
    uint8_t *label=vy_buffer(s,"_seq_label_data",&labelBytes);
    if(!label||labelBytes<14||memcmp(label,"Commands 16384",14))return 7;
    vy_reset(s);
    if(frame[255*4096]!=0)return 4;
    if(vy_buffer(s,"_seq_commands_data",&size)||size!=0)return 8;
    if(vy_buffer(s,"_seq_label_data",&size)||size!=0)return 9;
    if(vy_call_stage(s,100,&n)||n!=100)return 10;
    vy_free(s);
  }
  puts("1000 instances released");
  return 0;
}`
mkdirSync('.tmp', { recursive: true })
const dir = mkdtempSync(resolve('.tmp/native-lifetime-'))
write(dir + '/app.c', code + host)
const cc = process.env.CC || 'cc'
execFileSync(cc, [
  '-std=c11',
  '-O2',
  '-ffp-contract=off',
  dir + '/app.c',
  '-o',
  dir + '/app',
  '-lm',
])
const run = spawnSync(
  '/usr/bin/leaks',
  ['--noContent', '--quiet', '--nostacks', '--atExit', '--', dir + '/app'],
  { encoding: 'utf8', timeout: 45000 },
)
const output = run.stdout + '\n' + run.stderr
const m = output.match(/(\d+) leaks? for (\d+) total leaked bytes/)
if (run.status !== 0 || !m || !output.includes('1000 instances released')) {
  const log = output
    .split('\n')
    .filter(l => /leak|error|denied|permitted|failed|1000 instances/i.test(l))
    .slice(0, 8)
  throw Error('Exit-time leak scan failed: ' + run.status + ' ' + log.join(' ').slice(0, 440))
}
const result = {
  when: new Date().toISOString(),
  os: 'darwin ' + release(),
  cpu: cpus()[0]?.model,
  cc: execFileSync(cc, ['--version'], { encoding: 'utf8' }).split('\n')[0],
  tool: 'macOS leaks --atExit',
  instances: 1000,
  declaredBytes: manifest.footprint.payload,
  dynamic: { listLimit: 16384, textLimit: 512, afterResetBytes: 0, regrownItems: 100 },
  leaks: Number(m[1]),
  leakedBytes: Number(m[2]),
}
console.log(result)
const out = process.argv.includes('--check') ? '.tmp' : 'results'
mkdirSync(out, { recursive: true })
write(out + '/native-memory.json', JSON.stringify(result, null, 2) + '\n')
