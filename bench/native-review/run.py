"""Build the pinned native audit in a new directory. No installation or publishing."""
import argparse
import hashlib
import json
from pathlib import Path
import platform
import shutil
import subprocess as sp
import sys
import time
from datetime import datetime, timezone

ROOT=Path(__file__).resolve().parent
PINS=json.loads((ROOT/'inputs.json').read_text())
SELECTED={
    'original':['task43','task84','task22','task48','task17'],
    'neighbours':[f'near{q}{v}'for q in (43,84,22,48,17)for v in ('a','b')],
}

def digest(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()

def verify(p,sha):
    if not p.is_file()or p.is_symlink()or digest(p)!=sha:
        raise ValueError(f'Unrecognised input: {p.name}')

def record(path,obj):
    path.write_text(json.dumps(obj,indent=2,sort_keys=True)+'\n')

def bootstrap(args,slot):
    work=args.work/slot
    work.mkdir(parents=True,exist_ok=False)
    for name,pin in PINS['baseInputs'].items():
        rel=Path(name)
        if rel.is_absolute()or '..' in rel.parts or rel.parts[0]not in ('compiler','library'):raise ValueError(name)
        source=args.source/rel
        verify(source,pin)
        target=work/rel
        target.parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(source,target)
    shutil.copyfile(ROOT/'bootstrap.mk',work/'Makefile')
    if slot=='candidate':
        patch=ROOT/'compiler.patch'
        verify(patch,PINS['compilerPatch'])
        sp.run(['patch','-s','-p1','-F','0'],cwd=work,input=patch.read_bytes(),check=True)
        for name,pin in PINS['candidateInputs'].items():verify(work/name,pin)
    sp.run(['make','-j1','CC='+args.cc,'verify'],cwd=work,check=True)
    for name,pin in PINS['artifacts'][slot].items():verify(work/'build'/name,pin)
    return work/'build/veyra'

def cpu():
    result={'platform':platform.system(),'machine':platform.machine(),'kernel':platform.release()}
    source=Path('/proc/cpuinfo')
    if source.is_file():
        for line in source.read_text().split('\n\n')[0].splitlines():
            key,sep,text=line.partition(':')
            key=key.strip()
            if key=='model name':result['processor']=text.strip()
            if key=='flags':
                features=text.split()
                result['isa']=[w for w in features if w.startswith(('sse','avx','popcnt','bmi','fma'))]
    return result

def excerpts(source,names,dest):
    # Save the selected assembly bodies and omit build directory directives.
    lines=source.read_text().splitlines()
    out=[]
    for name in names:
        active=False
        for line in lines:
            if not active and line.startswith(('vx_'+name+':','_vx_'+name+':')):
                active=True
            if active:
                if '.file' not in line and '.ident' not in line:out.append(line)
                if '.cfi_endproc'in line or line.lstrip().startswith('.size'):break
        out.append('')
    dest.write_text('\n'.join(out))

def collect(source,target):
    for name in ('manifest.json','raw.json','comparisons.csv','cases.csv','summary.json'):
        path=source/name
        if path.exists():shutil.copyfile(path,target/name)
    for mode,names in SELECTED.items():
        folder=target/mode
        folder.mkdir(exist_ok=True)
        for stem in ('base','candidate'):
            code=source/mode/(stem+'.s')
            if code.exists():excerpts(code,names,folder/(stem+'.s'))
            for suffix in ['.log','.c']:
                f=source/mode/(stem+suffix)
                if f.is_file():shutil.copyfile(f,folder/f.name)
        for file in sorted((source/mode).glob('*.tsv')):
            shutil.copyfile(file,folder/file.name)
        for file in ('unit.rs','unit.vey','settings.h'):
            f=source/mode/file
            if f.is_file():shutil.copyfile(f,folder/file)
    for path in target.rglob('*'):
        if path.is_file() and any(term in path.read_bytes() for term in (b'/Users/',b'/home/runner/',b'/private/var/',b'file:///')):
            raise ValueError('Remove a build path from '+path.name)
    files=sorted(p for p in target.rglob('*')if p.is_file()and p.name!='SHA256SUMS')
    (target/'SHA256SUMS').write_text(''.join(f'{digest(p)}  {p.relative_to(target)}\n'for p in files))

def main(args):
    if args.measure and (platform.system(),platform.machine())!=('Linux','x86_64'):
        raise RuntimeError('The measured profile requires native x86-64 Linux. Omit --measure for a build and input check.')
    if args.work.exists()or args.out.exists():
        raise ValueError('Use fresh work and result directories.')
    args.out.mkdir(parents=True)
    args.work.mkdir(parents=True)
    manifest={'requestedCommit':PINS['sourceCommit'],'utc':datetime.now(timezone.utc).isoformat(),
              'mode':'hosted-experiment' if args.measure else 'preflight',
              'cpu':cpu(),'sourceLock':digest(ROOT/'inputs.json'),
              'bootstrapMakefile':digest(ROOT/'bootstrap.mk'),'compilerPatch':PINS['compilerPatch'],
              'cc':sp.check_output([args.cc,'--version'],text=True).splitlines()[0],
              'rustc':sp.check_output([args.rust,'-Vv'],text=True).splitlines()}
    record(args.out/'environment.json',manifest)
    artifacts={}
    runtime=args.work/'timing'
    try:
        compilers={}
        for slot in ('base','candidate'):
            compilers[slot]=bootstrap(args,slot)
            artifacts[slot]={'source':PINS['artifacts'][slot],'executableSHA256':digest(compilers[slot])}
        record(args.out/'verified-compilers.json',artifacts)
        trial=[sys.executable,'-B',ROOT/'trials.py']
        sp.run([*trial,'prepare','--out',runtime,'--base',compilers['base'],'--candidate',compilers['candidate'],
                '--cc',args.cc,'--rust',args.rust,'--sets','original','neighbours'],check=True)
        if args.measure:
            timed=sp.run([*trial,'run','--out',runtime])
            if (runtime/'raw.json').is_file():
                sp.run([sys.executable,'-B',ROOT/'summarize.py',runtime],check=True)
            timed.check_returncode()
    finally:
        collect(runtime,args.out)

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source',type=Path,required=True,help='Original Veyra 0.2.1 source checkout')
    parser.add_argument('--work',type=Path,required=True)
    parser.add_argument('--out',type=Path,required=True)
    parser.add_argument('--cc',default='clang')
    parser.add_argument('--rust',default='rustc')
    parser.add_argument('--measure',action='store_true',help='Opt into two complete native x86-64 Linux timing orders')
    main(parser.parse_args())
