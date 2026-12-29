"""Build the measured executables in a new directory. No package downloads."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
from scenario import MAX_BYTES, main_tape, random_tape, reference

HERE = Path(__file__).resolve().parent


def digest(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def write_json(path, obj):
    Path(path).write_text(json.dumps(obj, indent=2, ensure_ascii=False)+'\n', encoding='utf8')


def run(args, *, data=None, extra=None, fail=False):
    result = subprocess.run([str(s) for s in args], input=data, capture_output=True,
                            env={**os.environ, **(extra or {})}, timeout=180)
    if (result.returncode != 0) != fail:
        print(result.stdout.decode(errors='replace')[-1500:], file=sys.stderr)
        print(result.stderr.decode(errors='replace')[-1500:], file=sys.stderr)
        raise RuntimeError(f'Unexpected exit {result.returncode} from {Path(args[0]).name}')
    return result.stdout.decode(errors='replace').strip()


def binary(name):
    path = shutil.which(name)
    if not path:
        raise RuntimeError(f'Cannot locate {name}. Install this tool or pass its executable path.')
    return Path(path).absolute()


def snapshot(root, folder):
    # Compile an isolated copy, preserving an in-progress checkout and its build.
    folder.mkdir()
    shutil.copyfile(root/'Makefile', folder/'Makefile')
    shutil.copytree(root/'compiler', folder/'compiler')
    shutil.copytree(root/'src'/'standard', folder/'src'/'standard')
    run(['make', '-C', folder, 'verify'])
    source = digest(folder/'compiler/veyrac.wasm')
    boot = digest(folder/'build/veyra.wasm')
    if source != boot:
        raise RuntimeError('The checked-in Wasm does not match the bootstrapped compiler. Synchronize the compiler snapshot.')
    return dict(wasm=source, nativeSource=digest(folder/'build/veyra.c'),
                unit=digest(folder/'build/compiler.vey'), selfRebuild=True)


def build(options):
    root, out = options.root.resolve(), options.out.resolve()
    out.mkdir(parents=True)
    cc, cxx = binary(options.cc), binary(options.cxx)
    rust, go, node = binary(options.rustc), binary(options.go), binary(options.node)
    scope = out/'compiler-copy'
    provenance = snapshot(root, scope)
    driver = scope/'build/veyra'
    build = out/'bin'
    build.mkdir()
    native = ['veyra', 'cpp', 'rust', 'go']
    wasm = ['veyra-wasm']
    versions = {
        'system':platform.system()+' '+platform.release(), 'machine':platform.machine(),
        'python':platform.python_implementation()+' '+platform.python_version(),
        'node':run([node,'--version']),
        'rust':run([rust,'--version']),
        'go':run([go,'version'],extra={'GOTOOLCHAIN':'local'}),
        'cc':run([cc,'--version']).splitlines()[0],
        'cxx':run([cxx,'--version']).splitlines()[0],
        'veyra':run([driver,'--help']).splitlines()[0],
    }
    versions['processor'] = platform.processor() or platform.machine()
    # Both driver-produced libraries are checked independently against the
    # instrumented translation units before collecting process measurements.
    run([cc,'-O2','-std=c11','-I',scope/'compiler/host',HERE/'emit.c',
         scope/'build/veyra.c','-lm','-o',build/'emit'])
    run([cc,'-O3','-std=c11','-c',HERE/'driver.c','-o',build/'driver.o'])
    native_cfg = {}
    canonical = (HERE/'particles.vey').read_text(encoding='utf8')
    for mode in ('fixed','grow'):
        target=build/mode
        target.mkdir()
        fixed = mode == 'fixed'
        flags = ['-O3','-std=c11','-ffp-contract=off','-fno-math-errno',
                 '-I',target,'-DFIXED='+str(int(fixed))]
        program = canonical
        if fixed:
            program = program.replace('int[] limit 1048600','int[1048600]').replace(
                'pool.reserve(words)','words <= pool.capacity')
        path = target/'particles.vey'
        path.write_text(program,encoding='utf8')
        checks=json.loads(run([driver,'test',path,'--json']))
        assert checks['ok'] and checks['assertions'] >= 7
        # A storage budget one byte below the declared maximum must be refused.
        small=run([driver,'check',path,'--max-bytes',MAX_BYTES-1,'--json'],fail=True)
        invalid=json.loads(small)
        assert not invalid['ok'] and invalid['diagnostics']
        run([driver,'check',path,'--max-bytes',MAX_BYTES])
        run([driver,'build',path,'--max-bytes',MAX_BYTES,'--lib','-o',target/'game.a'])
        run([driver,'build',path,'--max-bytes',MAX_BYTES,'--strip','-o',target/'game.wasm'])
        run([build/'emit',target/'generated.c',target/'generated.h'],data=path.read_bytes())
        assert digest(target/'generated.h')==digest(target/'game.h')
        run([cc,*flags,HERE/'veyra-host.c',target/'game.a',build/'driver.o','-lm','-o',target/'clean'])
        run([cc,*flags,'-DAUDIT',HERE/'veyra-host.c',HERE/'veyra-calls.c',
             build/'driver.o','-lm','-o',target/'veyra'])
        run([cxx,'-O3','-std=c++20','-DFIXED='+str(int(fixed)),HERE/'particles.cpp',
             build/'driver.o','-o',target/'cpp'])
        args=[rust,HERE/'particles.rs','--edition=2021','-O','-C','panic=abort','-C','strip=symbols']
        if fixed:
            args.extend(['--cfg','fixed'])
        run([*args,'--crate-type=staticlib','-o',target/'rust.a'])
        libs=['-lm'] if sys.platform=='darwin' else ['-ldl','-lpthread','-lm']
        run([cc,build/'driver.o',target/'rust.a',*libs,'-o',target/'rust'])
        if options.rust_wasm:
            run([*args,'--target','wasm32-unknown-unknown','--crate-type=cdylib','-o',target/'rust.wasm'])
        inspect=json.loads(run([driver,'inspect',path,'--native']))
        native_cfg[mode]={'sourceSHA256':digest(path),'generatedCSHA256':digest(target/'generated.c'),
                          'wasmSHA256':digest(target/'game.wasm'),'assertions':checks['assertions'],
                          'underBudgetDiagnostic':invalid['diagnostics'][0]['code'],
                          'headerMatched':True,'footprint':inspect['footprint']}
    if options.rust_wasm:
        wasm.append('rust-wasm')
    if options.zig:
        zig = binary(options.zig)
        versions['zig']=run([zig,'version'])
        run([zig,'build-obj','-O','ReleaseSafe','-lc','--cache-dir',out/'zig-local',
             '--global-cache-dir',out/'zig-global','-femit-bin='+str(build/'zig.o'),HERE/'particles.zig'])
        run([cc,build/'zig.o',build/'driver.o','-o',build/'zig'])
        native.append('zig')
    if options.swiftc:
        swift = binary(options.swiftc)
        versions['swift']=run([swift,'--version']).splitlines()[0]
        run([swift,'-swift-version','5','-parse-as-library','-O','-module-cache-path',out/'swift-cache',
             HERE/'particles.swift',build/'driver.o','-o',build/'swift'])
        native.append('swift')
    run([go,'build','-trimpath','-o',build/'go',HERE/'particles.go'],
        extra={'GOCACHE':str(out/'go-cache'),'GOTOOLCHAIN':'local','GOPROXY':'off','CGO_ENABLED':'0'})
    for file in ['particles.mts','particles.py']:
        shutil.copyfile(HERE/file,build/file)
    for name in ['main','random']:
        tape=main_tape() if name=='main' else random_tape()
        write_json(out/(name+'.json'),reference(tape))
    signatures={p.name:digest(p) for p in sorted(HERE.iterdir())
                if p.suffix in {'.vey','.c','.h','.cpp','.rs','.swift','.zig','.go','.mts'}
                or p.name in ('prepare.py','measure.py','scenario.py')}
    binaries = {p.relative_to(build).as_posix():digest(p) for p in sorted(build.rglob('*'))
                if p.is_file() and (p.suffix in {'.mts','.py','.wasm'} or p.name in native+['clean'])}
    info={'binaries':binaries,'compiler':provenance,'versions':versions,'variants':native_cfg,'native':native,
          'wasm':wasm,'managed':['typescript','python'],'sourceFiles':signatures,
          'eventsSHA256':digest(out/'main.json'),'checksSHA256':digest(out/'random.json')}
    write_json(out/'build.json',info)
    print('Verified compiler',provenance['wasm'])
    print('Built',', '.join(native+wasm+info['managed']))


if __name__ == '__main__':
    cli=argparse.ArgumentParser()
    cli.add_argument('--root',type=Path,default=HERE.parent.parent)
    cli.add_argument('--out',type=Path,required=True)
    for name,default in [('cc','cc'),('cxx','c++'),('go','go'),('rustc','rustc'),('node','node')]:
        cli.add_argument('--'+name,default=default)
    cli.add_argument('--zig')
    cli.add_argument('--swiftc')
    cli.add_argument('--rust-wasm',action='store_true')
    if not __debug__:
        raise RuntimeError('Validation requires Python assertions.')
    build(cli.parse_args())
