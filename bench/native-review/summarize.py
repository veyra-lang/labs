"""Verify every calibration and report paired-index bootstrap intervals."""
import argparse
from collections import defaultdict, Counter
import csv
import json
from pathlib import Path
from statistics import median


def calibrate(row,target,rounds):
    assert len(row['elapsedNs'])==rounds
    assert min(row['elapsedNs'])>0
    count=1
    for attempt,(n,*timings) in enumerate(row['probes']):
        assert count==n and len(timings)==3
        dt=int(median(timings))
        if attempt==7 or ((dt*100>=85*target or n==500000) and (dt*100<=135*target or n==1)):
            assert n==row['calls'] and len(row['probes'])==attempt+1
            return
        positive=max(dt,1)
        count=min(500000,n*64,max(1,(n*target+positive//2)//positive))
    raise ValueError('incomplete calibration')


def bootstrap(rounds):
    value=421
    groups=[]
    for _ in range(800):
        group=[]
        for _ in range(rounds):
            value=(1664525*value+1013904223)&0xffffffff
            group.append(value*rounds>>32)
        groups.append(group)
    return groups


def per_call(row):
    count=row['calls']
    return [((x*1000+count//2)//count)/1000 for x in row['elapsedNs']]


def compare(ref,other,indices):
    x=per_call(ref)
    y=per_call(other)
    ratio=median(x)/median(y)
    paired=median(a/b for a,b in zip(x,y))
    times=sorted(median([x[i]for i in group])/median([y[i]for i in group]) for group in indices)
    lo,hi=times[20],times[779]
    return dict(referenceNs=median(x),testedNs=median(y),referenceP95=sorted(x)[int(.95*len(x))],
                testedP95=sorted(y)[int(.95*len(y))],ratio=ratio,paired=paired,lower=lo,upper=hi,
                disagreement=(ratio>1)!=(paired>1) or (ratio<1)!=(paired<1),
                direction='faster' if lo>1 else 'slower' if hi<1 else 'unresolved')


def summarize(root):
    manifest=json.loads((root/'manifest.json').read_text())
    rows=json.loads((root/'raw.json').read_text())
    rounds=manifest['samples']
    ms=manifest['targetMs']
    short=0
    groups=defaultdict(dict)
    for row in rows:
        key=tuple(row[k]for k in ('order','set','seed','case'))
        assert row['impl'] not in groups[key]
        calibrate(row,round(ms*1_000_000),rounds)
        assert row['medianNs']==median(row['elapsedNs'])/row['calls']
        if median(row['elapsedNs'])<1_000_000:short+=1
        groups[key][row['impl']]=row
    expected=set()
    for mode,cfg in manifest['programs'].items():
        for label,*_ in cfg['records']:
            for order in ['forward','reverse']:
                for seed in [341098,20261223,0,-1]:
                    expected.add((order,mode,seed,label))
    assert set(groups)==expected
    indices=bootstrap(rounds)
    samples=[]
    aggregates=[]
    pairs=[('base','candidate')]
    if 'rust'in manifest['impl']:pairs.extend([('rust','base'),('rust','candidate')])
    for (order,unit,seed,case),agents in sorted(groups.items()):
        assert sorted(agents)==sorted(manifest['impl'])
        for a,b in pairs:
            scores=compare(agents[a],agents[b],indices)
            samples.append(dict(order=order,set=unit,seed=seed,case=case,reference=a,tested=b,**scores))
    for a,b in pairs:
        for unit in sorted({s['set']for s in samples}):
            for case in sorted({s['case']for s in samples if s['set']==unit}):
                cohort=[s for s in samples if (s['case'],s['reference'],s['tested'])==(case,a,b)]
                ratios=[s['ratio']for s in cohort]
                counts=Counter(s['direction'] for s in cohort)
                aggregates.append(dict(case=case,set=unit,reference=a,tested=b,samples=len(ratios),
                                       median=median(ratios),minimum=min(ratios),maximum=max(ratios),
                                       faster=counts['faster'],slower=counts['slower'],unresolved=counts['unresolved'],
                                       disagreements=sum(s['disagreement']for s in cohort)))
    result=dict(rounds=rounds,targetMs=ms,subMillisecondMedians=short,observations=len(rows),
                runClass='diagnostic' if rounds!=21 or ms!=7 else 'rejected' if short else 'engineering',
                direction='A ratio above one means the tested implementation took less time.',
                aggregates=aggregates)
    for name,data in [('comparisons',samples),('cases',aggregates)]:
        with (root/(name+'.csv')).open('w',newline='')as f:
            writer=csv.DictWriter(f,fieldnames=data[0].keys(),lineterminator='\n')
            writer.writeheader()
            writer.writerows(data)
    (root/'summary.json').write_text(json.dumps(result,indent=2,sort_keys=True)+'\n')
    print(root.name,result['runClass'],len(samples),'comparisons,',short,'short medians')
    for s in aggregates:
        print(s['case'],s['reference']+'/'+s['tested'],round(s['median'],3),s['faster'],s['slower'],s['unresolved'],s['disagreements'])
    if result['runClass']=='rejected':raise RuntimeError('Insufficient batch duration')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('roots',nargs='+',type=Path)
    for work in parser.parse_args().roots:summarize(work)
