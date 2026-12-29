// Real C11 builds, two independently-owned simulation instances and a
// native JVM invocation of the very same JNI bindings the APK packages.
import './ports-source.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync as read,
  writeFileSync as write,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { example, examples } from './ports-fixtures.mjs'
import { choices, describeSelection } from '../packages/studio/ports/selection.mjs'
const { exportGame, plan, checkExport } = await import('../packages/studio/ports/index.mjs')
const { values } = parseArgs({
  options: {
    out: { type: 'string' },
    only: { type: 'string' },
    jdk: { type: 'string' },
    simulator: { type: 'boolean' },
    sanitizer: { type: 'boolean' },
    'android-api': { type: 'string' },
    ecj: { type: 'string' },
    cc: { type: 'string' },
  },
})
assert.ok(values.out, 'Use --out NEW_DIRECTORY')
const selected = values.only ? [values.only] : examples
const dir = resolve(values.out)
mkdirSync(dir)
mkdirSync(join(dir, 'checks'))
const run = (bin, args, cwd) =>
  execFileSync(bin, args, { cwd, encoding: 'utf8', timeout: 240000, maxBuffer: 16 << 20 }).trim()
const json = path => JSON.parse(read(path, 'utf8'))
const metrics = []
const cc = values.cc ?? 'cc'
const flags = [
  '-std=c11',
  '-ffp-contract=off',
  '-fno-math-errno',
  ...(values.sanitizer
    ? [
        '-O1',
        '-g',
        '-fno-omit-frame-pointer',
        '-fsanitize=address,undefined',
        '-fno-sanitize-recover=all',
      ]
    : ['-O2']),
]
const jdk = values.jdk && resolve(values.jdk)
const api = values['android-api'] && resolve(values['android-api'])
if (api) assert.ok(jdk, 'Pass --jdk with --android-api')
const mobile = { target: 'abi,ios,android', mobileRuntime: 'native' }
assert.ok(choices.some(t => t.id === 'abi'))
assert.match(
  describeSelection({ targets: ['ios', 'abi'], mobileRuntime: 'native' }).scripts['build:ports'],
  /--mobile-runtime native/,
)
assert.throws(() => describeSelection({ targets: ['web'], mobileRuntime: 'native' }), /Android/)
assert.throws(
  () => describeSelection({ targets: ['android'], mobileRuntime: 'raw && echo' }),
  /runtime/,
)
const probe = example('sparks')
assert.equal(plan(probe, { target: 'ios' }).mobileRuntime, 'webview')
assert.equal(plan(probe, mobile).mobileRuntime, 'native')
assert.throws(() => plan(probe, { target: 'web', mobileRuntime: 'native' }), /Android/)
assert.throws(() => plan(probe, { target: 'ios', mobileRuntime: 'unknown' }), /runtime/)

const concurrency = `#include "veyra_port.h"
#include <cassert>
#include <cstdint>
#include <fstream>
#include <iterator>
#include <thread>
#include <vector>
#include <cstdio>
int main() {
    std::ifstream input("art.bin",std::ios::binary);
    std::vector<char> asset((std::istreambuf_iterator<char>(input)),std::istreambuf_iterator<char>());
    assert(!asset.empty());
    uint32_t outputs[3]={};
    auto play=[&](int index){
        vgp_options options;
        vgp_defaults(&options);
        vgp_game *game=nullptr;
        assert(vgp_open(&game,&options,asset.data(),asset.size())==VGP_OK);
        assert(vgp_replay_begin(game)==VGP_OK);
        for(unsigned n=0;n<100000 && (unsigned)vgp_read(game)->tick<vgp_recorded_count();n++){
            uint32_t ticks=0;
            uint64_t dt=index==0?100000000:index==1?33333333:16666667;
            assert(vgp_advance(game,dt,&ticks)==VGP_OK);
            if(n%213==0) assert(vgp_pixels(game));
        }
        assert(vgp_verify(game)==VGP_OK);
        auto p=vgp_pixels(game);
        auto d=vgp_size(game);
        uint32_t sum=2166136261u;
        for(size_t n=0;n<size_t(d->width)*d->height;n++)sum=(sum^p[n])*16777619u;
        outputs[index]=sum;
        vgp_close(game);
        vgp_defaults(&options);
        options.history_ticks=1;
        options.max_width=196;
        options.max_height=100;
        assert(vgp_open(&game,&options,asset.data(),asset.size())==VGP_OK);
        assert(vgp_step(game,0)==VGP_OK&&vgp_step(game,0)==VGP_OK);
        uint8_t bytes[128];
        assert(!vgp_save_size(game)&&vgp_save(game,bytes,sizeof bytes)==VGP_CAPACITY);
        assert(vgp_reset(game)==VGP_OK&&vgp_save_size(game)==52);
        assert(vgp_contact(game,4,0,VGP_DOWN,0,0)==VGP_OK);
        assert(vgp_contact(game,7,0,VGP_DOWN,0,0)==VGP_OK);
        assert(vgp_contact(game,4,0,VGP_UP,0,0)==VGP_OK);
        uint32_t ticks=0;
        const int hz=vgp_read(game)->hz;
        const uint64_t step=(1000000000ull+hz-1)/hz;
        assert(vgp_advance(game,step,&ticks)==VGP_OK&&ticks==1);
        assert(vgp_save(game,bytes,sizeof bytes)==VGP_OK && (bytes[52]&1)==1);
        assert(vgp_reset(game)==VGP_OK);
        for(int i=0;i<16;i++){
            assert(vgp_contact(game,4,-1,VGP_DOWN,.5,.5)==VGP_OK);
            assert(vgp_contact(game,4,-1,VGP_UP,.5,.5)==VGP_OK);
        }
        assert(vgp_contact(game,4,-1,VGP_DOWN,.5,.5)==VGP_CAPACITY);
        vgp_clear(game);
        assert(vgp_contact(game,4,-1,VGP_DOWN,.5,.5)==VGP_OK);
        assert(vgp_contact(game,4,-1,VGP_CANCEL,.5,.5)==VGP_OK);
        assert(vgp_advance(game,step,&ticks)==VGP_OK&&ticks==1);
        assert(vgp_save(game,bytes,sizeof bytes)==VGP_OK && bytes[52]==0&&bytes[53]==0);
        vgp_close(game);
    };
    std::thread a(play,0),b(play,1),c(play,2);
    a.join(); b.join(); c.join();
    assert(outputs[0]==outputs[1]&&outputs[1]==outputs[2]);
    std::printf("%08x\\n",outputs[0]);
}
`

const java = `package veyra.player;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.Locale;
public class JNIReplay {
    private static int hash(NativeGame game){
        int sum=0x811c9dc5;
        for(int pixel:game.pixels)sum=(sum^pixel)*16777619;
        return sum;
    }
    public static void main(String[] args) throws Exception {
        byte[] art=Files.readAllBytes(Path.of("art.bin"));
        try { new NativeGame(art,960,640,1); throw new AssertionError(); }
        catch(IllegalStateException expected) {}
        try (NativeGame a=new NativeGame(art,960,640,64L<<20);
             NativeGame b=new NativeGame(art,960,640,64L<<20)) {
            int before=hash(a);
            a.replay();
            for(int i=0;i<50000 && a.tick()<a.recordedTicks;i++) {
                a.advance(i%2==0?7900000:22000000);
                a.read(false);
            }
            a.read(true);
            assert a.verify()&&a.result()==1&&a.tick()==a.recordedTicks;
            assert b.tick()==0&&hash(b)==before;
            byte[] save=a.save();
            save[10]^=1;
            assert !b.restore(save)&&b.tick()==0;
            save[10]^=1;
            assert b.restore(save)&&b.paused();
            assert a.tick()==b.tick()&&a.verify()&&b.verify();
            assert Arrays.equals(a.pixels,b.pixels);
            assert Arrays.equals(a.values,b.values);
            b.reset();
            assert !b.paused()&&b.tick()==0;
            assert !b.contact(2,-1,NativeGame.DOWN,Double.NaN,.5);
            assert b.contact(2,0,NativeGame.DOWN,0,0);
            assert b.contact(3,-1,NativeGame.DOWN,.25,.5);
            assert !b.contact(4,-1,NativeGame.DOWN,.5,.5);
            b.clear();
            b.pause(true);
            assert !b.buttons(1);
            b.pause(false);
            assert b.buttons(1);
            b.close();
            try { b.step(0); throw new AssertionError(); }
            catch(IllegalStateException expected) {}
            System.out.printf(Locale.US,"%d %08x %08x%n",a.tick(),before,hash(a));
        }
    }
}
`

for (const name of selected) {
  const game = example(name)
  const root = join(dir, name),
    scratch = join(dir, 'checks', name)
  mkdirSync(scratch)
  const result = exportGame(game, { ...mobile, out: root })
  assert.ok(checkExport(root).verified)
  assert.equal(result.projectSHA256, plan(game, mobile).projectSHA256)
  assert.equal(result.recordedTicks, game.state.tick)
  const paths = { abi: 'abi', ios: 'ios/Native', android: 'android/app/src/main/cpp' }
  for (const item of result.artifacts) {
    const { type } = item
    if (type !== 'abi') assert.equal(item.runtime, 'native')
    for (const file of [
      'board.h',
      'board.c',
      'game.c',
      'game.h',
      'veyra_port.c',
      'veyra_port.h',
      'art.h',
      'port_config.h',
    ])
      assert.ok(read(join(root, paths[type], file)).equals(read(join(root, 'abi', file))))
    const assets = join(root, type === 'android' ? 'android/app/src/main/assets' : paths[type])
    assert.ok(read(join(root, 'abi/art.bin')).equals(read(join(assets, 'art.bin'))))
    assert.equal(json(join(root, item.profile)).projectSHA256, result.projectSHA256)
  }
  assert.ok(!result.files.some(f => /\.(html|wasm|js|mjs)$/.test(f.path)))
  const jpath = join(root, 'android/app/src/main/java/veyra/player')
  assert.doesNotMatch(read(join(jpath, 'GameActivity.java'), 'utf8'), /android\.webkit|WebView/)
  assert.doesNotMatch(read(join(root, 'ios/GameApp.m'), 'utf8'), /WebKit|WKWebView/)
  assert.doesNotMatch(
    read(join(root, 'android/app/src/main/AndroidManifest.xml'), 'utf8'),
    /INTERNET/,
  )
  const folder = join(scratch, 'abi')
  cpSync(join(root, 'abi'), folder, { recursive: true })
  const sources = ['game', 'board', 'veyra_port']
  const objects = sources.map(n => n + '.o')
  for (const src of sources)
    run(cc, [...flags, '-fPIC', '-c', src + '.c', '-o', src + '.o'], folder)
  const build = (source, output) =>
    run(cc, [...flags, ...objects, source + '.c', '-lm', '-o', output], folder)
  build('demo', 'demo')
  build('verify', 'verify')
  const demo = JSON.parse(run('./demo', [], folder))
  const check = JSON.parse(run('./verify', [], folder))
  assert.equal(check.tick, game.state.tick)
  assert.equal(check.result, 1)
  assert.equal(check.memoryBytes, demo.bytes)
  assert.ok(check.restorePeakBytes > check.memoryBytes)
  assert.notEqual(check.start, check.finish)
  write(join(folder, 'threads.cpp'), concurrency)
  const cxx = cc.endsWith('/clang') ? cc + '++' : 'c++'
  run(
    cxx,
    [
      '-std=c++17',
      '-pthread',
      '-O2',
      ...(values.sanitizer ? ['-fsanitize=address,undefined'] : []),
      'threads.cpp',
      ...objects,
      '-lm',
      '-o',
      'threads',
    ],
    folder,
  )
  assert.equal(run('./threads', [], folder), check.finish)
  const proof = {
    name,
    projectSHA256: result.projectSHA256,
    ...check,
    jni: false,
    activity: false,
    iosBuild: false,
  }
  if (jdk) {
    assert.ok(!values.sanitizer, 'Run sanitized C checks separately from the JVM')
    const cp = join(folder, 'classes')
    mkdirSync(cp)
    write(join(folder, 'JNIReplay.java'), java)
    run(
      join(jdk, 'bin/javac'),
      ['--release', '17', '-d', cp, join(jpath, 'NativeGame.java'), 'JNIReplay.java'],
      folder,
    )
    if (api) {
      if (values.ecj)
        run(
          join(jdk, 'bin/java'),
          [
            '-jar',
            resolve(values.ecj),
            '-17',
            '-proc:none',
            '-cp',
            api + ':' + cp,
            '-d',
            cp,
            join(jpath, 'GameActivity.java'),
          ],
          folder,
        )
      else
        run(
          join(jdk, 'bin/javac'),
          [
            '-Xlint:-options',
            '-proc:none',
            '--release',
            '17',
            '-cp',
            api + ':' + cp,
            '-d',
            cp,
            join(jpath, 'GameActivity.java'),
          ],
          folder,
        )
      proof.activity = true
    }
    const apple = process.platform === 'darwin'
    run(
      cc,
      [
        ...flags,
        '-fPIC',
        apple ? '-dynamiclib' : '-shared',
        '-fvisibility=hidden',
        '-I.',
        '-I' + join(jdk, 'include'),
        '-I' + join(jdk, 'include', apple ? 'darwin' : 'linux'),
        join(root, paths.android, 'native-jni.c'),
        ...objects,
        '-lm',
        '-o',
        apple ? 'libveyra_game.dylib' : 'libveyra_game.so',
      ],
      folder,
    )
    const output = run(
      join(jdk, 'bin/java'),
      ['-ea', '-Xcheck:jni', '-Djava.library.path=.', '-cp', cp, 'veyra.player.JNIReplay'],
      folder,
    )
    assert.equal(output, check.tick + ' ' + check.start + ' ' + check.finish)
    proof.jni = true
  }
  if (values.simulator) {
    const sim = join(scratch, 'simulator')
    cpSync(join(root, 'ios'), sim, { recursive: true })
    run('sh', ['simulator.sh'], sim)
    assert.ok(existsSync(join(sim, 'build/Game.app/Game')))
    proof.iosBuild = true
  }
  assert.ok(checkExport(root).verified)
  metrics.push(proof)
  write(join(dir, 'abi-results.json'), JSON.stringify(metrics, null, 2) + '\n')
  console.log(
    name,
    check.tick,
    check.finish,
    check.memoryBytes,
    proof.jni ? 'JVM' : 'C++',
    proof.iosBuild ? 'iOS' : '',
  )
}
