"""Rebuild the four-input comparison from raw records without executing timed code."""
from pathlib import Path
from statistics import median, geometric_mean
from hashlib import sha256
from collections import Counter
import csv, json, sys
from comparison_notes import comparison_notes

if not __debug__: raise RuntimeError("Run checks without -O")
here = Path(__file__).resolve().parent
repo = here.parents[1]
target = repo/'results/atlas-comparison'
write = sys.argv[1:] == ['--write']
if sys.argv[1:] and not write:
    raise SystemExit('Use --write to regenerate the tables, or no arguments to check them.')
def publish(name, content):
    path = target/name
    if write:
        path.write_bytes(content.encode())
    elif path.read_bytes() != content.encode():
        raise AssertionError(f'Update and review {path.relative_to(repo)}')
atlas = repo/'bench/atlas'
history = atlas/'history'
inputs = [('A','atlas.json',341098),('B','atlas-repeat.json',20261223),('Ramps','atlas-ramp.json',0),('Constant','atlas-flat.json',-1)]
labs = 'https://github.com/veyra-lang/labs/blob/main/'
targets = ['web','native']
sha = lambda b:sha256(b).hexdigest()
labels = ['Veyra','Unclear','Rust']
load = lambda f:json.loads(f.read_text())
save = lambda n,o:publish(n,json.dumps(o,indent=2,ensure_ascii=False,allow_nan=False)+'\n')
snapshot = load(history/'measurements.json')
reports = {key:load(repo/'results'/name) for key,name,seed in inputs}
raw = reports['A']
artifact = raw['artifacts']
counts = load(repo/'results/atlas-counts.json')
countrows = {r['id']:r for r in counts['rows']}
for k in ('compiler','native','source','inputs','backend'):
    assert counts[k]==artifact[k]
for k in counts['wasm']:assert counts['wasm'][k]==artifact['wasm'][k]
review=load(repo/'results/atlas-review/summary.json')
assert len(set(row['id'] for row in raw['rows']))==len(raw['rows'])==120
names=[row['id'] for row in raw['rows']]
titles={row['id']:row['title'] for row in raw['rows']}
def inc(d):return d[0]>1
def verdict(ci):return labels[0 if inc(ci) else 2 if ci[1]<1 else 1]
def total(records):
    tally=Counter(verdict(r['ci']) for r in records)
    return dict(median=median([r['ratio'] for r in records]),outcomes=[tally[k] for k in labels])
# The archived report predates verify.py. Rebuild its pair intervals separately.
def draw():
    s=421
    for _ in range(800):
        idx=[]
        for j in range(21):
            s=(1664525*s+1013904223)&0xffffffff
            idx.append((s*21)>>32)
        yield idx
draws=list(draw())
for lane in targets:
    for row in snapshot['rows']:
        cell=row[lane]
        r,v=(cell['results'][k] for k in ['Rust','Veyra'])
        assert all(len(q['raw'])==21 and q['median']==median(q['raw']) for q in (r,v))
        assert cell['ratio']==r['median']/v['median']
        boot=sorted(median(r['raw'][i] for i in idx)/median(v['raw'][i] for i in idx) for idx in draws)
        assert [boot[20],boot[-21]]==cell['ci'],row['id']

def spans(ext):
    path='bench/atlas/generated/suite.'+ext
    source=(repo/path).read_text().splitlines()
    out={}
    for ix,key in enumerate(names):
        text = f'task{ix}() -> '
        start,=[no for no,t in enumerate(source) if (f'fn {text}' in t)]
        first=start-1 if ext=='vey' else start-2
        assert source[first]=='// '+titles[key],(key,source[first])
        end=next(no for no in range(start,len(source)) if source[no]=='}')
        out[key]=dict(start=first+1,end=end+1,source=path,link=labs+path+f'#L{first+1}-L{end+1}')
    return out
vs,rs=spans('vey'),spans('rs')
save('references.json',{k:dict(Veyra=vs[k],Rust=rs[k]) for k in names})

def metric(cell):
    return {'veyraNs':cell['results']['Veyra']['median'],'rustNs':cell['results']['Rust']['median'],
        'ratio':cell['ratio'],'lower':cell['ci'][0],'upper':cell['ci'][1],'verdict':verdict(cell['ci'])}
legacy={r['id']:metric(r['web']) for r in snapshot['rows']}
first=sorted(legacy, key=lambda k:legacy[k]['ratio'])[:12]
assert all(legacy[k]['verdict']=='Rust' for k in first)
titles['mad']='Sum of absolute deviations from the integer mean'
def index_work(f):
    a,b=f['a'],f['b']
    truth = dict(zip(names,f['results'],strict=True))
    out={}
    eligible=[i for i in range(4095) if abs(a[i]-a[i+1])<=6]
    active=[i for i in eligible if b[i]>b[i+1]]
    # Keep the specified left-to-right binary64 additions. Python 3.12 sum compensates.
    acc=0.0
    for i in active: acc+=((b[i]-b[i+1])/256)*1.9/((a[i]+a[i+1])/256+0.01)
    assert acc==truth['impulses']
    out['impulses']={'tested':4095,'gapPasses':len(eligible),'active':len(active)}
    sand=[v%8 for v in a]
    topple=[]
    for y in range(1,63):
        for x in range(1,63):
            k=64*y+x
            topple.append(sand[k]>3)
            if topple[-1]:
                sand[k]-=4
                for d in (-64,64,-1,1):sand[k+d]+=1
    assert sum(topple)==truth['sand']
    out['sand']={'tested':len(topple),'topples':sum(topple),'decisionChanges':sum(u!=v for u,v in zip(topple,topple[1:]))}
    roots=list(range(256))
    hops=joins=0
    for p,q in zip(a[:512],b[:512]):
        pair=[]
        for item in (p,q):
            while roots[item]!=item:
                hops+=1
                roots[item]=roots[roots[item]]
                item=roots[item]
            pair.append(item)
        if pair[0]!=pair[1]:
            roots[pair[0]]=pair[1]
            joins+=1
    assert 256-joins==truth['unions']
    out['unions']={'pairs':512,'pathHalvings':hops,'joins':joins}
    solid={(i%16,(i//16)%16,i//256) for i,v in enumerate(a) if v>=128}
    faces=sum((x+dx,y+dy,z+dz) not in solid for (x,y,z) in solid
        for dx,dy,dz in ((1,0,0),(-1,0,0),(0,1,0),(0,-1,0),(0,0,1),(0,0,-1)))
    assert faces==truth['faces']
    out['faces']={'solid':len(solid),'exposed':faces}
    claims=shifts=0
    top=[-1]*8
    for x,y in zip(a,b):
        score=x*256+y
        if score>top[-1]:
            claims+=1
            shifts+=sum(k<score for k in top[:-1])
            top=sorted(top+[score],reverse=True)[:8]
    assert sum(top)==truth['topk']
    out['topk']={'scores':4096,'entries':claims,'shifts':shifts}
    passed=sum(a[i]>a[j] for i in range(256) for j in range(i))
    out['lis']={'tested':32640,'passes':passed,'longest':truth['lis']}
    dist=[0]+[100000]*63
    unseen=set(range(64))
    selected=[]
    for step in range(64):
        v=min(unseen,key=lambda i:(dist[i],i))
        unseen.remove(v)
        selected.append(v)
        for k,w in enumerate(a[v*64:v*64+64]):
            dist[k]=min(dist[k],dist[v]+w+1)
    assert sum(dist)==truth['dijkstra']
    out['dijkstra']={'edgesRead':4096,'selectionPrefix':selected[:8]}
    avg=sum(a)//4096
    dev=sum(abs(v-avg) for v in a)
    assert dev==truth['mad']
    out['mad']={'integerMean':avg,'sumAbsDeviations':dev}
    out['heat']={'updates':4*62*62,'initialNonZero':sum(v!=0 for v in a)}
    out['chain']={'splits':sum((32-size)*size for size in range(1,32)),'intervals':496,'shortInnerLoops':sum(32-size for size in range(1,4))}
    return out
fixtures=load(atlas/'generated/fixtures.json')
paths={key:index_work(next(f for f in fixtures if f['seed']==seed)) for key,name,seed in inputs}
save('paths.json',paths)
cells=[]
summaries={}
for lane in targets:
    summaries[lane]={}
    for key,name,seed in inputs:
        records=reports[key]['rows']
        summaries[lane][key]=total([r[lane] for r in records])
        for pos,row in enumerate(records):
            k=row['id']
            assert names[pos]==k
            r=row[lane]
            rowOut={'id':k,'title':titles[k],'target':lane,'input':key,'seed':seed,**metric(r),
              'pairedMedian':r['pairedMedian'],'directionDisagreement':(r['pairedMedian']>1)!=(r['ratio']>1),
              'earlierNs':r['previous']['median'],'earlierRatio':r['previous']['ratio'],
              'earlierLower':r['previous']['ci'][0],'earlierUpper':r['previous']['ci'][1],
              'veyraSource':vs[k]['link'],'rustSource':rs[k]['link']}
            cells.append(rowOut)
from io import StringIO
with StringIO(newline='') as out:
    table=csv.DictWriter(out,fieldnames=cells[0],lineterminator='\n')
    table.writeheader()
    table.writerows(cells)
    publish('cells.csv',out.getvalue())
totals={}
for lane in targets:
    items=[c for c in cells if c['target']==lane]
    countsByTask={k:[i for i in items if i['id']==k] for k in names}
    wins=[sum(c['verdict']==label for c in items) for label in labels]
    allV=sum(all(i['verdict']==labels[0] for i in g) for g in countsByTask.values())
    allR=sum(all(i['verdict']==labels[2] for i in g) for g in countsByTask.values())
    meanLosses=[k for k,g in countsByTask.items() if geometric_mean([r['ratio'] for r in g])<1]
    flips=sum(c['directionDisagreement'] for c in items)
    s=review[lane]
    assert wins==[s['lowerBoundAboveOneCells'],s['inconclusiveCells'],s['upperBoundBelowOneCells']]
    assert allV==s['lowerBoundAboveOneOnAllFour'] and allR==s['upperBoundBelowOneOnAllFour']
    assert len(meanLosses)==s['meanBelowOne']
    assert flips==s['ratioOfMediansVsMedianOfRatiosChangesSide']
    totals[lane]=dict(outcomeOrder=labels,allCells=wins,winsOnAllFour=allV,lossesOnAllFour=allR,flips=flips,meanLosses=meanLosses)
story={k:{'archive':legacy[k],'byTarget':{lane:[c for c in cells if c['id']==k and c['target']==lane] for lane in targets},
        'labels':{lane:countrows[k][lane] for lane in targets},'wasmCounters':countrows[k]['fixtures']} for k in names
        if k in first or k in {c['id'] for c in cells if c['verdict']=='Rust'}}
save('evidence.json',dict(archive=legacy,selection=first,summaries=summaries,totals=totals,story=story,
    acceptedRunFiles=[dict(path='results/'+n,sha256=sha((repo/'results'/n).read_bytes()),when=reports[k]['when']) for k,n,_ in inputs],
    source=artifact['source'],compiler=artifact['backend']['compiler'],references={name:sha((repo/name).read_bytes()) for name in
      ['bench/atlas/history/measurements.json','bench/atlas/generated/suite.vey','bench/atlas/generated/suite.rs','results/atlas-counts.json','bench/atlas/protocol.json']}))
publish('README.md',comparison_notes(
    load(target/'evidence.json'), load(target/'references.json'), paths,
    load(target/'release.json'), load(target/'machine.json'), inputs))
print('Verified', len(cells),'comparisons for two targets, four inputs and 120 tasks.')
