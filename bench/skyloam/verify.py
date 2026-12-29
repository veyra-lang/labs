"""Verify every visible game measurement, including long frames and software runs."""

import argparse
import gzip
import hashlib
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RESULTS = ROOT / 'results/skyloam'
TAGS = ('chromium', 'webkit', 'software')
INPUTS = [tag + '-' + run + '.json' for tag in TAGS for run in ('close', 'aerial', 'memory')]
HEADERS = ['frameIntervalMs', 'airborne', 'drawCalls', 'blocksRemaining', 'quality',
           'callbackIntervalMs', 'submitted', 'launchedWhileActive', 'softwareRenderer',
           'renderWidth', 'renderHeight', 'displayPressure', 'launched', 'retired',
           'gameLinearBytes', 'lastCompletedGpuMs', 'blastAgeSeconds']
BLOCKS = 78263


def check(ok, message):
    if not ok:
        raise ValueError(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def validate_memory(record, expected):
    check(record['pageSha256'] == expected, 'Game fingerprint')
    check(record['seed'] == 902 and record['intact'] is True, 'World not restored')
    stages = record['phases']
    initial, reserve = stages[:2]
    check(initial['name'] == 'title' and reserve['name'] == 'armed', 'Setup stages')
    check(initial['blocks'] == reserve['blocks'] == BLOCKS, 'Block count')
    check(initial['backupBytes'] == 0 and reserve['backupBytes'] > 0, 'World backup')
    check(reserve['pendingCapacity'] >= BLOCKS*12, 'Planning capacity')
    check(reserve['trajectoryCapacity'] >= BLOCKS*8, 'Trajectory capacity')
    check(stages[-1]['name'] == 'returned' and stages[-1]['blocks'] == BLOCKS, 'Original world')
    check(all(value == 0 for value in record['released'].values()), 'Resources remain registered')
    for stage in stages:
        check(stage['error'] == 0, 'Graphics error')
        check(stage['counters']['buffers'] == stage['bufferCount'], 'Graphics inventory')
    fields = ['gameBytes', 'backupBytes', 'softwareBytes', 'bufferBytes', 'bufferCount']
    check(len(record['runs']) == 3, 'Expected three instrumented launches')
    for i,run in enumerate(record['runs'], 1):
        peak = next(v for v in stages if v['name'] == 'released-'+str(i))
        end = next(v for v in stages if v['name'] == 'empty-'+str(i))
        check(all(peak[field] == reserve[field] for field in fields), 'Allocation changed during burst')
        check(peak['launched'] == end['retired'] == BLOCKS and end['moving'] == 0, 'Retirement')
        check(sum(run['cells']) == BLOCKS and len(run['cells']) == 27 and min(run['cells']) > 0, 'Island totals')
        check(run['cells'] == record['runs'][0]['cells'], 'Changed membership')
        previous = 0
        for index,row in enumerate(run['rows']):
            tick, launched, moving, remaining, upload = row
            check(tick == index and previous <= launched <= BLOCKS, 'Launch order')
            check(launched + remaining == BLOCKS and 0 <= moving <= launched, 'Block accounting')
            check(upload >= 0, 'Upload byte count')
            previous = launched
        check(previous == BLOCKS, 'Final launch count')
        if record['backend'] == 'webgl':
            check(sum(r[4] for r in run['rows']) == peak['trajectoryUsed'] == 8*BLOCKS, 'Trajectory data')
            check(run['flightBytes'] == reserve['trajectoryCapacity'], 'Capacity mismatch')
        else:
            check(reserve['softwareBytes'] > 0, 'Software renderer missing')
    recovery = record.get('recovery')
    if recovery:
        check(recovery['different'] == 0 and recovery['testedBytes'] > 0, 'Graphics recovery changed a frame')
    return {
        'before': initial['gameBytes'],
        'armed': {k:reserve[k] for k in fields+['trajectoryCapacity','pendingCapacity','transformBytes']},
        'launches':len(record['runs']), 'recovered':recovery,
    }


def describe(rows):
    t = sorted(frame[0] for frame in rows)
    check(t and t[0] >= 0 and sum(t) > 0, 'Expected positive display time')
    return dict(frames=len(t), fps=round(1000*len(t)/sum(t), 2), max=t[-1],
                p95=t[math.ceil(.95*len(t))-1], p99=t[math.ceil(.99*len(t))-1],
                over50=sum(v>50 for v in t),over25=sum(v>25 for v in t))


def cadence(record, tag, view, expected):
    check(record['samples']==HEADERS and record['rounds']==3, 'Timing fields')
    check(record['aerial'] == (view=='aerial') and record['software'] == (tag=='software'), 'View or path')
    check(record['browser'] == ('webkit' if tag=='webkit' else 'chromium'), 'Browser')
    expected_sizes = {(1440,900,1,1)}
    if tag=='chromium':
        expected_sizes.update([(1440,900,2,1),(390,844,3,4),(320,568,2,6)])
    elif tag=='webkit':
        expected_sizes.add((390,844,2,1))
    else:
        expected_sizes.add((360,690,1,1))
    for sample in record['summaries']:
        check(sample['pageSha256']==expected and sample['blocks']==BLOCKS, 'Timing identity')
        dims=tuple(sample[k] for k in ('width','height','dpr','slowdown'))
        check(dims in expected_sizes, 'Missing or duplicate timing size')
        expected_sizes.remove(dims)
        check(len(sample['rows'])==3, 'Timing runs')
        check(sample['backend']==('raster' if tag=='software' else 'webgl'), 'Unexpected renderer')
        for run in sample['rows']:
            check(run['launched']==run['broken']==BLOCKS and run['left']==0, 'World at rest')
            check(len(run['steady'])==130 and run['burst'], 'Missing idle or active interval')
            for frame in run['steady']+run['burst']:
                check(len(frame)==len(HEADERS) and all(math.isfinite(x) for x in frame), 'Invalid frame')
                check(frame[14]==sample['gameBytes'], 'Game memory changed')
            for frame in run['burst']:
                check(frame[2]<=7 and frame[6]==frame[7], 'Submitted instance count')
                check(frame[3]+frame[12]==BLOCKS and frame[1]+frame[13]==frame[12], 'Motion counters')
                check(frame[9]>0 and frame[10]>0, 'Empty viewport')
        idle=[f for r in sample['rows'] for f in r['steady']]
        waves=[f for r in sample['rows'] for f in r['burst']]
        busy=[f for f in waves if f[1]>.75*BLOCKS]
        for frames, label in [(idle,'baseline'),(waves,'explosion'),(busy,'dense')]:
            data = describe(frames)
            original = sample[label]
            check(abs(original['fps']-data['fps'])<.011, 'Frame rate mismatch')
            check(all(original[k]==data[k] for k in ('frames','over50','over25')), 'Frame totals')
            check(all(abs(original[k]-data[k])<.006 for k in ('max','p95','p99')), 'Frame quantiles')
        sizes=[(int(f[9]), int(f[10])) for f in waves]
        yield dict(tag=tag, view=view, dims=list(dims), baseline=describe(idle), active=describe(waves),
                   dense=describe(busy), minBuffer=list(min(sizes,key=lambda x:x[0]*x[1])),
                   maxBuffer=list(max(sizes,key=lambda x:x[0]*x[1])),
                   allPixels=sum((w,h)==(dims[0]*dims[2],dims[1]*dims[2]) for w,h in sizes))
    check(not expected_sizes, 'Missing viewport')


def build(inputs, webpage):
    result={'pageSha256':webpage,'files':{},'viewports':[],'memory':{},'browsers':{},'blocks':BLOCKS}
    checksums=set()
    for name in INPUTS:
        tag,kind=name.removesuffix('.json').split('-')
        body=inputs[name]
        result['files'][name]=sha(body)
        record=json.loads(body)
        result['browsers'][tag]=record['version']
        if kind=='memory':
            checksums.add(record['checksum'])
            check(record['backend']==('raster' if tag=='software' else 'webgl'),'Memory backend')
            result['memory'][tag]=validate_memory(record,webpage)
        else:
            result.setdefault('host',[record['os'],record['device']])
            check(result['host']==[record['os'],record['device']],'Host changed')
            result['viewports'].extend(cadence(record,tag,kind,webpage))
    check(len(checksums)==1 and len(result['viewports'])==16,'Input equality')
    result['cellsSha256']=next(iter(checksums))
    return result


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--record',type=Path,metavar='FOLDER')
    parser.add_argument('--page',action='store_true',help='Require the matching website build')
    opts=parser.parse_args()
    target=RESULTS/'summary.json'
    if opts.record:
        data={name:(opts.record/name).read_bytes() for name in INPUTS}
        webpage=sha((ROOT/'docs/d/islands/index.html').read_bytes())
        both=build(data,webpage)
        RESULTS.mkdir(exist_ok=True)
        for name,raw in data.items():
            (RESULTS/(name+'.gz')).write_bytes(gzip.compress(raw,compresslevel=9,mtime=0))
        target.write_text(json.dumps(both,indent=2)+'\n',encoding='utf8')
    record=json.loads(target.read_text(encoding='utf8'))
    data={name:gzip.decompress((RESULTS/(name+'.gz')).read_bytes()) for name in INPUTS}
    check(build(data,record['pageSha256'])==record,'Results differ from the recorded summary')
    if opts.page:
        check(sha((ROOT/'docs/d/islands/index.html').read_bytes())==record['pageSha256'],'Recheck the shipped game')
    sample=record['viewports']
    print('Verified',len(sample)*3,'runs,',sum(x['active']['frames'] for x in sample),
          'intervals,',sum(x['active']['over50'] for x in sample),'above 50 ms,',
          sum(x['launches'] for x in record['memory'].values()),'instrumented replays.')


if __name__=='__main__':
    main()
