"""Reproduce the question set, decoder outputs and numerical answer checks.

Raw predictions are append-only for a run. Scoring uses three private, temporary
SQLite databases containing only synthetic orders. The demo never executes SQL.
"""
import argparse
import hashlib
import itertools
import json
import math
from pathlib import Path
import random
import re
import sqlite3
import statistics

from native import runner
from questions import CITIES, SOURCES, STATES, LENGTHS, MEASURES, generate, tokenize
from prompts import SYSTEM, SQL_SYSTEM, questions, native_encoder

HERE=Path(__file__).resolve().parent
PROJECT=HERE.parents[1]
SMALL=PROJECT/'examples/ledger'
ADAPTER=HERE/'adapter'
EVALUATION=HERE/'evaluation'
LOCK=EVALUATION/'protocol.json'
QUESTIONS=EVALUATION/'questions.json'
BASES=('Qwen3-0.6B','Qwen2.5-Coder-0.5B-Instruct','SmolLM2-135M-Instruct')
LABELS=(CITIES,SOURCES,STATES)
COLUMNS=('city','channel','status','amount','minutes','items')

def sha(file):
    with open(file,'rb') as f:
        return hashlib.file_digest(f,'sha256').hexdigest()

def read(file):
    return json.loads(file.read_text())

def require(ok,why):
    if not ok: raise ValueError(why)

def write(file,value):
    with file.open('x') as out:
        json.dump(value,out,indent=2,ensure_ascii=False,allow_nan=False)
        out.write('\n')

def verify():
    protocol=read(LOCK)
    for section,folder in [('source',HERE),('browser',SMALL),('native',ADAPTER)]:
        for name,digest in protocol[section].items():
            if section=='native' and name=='ledger.bin':continue
            require(sha(folder/name)==digest,'Review the changed file '+name)
    require(sha(ADAPTER/'best.safetensors')==protocol['adapter'],'Adapter mismatch')
    require(sha(QUESTIONS)==protocol['questions'],'Question file changed')
    items=questions(QUESTIONS)
    require(len(items)==120 and sum(bool(r['plan'][0]) for r in items)==96,'Question mix changed')
    return items

def overlap(items):
    """Replay the actual training generators including their random token dropout."""
    targets={tuple(tokenize(x['question'])):i for i,x in enumerate(items)}
    require(len(targets)==len(items),'Two equivalent evaluation questions')
    adapter=read(ADAPTER/'config.json')
    training=read(SMALL/'ledger.json')
    info={}
    for name,n,seed,cap,expected in [
        ('Ledger',3750*64,924,30,training['training']),
        ('Qwen3-Ledger',adapter['steps']*adapter['batch'],adapter['seed']+1,
         adapter['trainCap'],adapter['trainingSha256'])]:
        r=random.Random(seed)
        seen=set()
        digest=hashlib.sha256()
        for _ in range(n):
            while True:
                prompt,_=generate(r)
                words=tokenize(prompt)
                if name=='Ledger':
                    if len(words)>cap:continue
                    for word in words:r.random()
                else:
                    tokens=sum(len(adapter['pieces'][w]) if r.random()>.009 else 1 for w in words)
                    if tokens>cap:continue
                break
            digest.update((prompt+'\n').encode())
            if tuple(words) in targets:seen.add(targets[tuple(words)])
        require(digest.hexdigest()==expected,'Could not reproduce '+name+' training text')
        info[name]=dict(count=n,sha256=expected,normalizedMatches=sorted(seen))
    info['workedExamples']=[i for i,r in enumerate(items) if any(
        tokenize(r['question'])==tokenize(line.split(' = ')[0]) for line in (SYSTEM+'\n'+SQL_SYSTEM).splitlines())]
    return info

def fixtures():
    randomizer=random.Random(920843)
    dense=[]
    for city,channel,status in itertools.product(*LABELS):
        for _ in range(randomizer.randint(1,11)):
            dense.append((city,channel,status,randomizer.randint(0,800000),
                          randomizer.randint(2,189),randomizer.randint(1,22)))
    randomizer.shuffle(dense)
    sparse=[('Austin','app','paid',42,29,1),('Porto','store','paid',30,31,2),
            ('Kyoto','web','cancelled',19,14,9),('Austin','app','paid',42,29,1),
            ('Bristol','app','refunded',0,33,3),('Kyoto','web','refunded',7,94,4),
            ('Kyoto','web','cancelled',28,1,1)]
    tied=[(city,channel,status,55,18,3) for city,channel,status in itertools.product(*LABELS)]
    randomizer.shuffle(tied)
    return dense,sparse,tied

def oracle(rows,plan):
    metric,group,city,channel,status,rank=plan
    if not metric:return None
    tests=[labels[v-1] if v else None for v,labels in zip((city,channel,status),LABELS)]
    groups={} if group else {None:[]}
    for row in rows:
        if all(v is None or v==value for v,value in zip(tests,row)):
            buckets=groups.setdefault(row[group-1] if group else None,[])
            buckets.append(1 if metric==1 else row[3+(metric-2)//4])
    result=[]
    for label,values in groups.items():
        value=len(values) if metric==1 else None
        if metric>1 and values:
            value=(sum,statistics.mean,max,min)[(metric-2)%4](values)
        result.append((label,value) if group else (value,))
    if group:
        result.sort()
        if rank:
            result.sort(key=lambda pair:pair[1], reverse=rank in (1,3,4,5))
        if rank>=3:
            result=result[:1+(rank-3)%3]
    return result

def browser_tables(items):
    def codes(row):
        return [labels.index(value)+1 for labels,value in zip(LABELS,row)]+list(row[3:])
    return [dict(rows=list(map(codes,rows)),
                 answers=[oracle(rows,target['plan']) for target in items])
            for rows in fixtures()]

def make_db(rows):
    db=sqlite3.connect(':memory:',cached_statements=0)
    db.execute('CREATE TABLE orders(city TEXT, channel TEXT, status TEXT, amount INTEGER, minutes INTEGER, items INTEGER)')
    db.executemany('INSERT INTO orders VALUES(?,?,?,?,?,?)',rows)
    db.commit()
    db.execute('PRAGMA query_only=ON')
    db.execute('PRAGMA trusted_schema=OFF')
    def allow(op,first,second,base,trigger):
        if op==sqlite3.SQLITE_SELECT:return sqlite3.SQLITE_OK
        if op==sqlite3.SQLITE_READ and first=='orders':
            # SQLite's COUNT(*) fast path can request a table read with
            # an empty column and no database name. No other tables exist.
            if second=='' and base in ('main',None):return sqlite3.SQLITE_OK
            if base=='main' and second in COLUMNS:return sqlite3.SQLITE_OK
        if op==sqlite3.SQLITE_FUNCTION and second in ('count','sum','total','avg','max','min','round','lower','upper','coalesce','ifnull','like'):
            return sqlite3.SQLITE_OK
        return sqlite3.SQLITE_DENY
    db.set_authorizer(allow)
    if hasattr(db,'setlimit'):
        for resource,limit in ((sqlite3.SQLITE_LIMIT_LENGTH,8192),(sqlite3.SQLITE_LIMIT_SQL_LENGTH,2048),
             (sqlite3.SQLITE_LIMIT_EXPR_DEPTH,24),(sqlite3.SQLITE_LIMIT_COLUMN,8),
             (sqlite3.SQLITE_LIMIT_COMPOUND_SELECT,1),(sqlite3.SQLITE_LIMIT_ATTACHED,0)):
            db.setlimit(resource,limit)
    db.set_progress_handler(lambda:1,100000)
    return db

def checked_sql(db,statement):
    q=statement.strip()
    fence=re.fullmatch(r'```(?:sql|sqlite)?\s*(.*?)\s*```',q,re.I|re.S)
    if fence:q=fence.group(1).strip()
    if q.rstrip(';').strip().upper()=='SKIP':return None
    require(len(q)<=2048 and re.match(r'^SELECT\s',q,re.I),'Expected one SELECT')
    result=db.execute(q).fetchmany(6)
    require(len(result)<=4 and all(len(row) in (1,2) for row in result),'Unexpected rows')
    return result

def equivalent(result,expected,ordered):
    if result is None or expected is None:return result is expected
    if len(result)!=len(expected):return False
    if not ordered:
        result=sorted(result,key=lambda r:str(r[0]))
        expected=sorted(expected,key=lambda r:str(r[0]))
    def equal(a,b):
        if type(a) in (int,float) and type(b) in (int,float):
            return math.isfinite(a) and math.isclose(a,b,abs_tol=1e-9,rel_tol=1e-13)
        return a==b
    return all(len(a)==len(b) and all(equal(x,y) for x,y in zip(a,b)) for a,b in zip(result,expected))

def valid(plan):
    return isinstance(plan,list) and len(plan)==6 and all(
      type(n) is int and 0<=n<length for n,length in zip(plan,LENGTHS)
    ) and (plan[0]>0 or not any(plan)) and (plan[1]>0 or plan[5]==0)

def grade(items,answers,sets,databases):
    require(len(items)==len(answers),'Incomplete run')
    correct=answered=rejected=syntax=0
    exact=0 if 'plan' in answers[0] else None
    errors=[]
    times=[]
    for i,(target,answer) in enumerate(zip(items,answers)):
        goal=target['plan']
        require(valid(goal),'Invalid reference')
        times.append(answer['ms'])
        require(math.isfinite(times[-1]) and times[-1]>=0,'Missing elapsed time')
        if exact is not None:exact+=int(answer.get('plan')==goal)
        ok=True
        reason='wrong result'
        try:
            if answer.get('overflow'):
                raise ValueError('Context exceeded')
            if 'plan' in answer:
                require(valid(answer['plan']),'Invalid plan')
                predicted=[oracle(rows,answer['plan']) for rows in sets]
            else:
                predicted=[checked_sql(db,answer['sql']) for db in databases]
            for index,(rows,value) in enumerate(zip(sets,predicted)):
                want=oracle(rows,goal)
                if not equivalent(value,want,goal[-1]>0):
                    ok=False
                    reason=('unsupported request answered' if want is None else
                            'unnecessary abstention' if value is None else 'wrong result')
                    break
        except (ValueError,TypeError,OverflowError,sqlite3.Error,KeyError):
            ok=False
            syntax+=1
            reason='context exceeded' if answer.get('overflow') else 'invalid output'
        if ok:
            correct+=1
            if goal[0]:answered+=1
            else:rejected+=1
        else:errors.append(dict(index=i,reason=reason))
    return dict(correct=correct,answerable=answered,rejected=rejected,exact=exact,invalid=syntax,
                medianMs=round(statistics.median(times),3),
                p95Ms=round(sorted(times)[math.ceil(.95*len(times))-1],3),errors=errors)

def score(items,folder):
    tables=fixtures()
    dbs=list(map(make_db,tables))
    for db,rows in zip(dbs,tables):
        require(checked_sql(db,'SELECT COUNT(*) FROM orders')==[(len(rows),)],'COUNT(*) check failed')
    metrics={}
    try:
        for name in ['Ledger','Qwen3-Ledger',*BASES]:
            record=read(folder/(name+'.json'))
            require(record['model']==name, 'Unexpected reference model')
            for mode in (['grammar'] if name not in BASES else ['grammar','sql']):
                metrics[name+'/'+mode]=grade(items,record['runs'][mode]['answers'],tables,dbs)
    finally:
        for db in dbs:db.close()
    return dict(questions=sha(QUESTIONS),protocol=sha(LOCK),count=len(items),tables=[len(rows) for rows in tables],
      metrics=metrics,files={name+'.json':sha(folder/(name+'.json')) for name in ['Ledger','Qwen3-Ledger',*BASES]})

def run_native(items,model,out):
    info=read(model/'ledger.json')
    protocol=read(LOCK)
    name='Ledger' if info['kind']=='Ledger' else 'Qwen3-Ledger'
    target=out/(name+'.json')
    require(not target.exists(),'Keep the original results in a separate directory.')
    require(sha(model/'ledger.bin')==protocol['browser' if name=='Ledger' else 'native']['ledger.bin'],'Unexpected model file')
    encode=native_encoder(model)
    with runner(model) as (load,answer):
        replies=[]
        for i,row in enumerate(items):
            text=row['question']
            n=len(encode(text))
            if n> (31 if name=='Ledger' else 91):
                reply=dict(input=n,ms=0,overflow=True,plan=None)
            else:
                reply=answer(text)
            replies.append(reply)
            if (i+1)%10==0:print(name,i+1,'of',len(items),flush=True)
    write(target,dict(model=name,modelSha=info['sha256'],loadMs=round(load,4),parameters=info['parameters'],
      runs={'grammar':dict(answers=replies)}))

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--out',type=Path,default=EVALUATION)
    p.add_argument('--native',type=Path)
    p.add_argument('--tables',action='store_true')
    p.add_argument('--score',action='store_true')
    p.add_argument('--overlap',action='store_true')
    p.add_argument('--check',action='store_true')
    args=p.parse_args()
    items=verify()
    print('Locked',len(items),'questions and all decoder sources')
    args.out.mkdir(exist_ok=True,parents=True)
    if args.native:run_native(items,args.native,args.out)
    if args.tables or args.check:
        tables=browser_tables(items)
        if args.check:require(json.loads(json.dumps(tables))==read(args.out/'tables.json'),'Table examples changed')
        else:write(args.out/'tables.json',tables)
    if args.overlap or args.check:
        evidence=overlap(items)
        print(evidence)
        if args.check:require(evidence==read(args.out/'overlap.json'),'Different training overlap')
        else:write(args.out/'overlap.json',evidence)
    if args.score or args.check:
        summary=score(items,args.out)
        for k,r in summary['metrics'].items():print(k,{field:n for field,n in r.items() if field!='errors'})
        if args.check:require(summary==read(args.out/'scores.json'),'Different results')
        else:write(args.out/'scores.json',summary)
