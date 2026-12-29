"""Verify the public report and every raw observation without building tools.

This checker does not depend on the recorder or its report generator. It
also verifies the exact benchmark sources and, optionally, the compiler.
"""
import argparse
import csv
import gzip
import hashlib
import json
from pathlib import Path
import random
from statistics import median

from scenario import WIDTH, WORD, MAX_BYTES, TICK, main_tape, reference


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def summary(points):
    return dict(min=min(points),median=median(points),max=max(points))


def verify(root, compiler=None):
    results=root/'results'
    folder=root/'bench/memory-lab'
    data=json.loads((results/'memory-study.json').read_text(encoding='utf8'))
    assert data['schema']=='veyra.memory-study.1'
    assert data['objectBytes']==WIDTH*WORD==32 and data['limitBytes']==MAX_BYTES
    for name,value in data['build']['sourceFiles'].items():
        assert Path(name).name==name and sha(folder/name)==value, f'Benchmark source changed: {name}'
    assert sha(folder/'report.py')==data['reportSHA256'], 'Report generator changed.'
    if compiler:
        assert sha(compiler)==data['build']['compiler']['wasm'], 'The measured compiler differs from the selected compiler.'
    if 'compilerComparison' in data:
        extra=data['compilerComparison']
        assert extra['measuredCompiler']==data['build']['compiler']['wasm']
        assert extra['candidateSelfRebuild'] and extra['matchingGeneratedPrograms']
        for mode in ('fixed','grow'):
            check=extra['variants'][mode]
            for key in ('sourceSHA256','generatedCSHA256','wasmSHA256'):
                assert check[key]==data['build']['variants'][mode][key]
            for target in ('clean','veyra'):
                binary=check['nativeExecutables'][target]
                assert binary['match'] and binary['sha256']==data['build']['binaries'][mode+'/'+target]
    expected=reference(main_tape())
    assert data['events']==expected, 'The reference tape changed.'
    assert data['checks']['stockLibraryMatched']
    fault=data['checks']['faultInjection']['frames']
    assert [f['accepted'] for f in fault]==[1,1,1,0,1,1]
    assert all(fault[2][k]==fault[3][k] for k in ('checksum','live','capacityBytes'))
    assert fault[4]['live']==3257
    targets={lane['id']:lane for lane in data['lanes']}
    assert len(targets)==len(data['lanes'])
    assert set(targets)==set(data['build']['native']+data['build']['wasm']+data['build']['managed'])
    cases=[(lane,mode) for lane in targets for mode in ('fixed','grow')]
    verified=0
    for session in [data,*data['comparisons']]:
        archive=session['raw']
        assert Path(archive['file']).name==archive['file']
        raw=results/archive['file']
        assert sha(raw)==archive['sha256'], f'Changed raw observations: {raw.name}'
        count=session['recorded']['repetitions']
        assert count>=3
        assert session['processes']==count*len(cases)
        assert session['samples']==count*len(cases)*len(expected)
        order=[]
        rng=random.Random(session['recorded']['seed'])
        for repeat in range(count):
            shuffled=cases.copy()
            rng.shuffle(shuffled)
            order.append(shuffled)
        groups={pair:[[] for _ in range(count)] for pair in cases}
        peaks={pair:[None]*count for pair in cases}
        with gzip.open(raw,'rt',encoding='utf8',newline='') as stream:
            for row in csv.DictReader(stream):
                pair=row['lane'],row['mode']
                run=int(row['repeat'])
                index=int(row['event'])
                assert 0<=run<count and 0<=index<len(expected)
                assert order[run][int(row['order'])]==pair
                assert len(groups[pair][run])==index
                assert expected[index]['name']==row['name']
                metrics={k:int(v) for k,v in row.items()
                         if v!='' and k not in ('lane','mode','name','order','repeat','event')}
                peak=metrics.pop('processPeakBytes')
                if not index:
                    peaks[pair][run]=peak
                assert peak==peaks[pair][run] and peak>0
                frame=expected[index]
                assert all(metrics[k]==frame[k] for k in ('live','accepted','checksum','liveBytes'))
                assert metrics['capacityBytes']==frame[pair[1]+'Bytes']
                assert metrics['rssBytes']>0
                baseline=groups[pair][run][0] if index else metrics
                assert metrics['rssFromStartBytes']==metrics['rssBytes']-baseline['rssBytes']
                if 'footprintBytes' in metrics:
                    assert metrics['footprintFromStartBytes']==metrics['footprintBytes']-baseline['footprintBytes']
                prev=groups[pair][run][-1] if index else {}
                if pair[0]=='veyra-wasm':
                    assert 'requestBytes' not in metrics
                    assert metrics['linearBytes']==((metrics['capacityBytes']+65535)//65536)*65536
                else:
                    increased=metrics['capacityBytes']>prev.get('capacityBytes',0)
                    assert metrics['requestBytes']==(metrics['capacityBytes'] if increased else 0)
                    assert metrics['acquires']+metrics['resizes']==int(increased)
                if pair[0].endswith('-wasm'):
                    assert metrics['linearBytes']>=metrics['capacityBytes']
                    assert metrics['linearBytes']%65536==0
                else:
                    assert 'linearBytes' not in metrics
                if frame['command'][0]==TICK or not frame['accepted']:
                    assert metrics.get('requestBytes',0)==0
                    assert metrics['capacityBytes']==prev['capacityBytes']
                    assert metrics.get('linearBytes')==prev.get('linearBytes')
                if not frame['accepted']:
                    assert metrics['checksum']==prev['checksum']
                groups[pair][run].append(metrics)
                verified+=1
        for (lane,mode),runs in groups.items():
            assert all(len(trial)==len(expected) for trial in runs)
            profile=targets[lane]['profiles'][mode]
            peak=summary(peaks[lane,mode])
            if session is not data:
                section=next(v for v in session['variants'] if v['lane']==lane and v['mode']==mode)
                assert section['peakProcessBytes']==peak
                base=profile['peakProcessBytes']['median']
                assert section['medianPeakDeltaBytes']==peak['median']-base
                assert section['medianPeakDeltaPercent']==round((peak['median']/base-1)*100,4)
                gap=max(abs(median(f['rssBytes'] for f in samples)-profile['frames'][i]['rssBytes'])
                        for i,samples in enumerate(zip(*runs)))
                assert section['largestFrameMedianGapBytes']==gap
                continue
            assert profile['peakProcessBytes']==peak
            assert len(profile['frames'])==len(expected)
            for i,samples in enumerate(zip(*runs)):
                report=profile['frames'][i]
                assert report['name']==expected[i]['name']
                for key in samples[0]:
                    points=[f[key] for f in samples]
                    assert report[key]==median(points), (lane,mode,key,i)
                    if key in ('rssBytes','rssFromStartBytes','footprintBytes'):
                        assert report[key+'Range']==[min(points),max(points)]
            if lane=='veyra-wasm':
                pages=[f['linearBytes']//65536 for f in runs[0]]
                assert profile['positivePageChanges']==sum(a<b for a,b in zip(pages,pages[1:]))
                assert profile['addedPages']==sum(max(0,b-a) for a,b in zip(pages,pages[1:]))
            else:
                for key in ('acquires','retires','resizes','requestBytes'):
                    assert all(profile['poolRequests'][key]==sum(f[key] for f in run) for run in runs)
    print(f'Verified {verified:,} rows, {len(targets)} targets and {1+len(data["comparisons"])} series.')


if __name__=='__main__':
    args=argparse.ArgumentParser()
    args.add_argument('--root',type=Path,default=Path(__file__).resolve().parents[2])
    args.add_argument('--compiler',type=Path)
    options=args.parse_args()
    if not __debug__:
        raise RuntimeError('This checker requires Python assertions.')
    verify(options.root.resolve(),options.compiler)
