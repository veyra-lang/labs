"""Independent reciprocal-order native audit. No package installation or external I/O."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import platform
import re
import shutil
import statistics
import struct
import subprocess as sp
import sys
import time

ROOT=Path(__file__).resolve().parent
ATLAS=ROOT.parent/'atlas'/'generated'
def data_path(name):
    return (ROOT if name in ('holdout.vey','driver.c') else ATLAS)/name

SEEDS=[341098,20261223,0,-1]
ORIGINAL=[(43,'knapsack',256),(84,'hardsigmoid',4096),(22,'shellsort',1024),(48,'prim',64),(17,'hamming',4096)]
SHAPES=['glare','charge','headroom','transmittance','pressure','energy','envelope']
def digest(file):
    return hashlib.sha256(Path(file).read_bytes()).hexdigest()

def write(path,record):
    path.write_text(json.dumps(record,indent=2,sort_keys=True,allow_nan=False)+'\n')

def original():
    return [(label,'task'+str(i),int(i==84),size) for i,label,size in ORIGINAL]

def independent():
    return [(name,name,1,4096) for name in SHAPES]

def siblings(src,language):
    # Derive only the two neighbours. The original source file is separate
    # and compiled in full. Tagged sizes such as i32 and f64 are untouched.
    body=src.read_text()
    decl=body[:body.index('// Sum of observations')].replace('4096','4225')
    records=[]
    for i,name,base in ORIGINAL:
        sig='pub fn ' if language=='vey' else '#[no_mangle]\npub unsafe extern "C" fn '
        symbol='task'+str(i)
        start=body.index(sig+symbol+'()')
        end=body.index('\n}',start)+2
        core=body[start:end]
        for offset in (-1,1):
            bound=base+offset
            renamed='near'+str(i)+('a' if offset<0 else 'b')
            values={base:bound}
            if name=='knapsack':values[base+1]=bound+1
            if name=='shellsort':values[base//2]=bound//2
            def change(m):
                return str(values.get(int(m[0]),int(m[0])))
            tuned=re.sub(r'(?<![\w])\d+(?!\w)',change,core.replace(symbol,renamed))
            if tuned==core.replace(symbol,renamed):raise RuntimeError('No size bound replaced')
            decl+=tuned+'\n\n'
            records.append((name+'-'+str(bound),renamed,int(i==84),bound))
    return decl,records

def held(name,a,b):
    # A direct left-to-right oracle avoids the compensated built-in sum.
    rules={
      'glare':(3,2052,0.,lambda x,y:max(0.,x-y)),
      'charge':(5,1008,.25,lambda x,y:min(abs(y*1.125),.875)),
      'headroom':(2,4094,0.,lambda x,y:abs(min(.3125,max(-.8125,y-x)))),
      'transmittance':(0,2033,0.,lambda x,y:min(1.,max(0.,(x+y)*.625))),
      'pressure':(3,4003,7.,lambda x,y:max(abs(x*y),.125)),
      'energy':(2,515,0.,lambda x,y:min(x*x,.625)),
      'envelope':(5,4022,0.,lambda x,y:min(abs(x),abs(y))),
    }
    start,end,acc,calc=rules[name]
    for j in range(start,end):
        acc+=calc((a[j]-111)/91.,(b[j]-99)/121.)
    return acc

def answer(name,m,a,b):
    if name=='knapsack':
        values=[0]*(m+1)
        for i in range(96):
            weight=1+(a[i]&31)
            old=values[:]
            for j in range(weight,m+1):
                values[j]=max(old[j],old[j-weight]+b[i])
        return values[-1]
    if name=='hardsigmoid':
        return sum(max(0,min(1280,9*x-512)) for x in a[:m])/1280.
    if name=='shellsort':
        return sum(j*x for j,x in enumerate(sorted(a[:m])))
    if name=='hamming':
        return sum((x^y).bit_count() for x,y in zip(a[:m],b[:m]))
    if name=='prim':
        tree=list(range(m))
        def root(i):
            while tree[i]!=i:i=tree[i]
            return i
        total=0
        for w,i,j in sorted((a[i*m+j],i,j)for j in range(m)for i in range(j)):
            p,q=root(i),root(j)
            if p!=q:
                tree[p]=q
                total+=w
        return total
    raise ValueError(name)

def fixtures(folder,mode,records,length):
    blocks=[]
    for fx in json.loads((data_path('fixtures.json')).read_text()):
        seed=fx['seed']
        def extend(column):
            x=list(fx[column])
            # Preserve the measured prefix. Extend neighbouring-size columns
            # by wrapping the corresponding input, including flat/cyclic rows.
            return (x+x)[:length]
        a,b=extend('a'),extend('b')
        expected=[]
        for label,symbol,fp,size in records:
            name=label.split('-')[0]
            value=held(name,a,b) if mode=='holdout' else answer(name,size,a,b)
            if mode=='original':
                target=fx['results'][int(symbol[4:])]
                if abs(target-value)>1e-8*max(1,abs(target)):raise ValueError((label,target,value))
                value=target
            expected.append(value)
        blocks.append((seed,bytes(a)+bytes(b)+struct.pack('='+str(len(records))+'d',*expected)))
    assert [s for s,_ in blocks]==[20261223,0,-1,341098]
    for seed in SEEDS:
        payload=b''.join(b for s,b in blocks if s!=seed)+dict(blocks)[seed]
        (folder/f'data-{seed}.bin').write_bytes(payload)

def prepare(args):
    opts=['-O3','-fPIC','-ffp-contract=off','-fno-math-errno','-std=c11']
    extra=[]
    cc=args.cc
    if args.rosetta:
        if platform.system()!='Darwin':raise RuntimeError('This profile is macOS only')
        opts+=['-arch','x86_64','-march=x86-64-v2']
        if args.sdk:extra+=['-isysroot',args.sdk]
    else:opts+=['-mcpu=native' if platform.machine() in ('aarch64','arm64') else '-march=native']
    shlib='-dynamiclib' if platform.system()=='Darwin' else '-shared'
    impl=['base','candidate']+(['rust']if args.rust else [])
    meta={'host':platform.system()+' '+platform.machine(),'rosetta':args.rosetta,'flags':opts,
          'cc':sp.check_output([cc,'--version'],text=True).splitlines()[0],
          'samples':args.rounds,'targetMs':args.ms,'impl':impl,'inputs':{},'sources':{},'programs':{}}
    if args.rust:meta['rust']=sp.check_output([args.rust,'--version'],text=True).strip()
    for path in (data_path('suite.rs'),data_path('suite.vey'),ROOT/'holdout.vey',ROOT/'driver.c',data_path('fixtures.json')):
        meta['inputs'][path.name]=digest(path)
    if meta['inputs'] != json.loads((ROOT/'inputs.json').read_text())['benchmarks']:
        raise ValueError('Benchmark inputs differ from the frozen snapshot')
    for mode in args.sets:
        if mode=='holdout' and args.rust:raise RuntimeError('Holdouts measure two compiler versions only')
        work=args.out/mode
        work.mkdir(parents=True,exist_ok=True)
        if mode=='neighbours':
            length=4225
            v,records=siblings(data_path('suite.vey'),'vey')
            r,again=siblings(data_path('suite.rs'),'rs')
            if records!=again:raise RuntimeError('Mismatched neighbouring bounds')
            (work/'unit.vey').write_text(v)
            (work/'unit.rs').write_text(r)
        else:
            length=4096
            records=original() if mode=='original'else independent()
            shutil.copyfile(data_path('suite.vey' if mode=='original' else 'holdout.vey'),work/'unit.vey')
            if args.rust:shutil.copyfile(data_path('suite.rs'),work/'unit.rs')
        count=len(records)
        columns=[4]*4+[8]*4 if mode!='holdout'else [8]*2
        settings=(f'enum {{ K={len(impl)}, N={count}, COLUMN_WIDTH={length}, COLUMNS={len(columns)} }};\n'
                  'static int real[N]={'+','.join(str(r[2])for r in records)+'};\n'
                  'static char const *symbols[N]={'+','.join(json.dumps(r[1]) for r in records)+'};\n'
                  'static int sizes[COLUMNS]={'+','.join(str(x) for x in columns)+'};\n')
        (work/'settings.h').write_text(settings)
        fixtures(work,mode,records,length)
        sp.run([cc,*extra,*opts,'-I.',ROOT/'driver.c','-o','runner','-ldl','-lm'],cwd=work,check=True)
        artifacts={}
        for name in impl:
            if name!='rust':
                tool=args.base if name=='base' else args.candidate
                sp.run([tool.resolve(),'build','unit.vey','--module-c','-o',name+'.c'],cwd=work,check=True)
                diagnostics=['-Rpass=loop-vectorize','-Rpass-missed=loop-vectorize','-Rpass-analysis=loop-vectorize'] if 'clang' in meta['cc'].lower() else []
                with (work/(name+'.log')).open('wb')as f:
                    sp.run([cc,*extra,*opts,*diagnostics,'-S',name+'.c','-o',name+'.s'],cwd=work,stderr=f,check=True)
                sp.run([cc,*extra,*opts,shlib,name+'.c','-o',name+'.so','-lm'],cwd=work,check=True)
                artifacts[name+'.c']=digest(work/(name+'.c'))
                artifacts[name+'.s']=digest(work/(name+'.s'))
            else:
                flags=['--edition=2021','-Copt-level=3','-Ccodegen-units=1','-Clto=fat','-Cpanic=abort','-Cstrip=symbols','--crate-type=cdylib','-Ctarget-cpu=native']
                meta['rustFlags']=flags
                sp.run([args.rust,*flags,'unit.rs','-o','rust.so'],cwd=work,check=True)
            artifacts[name+'.so']=digest(work/(name+'.so'))
        artifacts['runner']=digest(work/'runner')
        for f in work.glob('data-*.bin'):artifacts[f.name]=digest(f)
        meta['programs'][mode]={'artifacts':artifacts,'records':records,'width':length,'columns':columns}
        meta['sources'][mode]={'unit.vey':digest(work/'unit.vey')}
        if args.rust:meta['sources'][mode]['unit.rs']=digest(work/'unit.rs')
        dispatch(work,impl,0,args.ms,(work/'data-0.bin').read_bytes())
        meta['programs'][mode]['checks']={'answers':'bitwise','bytesComparedPerImplementation':4*2*count*(8+sum(columns)*length)}
        print(mode,'semantic preflight passed',flush=True)
    write(args.out/'manifest.json',meta)

def dispatch(work,impl,rounds,target,data):
    command=['./runner',str(rounds),str(target)]
    for name in impl:command.extend([name,'./'+name+'.so'])
    return sp.check_output(command,cwd=work,input=data,timeout=420,text=False)

def run(args):
    meta=json.loads((args.out/'manifest.json').read_text())
    for name,expected in meta['inputs'].items():
        if digest(data_path(name))!=expected:raise RuntimeError('Input changed: '+name)
    rows=[]
    for mode,cfg in meta['programs'].items():
        for path,sha in cfg['artifacts'].items():
            if digest(args.out/mode/path)!=sha:raise RuntimeError('Stale timing artifact: '+path)
    rounds=meta['samples']
    for direction in ['forward','reverse']:
        order=meta['impl'][::1 if direction=='forward' else -1]
        for mode,cfg in meta['programs'].items():
            work=args.out/mode
            for seed in SEEDS:
                raw=dispatch(work,order,rounds,meta['targetMs'],(work/f'data-{seed}.bin').read_bytes())
                (work/f'{direction}-{seed}.tsv').write_bytes(raw)
                before=len(rows)
                for line in raw.decode('ascii').splitlines():
                    task,agent,batch,count,*numbers=line.split('\t')
                    expected=cfg['records'][int(task)]
                    data=[int(x) for x in numbers]
                    probes=[data[n:n+4] for n in range(0,4*int(count),4)]
                    elapsed=data[4*int(count):]
                    assert len(elapsed)==rounds and agent in order and int(batch)==probes[-1][0]
                    item=dict(order=direction,set=mode,seed=seed,case=expected[0],impl=agent,calls=int(batch),
                              probes=probes,elapsedNs=elapsed,medianNs=statistics.median(elapsed)/int(batch))
                    rows.append(item)
                assert len(rows)-before==len(order)*len(cfg['records'])
                print(direction,mode,seed,'complete',flush=True)
    write(args.out/'raw.json',rows)
    short=[r for r in rows if statistics.median(r['elapsedNs'])<1_000_000]
    if short and rounds>=21:raise RuntimeError(f'{len(short)} sub-millisecond batches. Retain all observations.')

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action',choices=['prepare','run','both'])
    parser.add_argument('--out',type=Path,required=True)
    parser.add_argument('--base',type=Path)
    parser.add_argument('--candidate',type=Path)
    parser.add_argument('--rust')
    parser.add_argument('--cc',default='cc')
    parser.add_argument('--rosetta',action='store_true')
    parser.add_argument('--sdk')
    parser.add_argument('--rounds',type=int,default=21)
    parser.add_argument('--ms',type=float,default=7)
    parser.add_argument('--sets',nargs='+',choices=['original','neighbours','holdout'],default=['original','holdout'])
    args=parser.parse_args()
    args.out.mkdir(exist_ok=True,parents=True)
    if args.action!='run':
        if not(args.base and args.candidate):parser.error('Both compiler paths required')
        prepare(args)
    if args.action!='prepare':run(args)
