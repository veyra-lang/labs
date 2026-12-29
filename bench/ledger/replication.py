"""Independent replication after the first experiment.

The original protocol, training code, outputs and labels remain accessible.
The new controls use different wording and a second independent question writer.
The checkpoint selection rule uses synthetic validation only.
"""
import argparse
import hashlib
from pathlib import Path
import random

from evaluate import (BASES, HERE, SMALL, LOCK, browser_tables, fixtures,
                      grade, make_db, native_encoder, questions, read, require,
                      runner, sha, verify, write)
from prompts import SYSTEM, SQL_SYSTEM
from questions import tokenize

DEST=HERE/'evaluation-2'
SRC=HERE/'edition-2'
LEDGER=SRC/'small'
LARGE=SRC/'adapter'
PIN='07badbb776ed6ec39817f31f4a01c12f8fe39ad2ac378c940998885e9e2c278a'

def identity():
    files={}
    for path in [LEDGER/'ledger.bin', LEDGER/'config.json', LARGE/'config.json', LARGE/'best.safetensors',
                 HERE/'curriculum.py', HERE/'experiment.py', HERE/'evaluate.py', LOCK,
                 *[root/name for root in (LEDGER,LARGE) for name in ('shape.vey','ledger.json')]]:
        files[path.relative_to(HERE).as_posix()]=sha(path)
    return dict(protocol='ledger-2',questions=PIN,files=files,
                checks=['Whole training corpus versus questions after tokenisation.',
                'All 144 questions, including unsupported requests, on all three original tables.',
                'Keep every action in the first inference pass for each model.',
                'Fixed six choices and natural SQL for each general model, same prompts as in the first run.',
                'Native and WebAssembly plan agreement for the second pair of models.'],
                small=read(LEDGER/'ledger.json')['sha256'],large=read(LARGE/'ledger.json')['sha256'])

def reproduce_data(items):
    from curriculum import mixed
    targets={tuple(tokenize(x['question'])):i for i,x in enumerate(items)}
    info={}
    for key,folder in [('small',LEDGER),('large',LARGE)]:
        cfg=read(folder/'config.json')
        rng=random.Random(cfg['seed']+1)
        n=cfg['steps']*cfg['batch']
        cap=cfg.get('trainCap',cfg['cap'])
        digest=hashlib.sha256()
        repeated=set()
        for _ in range(n):
            while True:
                question,_=mixed(rng)
                words=tokenize(question)
                if key=='large':
                    n_tokens=sum(len(cfg['pieces'][w]) if rng.random()>.009 else 1 for w in words)
                    if n_tokens>cap:continue
                else:
                    if len(words)>cap:continue
                    for word in words:rng.random()
                break
            digest.update((question+'\n').encode())
            if tuple(words) in targets:repeated.add(targets[tuple(words)])
        require(digest.hexdigest()==cfg['trainingSha256'],'Different generated corpus for '+key)
        info[key]=dict(count=n,sha256=digest.hexdigest(),normalizedMatches=sorted(repeated))
    info['workedExamples']=[i for i,r in enumerate(items) if any(
        tokenize(r['question'])==tokenize(line.split(' = ')[0]) for line in (SYSTEM+'\n'+SQL_SYSTEM).splitlines())]
    return info

def invoke(items,folder,model,root,expected):
    require(sha(root/'ledger.bin')==expected,'Unexpected weights')
    metadata=read(root/'ledger.json')
    require(metadata['sha256']==expected,'Checkpoint does not match the label')
    output=folder/(model+'.json')
    require(not output.exists(),'Use a new folder for each run.')
    encode=native_encoder(root)
    with runner(root) as (load,answer):
        replies=[]
        for i,row in enumerate(items):
            count=len(encode(row['question']))
            if count>(31 if metadata['kind']=='Ledger' else 91):
                reply=dict(input=count,ms=0,overflow=True,plan=None)
            else:
                reply=answer(row['question'])
            replies.append(reply)
            if (i+1)%24==0:print(model,i+1,'of',len(items),flush=True)
    write(output,dict(model=model,modelSha=expected,loadMs=round(load,4),parameters=metadata['parameters'],
      runs={'grammar':dict(answers=replies)}))

def assessment(items,folder):
    tables=fixtures()
    dbs=list(map(make_db,tables))
    try:
        labels=['Ledger','Qwen3-Ledger','Ledger-1','Qwen3-Ledger-1',*BASES]
        metrics={}
        for name in labels:
            record=read(folder/(name+'.json'))
            require(record['model']==name,'Missing model reference')
            for mode in (['grammar'] if name not in BASES else ['grammar','sql']):
                metrics[name+'/'+mode]=grade(items,record['runs'][mode]['answers'],tables,dbs)
    finally:
        for db in dbs:db.close()
    return dict(questions=PIN,protocol=sha(DEST/'protocol.json'),count=len(items),tables=[len(t) for t in tables],
      metrics=metrics,files={name+'.json':sha(folder/(name+'.json')) for name in labels})

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--pin',action='store_true')
    parser.add_argument('--tables',action='store_true')
    parser.add_argument('--run-native',type=Path,metavar='MODEL_ROOT')
    parser.add_argument('--score',action='store_true')
    parser.add_argument('--out',type=Path,default=DEST)
    parser.add_argument('--check',action='store_true')
    opts=parser.parse_args()
    verify()
    record=identity()
    if opts.pin:
        write(DEST/'protocol.json',record)
        print('Weight and generator lock',sha(DEST/'protocol.json'))
        return
    require(record==read(DEST/'protocol.json'),'Replication identity check failed.')
    q=DEST/'questions.json'
    require(sha(q)==PIN,'Question digest changed.')
    items=questions(q)
    require(len(items)==144 and sum(x['plan'][0]>0 for x in items)==112,'Question mix changed.')
    opts.out.mkdir(exist_ok=True,parents=True)
    if opts.tables or opts.check:
        tables=browser_tables(items)
        seen=reproduce_data(items)
        for key,data in [('tables',tables),('overlap',seen)]:
            if opts.check:
                import json
                require(read(opts.out/(key+'.json'))==json.loads(json.dumps(data)),key+' changed')
            else:write(opts.out/(key+'.json'),data)
        print('Train and test overlap',seen)
    if opts.run_native:
        root=opts.run_native
        invoke(items,opts.out,'Ledger',LEDGER,record['small'])
        invoke(items,opts.out,'Qwen3-Ledger',root/'packed-large-v2',record['large'])
        invoke(items,opts.out,'Ledger-1',SMALL,read(LOCK)['browser']['ledger.bin'])
        invoke(items,opts.out,'Qwen3-Ledger-1',root/'adapter-global-int8',read(LOCK)['native']['ledger.bin'])
    if opts.check or opts.score:
        metrics=assessment(items,opts.out)
        for label,metric in metrics['metrics'].items():
            print(label,{key:v for key,v in metric.items() if key!='errors'})
        if opts.check:require(read(opts.out/'scores.json')==metrics,'Recomputed scores differ')
        else:write(opts.out/'scores.json',metrics)
if __name__=='__main__':main()
