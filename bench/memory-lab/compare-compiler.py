"""Rebuild just the Veyra workloads after a compiler change.

This is an output-equivalence check, not another memory measurement.
"""
import argparse
import json
from pathlib import Path
from prepare import binary, digest, run, snapshot, write_json
from scenario import MAX_BYTES

HERE=Path(__file__).resolve().parent


def compare(options):
    work=options.out.resolve()
    work.mkdir(parents=True)
    data=json.loads(options.reference.read_text(encoding='utf8'))
    cc=binary(options.cc)
    source=work/'checkout'
    compiler=snapshot(options.root.resolve(),source)
    driver=source/'build/veyra'
    run([cc,'-O2','-std=c11','-I',source/'compiler/host',HERE/'emit.c',
         source/'build/veyra.c','-lm','-o',work/'emit'])
    run([cc,'-O3','-std=c11','-c',HERE/'driver.c','-o',work/'driver.o'])
    receipt={'measuredCompiler':data['build']['compiler']['wasm'],'candidateCompiler':compiler['wasm'],
             'candidateSelfRebuild':True,'variants':{},'matchingGeneratedPrograms':True}
    canonical=(HERE/'particles.vey').read_text(encoding='utf8')
    for mode in ('fixed','grow'):
        target=work/mode
        target.mkdir()
        program=canonical
        if mode=='fixed':
            program=program.replace('int[] limit 1048600','int[1048600]').replace(
                'pool.reserve(words)','words <= pool.capacity')
        path=target/'particles.vey'
        path.write_text(program,encoding='utf8')
        checks=json.loads(run([driver,'test',path,'--json']))
        assert checks['ok'] and checks['assertions']>=7
        run([driver,'build',path,'--max-bytes',MAX_BYTES,'--lib','-o',target/'game.a'])
        run([driver,'build',path,'--max-bytes',MAX_BYTES,'--strip','-o',target/'game.wasm'])
        run([work/'emit',target/'generated.c',target/'generated.h'],data=path.read_bytes())
        assert digest(target/'generated.h')==digest(target/'game.h')
        flags=['-O3','-std=c11','-ffp-contract=off','-fno-math-errno','-I',target,'-DFIXED='+str(int(mode=='fixed'))]
        run([cc,*flags,HERE/'veyra-host.c',target/'game.a',work/'driver.o','-lm','-o',target/'clean'])
        run([cc,*flags,'-DAUDIT',HERE/'veyra-host.c',HERE/'veyra-calls.c',work/'driver.o','-lm','-o',target/'veyra'])
        before=data['build']['variants'][mode]
        observed={'sourceSHA256':digest(path),'generatedCSHA256':digest(target/'generated.c'),
                  'wasmSHA256':digest(target/'game.wasm')}
        same=all(observed[key]==before[key] for key in observed)
        receipt['matchingGeneratedPrograms'] &= same
        observed['sameWorkload']=same
        observed['nativeExecutables']={}
        for lane in ('clean','veyra'):
            original=data['build']['binaries'][mode+'/'+lane]
            current=digest(target/lane)
            observed['nativeExecutables'][lane]={'sha256':current,'match':current==original}
        receipt['variants'][mode]=observed
    write_json(work/'comparison.json',receipt)
    if not receipt['matchingGeneratedPrograms']:
        raise SystemExit('Generated source or Wasm changed. Rebuild and measure both policies again.')
    print('Both Veyra inputs, generated C programs and Wasm modules match.')
    if any(not entry['match'] for v in receipt['variants'].values() for entry in v['nativeExecutables'].values()):
        print('Native executable hashes differ. Check the build environment before comparing process figures.')
    else:
        print('Both audited and uninstrumented Veyra executables also match byte for byte.')


if __name__=='__main__':
    cli=argparse.ArgumentParser()
    cli.add_argument('--root',type=Path,default=HERE.parent.parent)
    cli.add_argument('--reference',type=Path,default=HERE.parent.parent/'results/memory-study.json')
    cli.add_argument('--out',type=Path,required=True)
    cli.add_argument('--cc',default='cc')
    if not __debug__:
        raise RuntimeError('Validation requires Python assertions.')
    compare(cli.parse_args())
