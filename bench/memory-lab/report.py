"""Verify every raw trial, then derive the website data and handbook."""
import argparse
import csv
import gzip
import io
import json
from pathlib import Path
import random
import shutil
import tempfile
import re
from statistics import median

from measure import all_lanes
from prepare import digest, write_json
from scenario import main_tape, reference, TICK, MAX_BYTES, LIMIT

NAMES={'veyra':'Veyra','cpp':'C++','rust':'Rust','go':'Go','swift':'Swift','zig':'Zig',
       'typescript':'TypeScript','python':'CPython','veyra-wasm':'Veyra Wasm','rust-wasm':'Rust Wasm'}
STORAGE={
 'veyra':'Generated C11 library. One state allocation embeds the fixed list. The growing list calls realloc.',
 'cpp':'std::vector<int32_t> with a counting allocator. Adjacent capacities use reserve and resize.',
 'rust':'Vec<i32> with reserve_exact and a counting System allocator.',
 'go':'One []int32 slice. Growth calls make and copies the live prefix.',
 'swift':'An UnsafeMutablePointer<Int32> with explicit allocation and deallocation.',
 'zig':'A typed pointer backed by libc realloc, built in ReleaseSafe mode.',
 'typescript':'Int32Array with an explicit copy of the active view. Node runs the TypeScript file.',
 'python':"CPython array('i') with a checked four-byte item size. A memoryview copies the live prefix.",
 'veyra-wasm':'The same Veyra source compiled to Wasm. Linear memory is measured through memory.buffer.byteLength.',
 'rust-wasm':'The same Rust source compiled to wasm32-unknown-unknown, including its stack and allocator.',
}


def read(path):
    return json.loads(path.read_text(encoding='utf8'))


def distribution(values):
    return {'min':min(values),'median':median(values),'max':max(values)}


def checked_text(content):
    blocked=r'/(?:Users|home|private|var/folders)/|[\w.+-]+@[a-zA-Z]|mail' + r'to:|file:/{2}|[A-Za-z]:\\U[s]ers\\'
    if re.search(blocked,content):
        raise ValueError('A machine-local path reached the public output.')
    return content


def aggregate(work, destination):
    build=read(work/'build.json')
    checks=read(work/'checks.json')
    session=read(work/'session.json')
    tape=main_tape()
    expected=reference(tape)
    assert expected==read(work/'main.json')
    for key,filename in [('eventsSHA256','main.json'),('checksSHA256','random.json')]:
        assert digest(work/filename)==build[key]
    assert checks['eventsSHA256']==build['eventsSHA256']
    for name,value in build['sourceFiles'].items():
        assert digest(Path(__file__).parent/name)==value,name
    for name,value in build['binaries'].items():
        assert digest(work/'bin'/name)==value,name
    assert checks['stockLibraryMatched']
    assert all(v['underBudgetDiagnostic']=='V8013' and v['headerMatched'] for v in build['variants'].values())
    assert len({e.name for e in tape})==len(tape)
    reference_count=session['repetitions']
    assert reference_count>=3 and len(session['order'])==reference_count
    pairs=[(lane,mode) for lane in all_lanes(build) for mode in ('fixed','grow')]
    trials={key:[] for key in pairs}
    rng=random.Random(session['seed'])
    columns=set()
    rows=[]
    for repeat,recorded_order in enumerate(session['order']):
        order=pairs.copy()
        rng.shuffle(order)
        assert [list(p) for p in order]==recorded_order
        for position,(lane,mode) in enumerate(order):
            trial=read(work/'raw'/f'{repeat:02}-{mode}-{lane}.json')
            assert trial['lane']==lane and trial['mode']==mode
            assert trial['repeat']==repeat and trial['order']==position
            assert len(trial['frames'])==len(tape)
            assert trial['processPeakBytes']>0
            trials[lane,mode].append(trial)
            base=trial['frames'][0]['rssBytes']
            for i,(command,actual,truth) in enumerate(zip(tape,trial['frames'],expected)):
                for key in ('accepted','live','checksum','liveBytes'):
                    assert actual[key]==truth[key],(lane,mode,command.name,key)
                assert actual['capacityBytes']==truth[mode+'Bytes']
                assert actual['rssBytes']>0
                actual['rssFromStartBytes']=actual['rssBytes']-base
                if 'footprintBytes' in actual:
                    actual['footprintFromStartBytes']=actual['footprintBytes']-trial['frames'][0]['footprintBytes']
                if command.op==TICK or not truth['accepted']:
                    assert actual.get('requestBytes',0)==0
                    assert actual.get('linearBytes')==trial['frames'][i-1].get('linearBytes')
                if not truth['accepted']:
                    for key in ('checksum','live','capacityBytes'):
                        assert actual[key]==trial['frames'][i-1][key]
                if lane=='veyra-wasm':
                    assert actual['linearBytes']==((truth[mode+'Bytes']+65535)//65536)*65536
                row={'repeat':repeat,'order':position,'lane':lane,'mode':mode,
                     'event':i,'name':command.name,'processPeakBytes':trial['processPeakBytes'],**actual}
                columns.update(row)
                rows.append(row)
    data_folder=destination/'results'
    manual=destination/'manual'
    data_folder.mkdir(parents=True,exist_ok=True)
    manual.mkdir(parents=True,exist_ok=True)
    stream=io.StringIO()
    lead=['repeat','order','lane','mode','event','name']
    writer=csv.DictWriter(stream,fieldnames=lead+sorted(columns-set(lead)),lineterminator='\n')
    writer.writeheader()
    writer.writerows(rows)
    raw=data_folder/'memory-frames.csv.gz'
    raw.write_bytes(gzip.compress(checked_text(stream.getvalue()).encode('utf8'),mtime=0))
    data={
      'schema':'veyra.memory-study.1','recorded':{k:v for k,v in session.items() if k!='order'},
      'build':build,'checks':checks,'objectBytes':32,'limit':LIMIT,'limitBytes':MAX_BYTES,
      'events':expected,'processes':len(pairs)*reference_count,'samples':len(rows),
      'raw':{'file':raw.name,'sha256':digest(raw)},'lanes':[],
    }
    for lane in all_lanes(build):
        domain='wasm' if lane in build['wasm'] else 'native' if lane in build['native'] else 'managed'
        item={'id':lane,'name':NAMES[lane],'domain':domain,'storage':STORAGE[lane],'profiles':{}}
        data['lanes'].append(item)
        for mode in ('fixed','grow'):
            runs=trials[lane,mode]
            profile={'peakProcessBytes':distribution([r['processPeakBytes'] for r in runs]),'frames':[]}
            item['profiles'][mode]=profile
            for i,event in enumerate(tape):
                snapshots=[r['frames'][i] for r in runs]
                assert all(row.keys()==snapshots[0].keys() for row in snapshots)
                summary={'name':event.name}
                for key in snapshots[0]:
                    d=distribution([row[key] for row in snapshots])
                    if key in ['live','accepted','checksum','liveBytes','capacityBytes','acquires',
                               'resizes','retires','requestBytes','linearBytes']:
                        assert d['min']==d['max'],(lane,mode,key,event.name)
                    summary[key]=d['median']
                    if key in ('rssBytes','rssFromStartBytes','footprintBytes'):
                        summary[key+'Range']=[d['min'],d['max']]
                profile['frames'].append(summary)
            if lane!='veyra-wasm':
                profile['poolRequests']={k:sum(r[k] for r in profile['frames'])
                    for k in ('acquires','resizes','retires','requestBytes')}
            else:
                pages=[f['linearBytes']//65536 for f in profile['frames']]
                profile['positivePageChanges']=sum(b>a for a,b in zip(pages,pages[1:]))
                profile['addedPages']=sum(max(0,b-a) for a,b in zip(pages,pages[1:]))
    path=data_folder/'memory-study.json'
    path.write_text(checked_text(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n'),encoding='utf8')
    return data


def mib(value):
    return f'{value/1048576:.2f}'


def lookup(data,key,mode,frame):
    lane=next(row for row in data['lanes'] if row['id']==key)
    return next(row for row in lane['profiles'][mode]['frames'] if row['name']==frame)


def series(work, destination, controls, note, compiler_check):
    primary=aggregate(work,destination)
    report=destination/'results'/'memory-study.json'
    primary['comparisons']=[]
    primary['reportSHA256']=digest(Path(__file__))
    for index,other in enumerate(controls,1):
        with tempfile.TemporaryDirectory() as temporary:
            base=Path(temporary)
            alt=aggregate(other.resolve(),base)
            assert alt['build']==primary['build']
            assert alt['events']==primary['events']
            assert alt['recorded']['start']!=primary['recorded']['start']
            target=destination/'results'/f'memory-control-{index}.csv.gz'
            shutil.copyfile(base/'results'/alt['raw']['file'],target)
            assert digest(target)==alt['raw']['sha256']
        comp=dict(recorded=alt['recorded'],samples=alt['samples'],processes=alt['processes'],
                  raw={'file':target.name,'sha256':digest(target)},variants=[])
        for first,second in zip(alt['lanes'],primary['lanes']):
            assert first['id']==second['id']
            for mode in ('fixed','grow'):
                a,b=first['profiles'][mode],second['profiles'][mode]
                x,y=a['peakProcessBytes']['median'],b['peakProcessBytes']['median']
                for af,bf in zip(a['frames'],b['frames']):
                    for key in ('accepted','live','checksum','capacityBytes','liveBytes','requestBytes','linearBytes'):
                        assert af.get(key)==bf.get(key)
                rss=[abs(af['rssBytes']-bf['rssBytes']) for af,bf in zip(a['frames'],b['frames'])]
                comp['variants'].append({'lane':first['id'],'mode':mode,'peakProcessBytes':a['peakProcessBytes'],
                    'medianPeakDeltaBytes':x-y,'medianPeakDeltaPercent':round((x/y-1)*100,4),
                    'largestFrameMedianGapBytes':max(rss)})
        primary['comparisons'].append(comp)
    if note:
        primary['studyNote']=checked_text(note)
    if compiler_check:
        receipt=read(compiler_check)
        assert receipt['measuredCompiler']==primary['build']['compiler']['wasm']
        assert receipt['matchingGeneratedPrograms'] and receipt['candidateSelfRebuild']
        for mode,variant in receipt['variants'].items():
            for key in ('sourceSHA256','generatedCSHA256','wasmSHA256'):
                assert variant[key]==primary['build']['variants'][mode][key]
            assert all(x['match'] for x in variant['nativeExecutables'].values())
        primary['compilerComparison']=receipt
    report.write_text(checked_text(json.dumps(primary,ensure_ascii=False,separators=(',',':'))+'\n'),encoding='utf8')
    return primary


def manual(data):
    versions=data['build']['versions']
    stamp=data['recorded']['start'][:10]
    repetitions=data['recorded']['repetitions']
    count=len(data['lanes'])
    updates=sum(row['command'][0]==TICK for row in data['events'])
    peak=lookup(data,'veyra','grow','full')
    warm=lookup(data,'veyra','grow','spawn_1024')
    fixed=lookup(data,'veyra','fixed','spawn_1024')
    delta=fixed['capacityBytes']-warm['capacityBytes']
    saved=delta/fixed['capacityBytes']*100
    lines=[f"""# How much memory does a particle burst need?

For 1,024 active fragments, the fixed pool reserved **{fixed['capacityBytes']:,} bytes** and the growing pool reserved **{warm['capacityBytes']:,} bytes**. That is {delta:,} fewer reserved bytes, or {saved:.2f}%, for the same live state. Both reached **{peak['capacityBytes']:,} bytes** when the pool filled. Clearing retained that capacity. Reset released the growing pool.

**Actual native memory was different.** With those first 1,024 particles, the median resident process sizes for Veyra were {fixed['rssBytes']:,} bytes with fixed capacity and {warm['rssBytes']:,} bytes with growing capacity. The gap was {abs(fixed['rssBytes']-warm['rssBytes']):,} bytes. Reserving space and placing physical pages in memory are separate events. The median whole-process peaks were {mib(data['lanes'][0]['profiles']['fixed']['peakProcessBytes']['median'])} MiB fixed and {mib(data['lanes'][0]['profiles']['grow']['peakProcessBytes']['median'])} MiB growing. A percentage reduction in reserved bytes must never be treated as the same reduction in resident memory.

All implementations use eight signed 32-bit words per fragment and follow the same capacity rule. They therefore need the same live bytes and the same logical capacity at each step. This exercise measures the consequences of the storage policy and runtime around that data. It cannot establish a universal language ranking.

**Decision for a game.** For a strict maximum and no pool growth during play, reserve fixed storage before the first frame. If most runs use a small fraction of a large limit, use a growing pool and keep it through repeated bursts. Clear between nearby encounters. Reset at a level boundary if keeping the largest buffer is no longer useful. A reset can free the logical buffer while the process still retains pages.

[Reproduction instructions](../bench/memory-lab/README.md) · [Machine-readable report](../results/memory-study.json) · [All measured rows, CSV compressed with gzip](../results/memory-frames.csv.gz)

## The workload

The particle emitter is independent of drawing and audio. Each fragment has an ID, horizontal and vertical positions, two velocity components, remaining lifetime, energy and colour. A fixed update applies wind and gravity, wraps the horizontal position, bounces off vertical bounds, expires fragments and compacts survivors in order. New bursts reuse the active array.

The tape contains {len(data['events'])} checkpoints, including {updates} movement updates. A first wave creates 1,024 particles. Short-lived bursts force growth, including an expiry in the middle of the array. A peak brings the population to {LIMIT:,}. Then particles expire, capacity gets reused and a reset is followed by 2,049 fresh particles. The extra three slots beyond a power of two deliberately expose page rounding.

Each child acknowledges a command with its active count, capacity, an order-sensitive checksum of **every active word** and storage counters. A separate tuple-based Python simulation derives the expected values. The checksum is a 31-bit regression signal. It can collide and does not attest to every unused byte.

## Live data, reserved storage and linear memory

Values below are bytes. Fixed and growing columns describe the particle storage alone. WebAssembly columns measure the entire live instance’s linear memory using the growing policy. The latter can include a stack, allocator structures and unused space in the final 65,536-byte page. It excludes the host, executable code and compiler.
"""]
    wasm=[row for row in data['lanes'] if row['domain']=='wasm']
    lines.append('| Checkpoint | Active | Live | Fixed | Growing | '+' | '.join(w['name'] for w in wasm)+' |')
    lines.append('| --- | ---: | ---: | ---: | ---: | '+' ---: |'*len(wasm))
    milestones={'empty':'Create','spawn_1024':'Initial burst','burst_64':'Add 64','burst_961':'Add 961',
                'compact_middle':'Compact survivors','burst_32768':'Large burst','full':'Fill to limit',
                'reject_full':'Reject one more','peak_expired':'Peak expired','clear_retained':'Clear',
                'reuse_after_clear':'Reuse','reset':'Reset','regrow_2049':'Regrow','drop':'Destroy'}
    for event,label in milestones.items():
        frame=lookup(data,'veyra','grow',event)
        values=[frame['live'],frame['liveBytes'],lookup(data,'veyra','fixed',event)['capacityBytes'],
                frame['capacityBytes'],*[lookup(data,w['id'],'grow',event)['linearBytes'] for w in wasm]]
        lines.append('| '+label+' | '+' | '.join(f'{n:,}' for n in values)+' |')
    lines.append("""
Fixed storage holds the entire limit. The growable policy starts at zero. When an incoming batch does not fit, reserve the larger of the required size and twice the old capacity, capped at the limit. The minimum positive reservation is one record. A single batch checks its final size before touching its data.

The native Veyra library stores a fixed list inside its state and a growing list in its own block. The Veyra driver emits a native library and a Wasm module for each storage policy. A second native compiler host retrieves the library C source through the same compiler ABI so allocator calls can be counted. Header matching and control runs against untouched archives check this instrumentation.

In the growing Wasm case, reset constructs a fresh instance after the old state is discarded. The fixed Wasm case clears and zeroes the existing storage. The former operation does not shrink the original WebAssembly memory. The host may reclaim the old instance later. The collection checkpoint asks Go, V8 and CPython for a collection. It does not force the operating system to reclaim pages.

## What was allocated inside the loop?

The table separates fresh blocks from resize calls. The request column sums the full requested sizes, including any old capacity within a resize. It is neither the peak nor the number of bytes copied. A resize may stay in place. Retirement means an explicit deallocation in the native manual-storage lanes or giving up the previous buffer reference in managed lanes. An unavailable counter is marked with a dash.
""")
    lines.append('| Target | Policy | Fresh blocks | Resize calls | Retired | Requested bytes | Pool requests in movement updates |')
    lines.append('| --- | --- | ---: | ---: | ---: | ---: | ---: |')
    for lane in data['lanes']:
        for mode,profile in lane['profiles'].items():
            req=profile.get('poolRequests')
            if req:
                moved=sum(f['acquires']+f['resizes'] for e,f in zip(data['events'],profile['frames']) if e['command'][0]==TICK)
                values=[f"{req[k]:,}" for k in ('acquires','resizes','retires','requestBytes')]+[str(moved)]
            else:
                changes=sum(a['linearBytes']!=b['linearBytes'] for e,a,b in zip(data['events'][1:],profile['frames'],profile['frames'][1:]) if e['command'][0]==TICK)
                values=['—']*4+[f'{changes} page changes']
            lines.append(f"| {lane['name']} | {mode} | "+' | '.join(values)+' |')
    lines.append("""
Veyra native counts successful allocator calls in the generated library. For its fixed list the payload shares the initial state allocation, so the table attributes only the list bytes to that storage request. C++ uses a counting vector allocator. Rust counts its global allocator calls while the kernel runs. Zig counts libc resizing requests. Swift counts explicit typed-buffer allocation. Go, TypeScript and Python count new backing buffers at construction sites. Veyra Wasm has no observable native allocator in this test, so changes in linear memory are reported instead.

A zero in the last column applies to the measured particle storage. It says nothing about temporary numbers, views, runtime work, stack use, garbage collector bookkeeping or data transfer to the observer. The raw rows include Go allocator deltas sampled around the operation and checksum, V8 heap and ArrayBuffer snapshots, CPython array size and allocated block counts where available. These runtime-specific fields use different definitions. V8 external bytes can already include array buffers. Do not sum those fields.

## Whole-process memory

The memory columns use MiB, each equal to 1,048,576 bytes. Each lane runs in a fresh process. The parent samples resident memory while the child waits for the next command. Runtime is measured after loading the harness and before creating the first particle pool. At full is a checkpoint. Peak is the operating system’s high-water mark over the child’s lifetime. It can include initialization and shutdown. Delta is the median of each trial’s difference between full and runtime, calculated before aggregation.

Snapshots include the process, libraries, language runtime, allocator, kernel, command parsing and measurement overhead. Node also includes V8 and the loaded module. No compiler runs inside a measured native game process. These are local observations at one workload and host configuration.
""")
    for category,title in [('native','Native processes'),('wasm','WebAssembly hosted by Node'),('managed','TypeScript and Python processes')]:
        lines.append('### '+title+'\n')
        lines.append('| Target | Policy | Runtime | At full | Delta | After clear | After reset | After collection | Peak median | Peak range |')
        lines.append('| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |')
        for lane in data['lanes']:
            if lane['domain']!=category:continue
            for mode,profile in lane['profiles'].items():
                peak=profile['peakProcessBytes']
                frames={f['name']:f for f in profile['frames']}
                v=[frames['runtime']['rssBytes'],frames['full']['rssBytes'],frames['full']['rssFromStartBytes'],
                   frames['clear_retained']['rssBytes'],frames['reset']['rssBytes'],frames['after_gc']['rssBytes'],
                   peak['median']]
                cells=[mib(x) for x in v]+[mib(peak['min'])+'–'+mib(peak['max'])]
                lines.append(f"| {lane['name']} | {mode} | "+' | '.join(cells)+' |')
        lines.append('')
    if 'footprintBytes' in warm:
        lines.append('On macOS the observer also captures physical footprint separately using `proc_pid_rusage`. This is a different operating-system accounting measure from resident bytes and must not be added to them. Both are included in the raw rows. The reported resident peak comes from `wait4`.\n')
    else:
        lines.append('On Linux the observer reads resident memory from `/proc/<pid>/status`. The reported resident peak comes from `wait4`. Linux samples do not include the Darwin physical footprint.\n')
    lines.append('## Native Veyra storage and process accounting\n')
    lines.append('The native game and its compiler run without JavaScript. The inspected block is the entire Veyra state for a fixed list and just the separately allocated array for a growing list. Control bytes are already inside the former block and must not be added twice. The usable size is what the system allocator reports, including any rounding. A zero capacity after reset leaves the growing state object itself alive.\n')
    footprint='footprintBytes' in warm
    lines.append('| Policy | Event | Live | Capacity | State control | Inspected block | Resident | '+('Physical footprint |' if footprint else ''))
    lines.append('| --- | --- | ---: | ---: | ---: | ---: | ---: |'+(' ---: |' if footprint else ''))
    for mode in ('fixed','grow'):
        for name in ('empty','spawn_1024','full','clear_retained','reset','drop'):
            frame=lookup(data,'veyra',mode,name)
            keys=['liveBytes','capacityBytes','controlBytes','usableBlockBytes','rssBytes']
            if footprint:keys.append('footprintBytes')
            cols=[f"{frame[key]:,}" if key in frame else '—' for key in keys]
            lines.append('| '+mode+' | '+milestones[name]+' | '+' | '.join(cols)+' |')
    lines.append('')
    if data.get('comparisons'):
        lines.append('## Independent repeat runs\n')
        copies=data['comparisons']
        total_rows=data['samples']+sum(x['samples'] for x in copies)
        total_processes=data['processes']+sum(x['processes'] for x in copies)
        lines.append(f"The main tables use the final complete series. The other series below used identical executable hashes, game inputs, seed and policy order, each time starting fresh child processes. In total {total_rows:,} rows from {total_processes:,} processes passed verification. All series agreed on active counts, checksums, requested particle capacity and linear memory.\n")
        if data.get('studyNote'):lines.append(data['studyNote']+'\n')
        lines.append('| Control | UTC start | Trials per pair | Largest median peak gap | Largest relative peak gap |')
        lines.append('| --- | --- | ---: | ---: | ---: |')
        for index,c in enumerate(copies,1):
            gap=max(abs(p['medianPeakDeltaBytes']) for p in c['variants'])
            rel=max(abs(p['medianPeakDeltaPercent']) for p in c['variants'])
            lines.append(f"| [Series {index}](../results/{c['raw']['file']}) | {c['recorded']['start'][11:19]} | {c['recorded']['repetitions']} | {gap/1024:.0f} KiB | {rel:.2f}% |")
        lines.append('\nGaps compare the same target and policy with the main series. The absolute and relative maxima can come from different targets. These observations cannot isolate a causal effect of unrelated background activity.\n')
    fail=data['checks']['faultInjection']['frames']
    lines.append(f"""## Failure and recovery

- With 1,024 live entries, a batch exceeding the remaining space by one is rejected before the first write. A negative count is rejected too.
- At {LIMIT:,} live entries the next append fails. The count, capacity and checksum stay at {LIMIT:,}, {MAX_BYTES:,} bytes and {lookup(data,'veyra','grow','reject_full')['checksum']:,}. The next two movement updates still succeed.
- Both Veyra declarations compile at {MAX_BYTES:,} payload bytes. A budget one byte smaller fails with `V8013`.
- A separate instrumented native Veyra run refuses one actual resize request. The {fail[2]['live']:,} original particles retain checksum {fail[2]['checksum']:,} and capacity {fail[2]['capacityBytes']:,} bytes. Retrying the identical batch succeeds and leaves {fail[4]['live']:,} particles. This models one allocator refusal in that native lane. The test does not exhaust physical memory or imply general out-of-memory recovery in other runtimes.

## Reproduction record

Measured on {stamp} UTC. {versions['system']}, {versions['machine']}. Each of {count} implementations ran with both policies and {repetitions} independent processes per combination. The order was shuffled deterministically in each round. The main run contains {data['processes']:,} processes and {data['samples']:,} individually verified checkpoint rows. The separate differential test adds {data['checks']['randomCommands']} generated commands per policy, including checks against the uninstrumented Veyra archives.

The compiler bootstrapped from source and reproduced its C and Wasm outputs. Compiler Wasm SHA-256 is `{data['build']['compiler']['wasm']}`. The report records hashes of the measured programs, the source files and the reference tape. Rebuild and rerun after changes. Generated executables and observed process memory may differ between runs.

| Tool | Version |
| --- | --- |""")
    for key in ('veyra','cc','cxx','rust','go','zig','swift','node','python'):
        if key in versions:lines.append(f"| {key} | {versions[key]} |")
    if 'compilerComparison' in data:
        candidate=data['compilerComparison']['candidateCompiler']
        lines.append(f'''
### Compiler update check

A separate bootstrap of compiler `{candidate}` produced byte-identical workload inputs, generated C, Wasm, native executables and instrumented executables for both Veyra policies. This verifies the emitted programs on this toolchain. The memory samples still belong to the original compiler above. The comparison receipt is in the JSON report.''')
    lines.append('''
## Counter references

- [Node process memory](https://nodejs.org/api/process.html#processmemoryusage) distinguishes heap, external and ArrayBuffer values.
- [Go MemStats](https://pkg.go.dev/runtime#MemStats) defines the runtime allocator counters.
- [CPython arrays](https://docs.python.org/3/library/array.html) and [object size](https://docs.python.org/3/library/sys.html#sys.getsizeof) describe the packed representation and its size.
- [WebAssembly memory growth](https://developer.mozilla.org/en-US/docs/WebAssembly/Reference/JavaScript_interface/Memory/grow) explains page units and buffer changes.
- [Apple resource counters](https://developer.apple.com/documentation/kernel/rusage_info_v2) define the fields read from each child.
''')
    return '\n'.join(lines)+'\n'


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--out',required=True,type=Path)
    parser.add_argument('--destination',required=True,type=Path)
    parser.add_argument('--control',type=Path,action='append',default=[])
    parser.add_argument('--note',default='')
    parser.add_argument('--compiler-check',type=Path)
    args=parser.parse_args()
    if not __debug__:
        raise RuntimeError('Validation requires Python assertions.')
    result=series(args.out.resolve(),args.destination.resolve(),args.control,args.note,args.compiler_check)
    (args.destination/'manual'/'memory-study.md').write_text(checked_text(manual(result)),encoding='utf8')
    print('Verified',result['samples'],'checkpoint samples from',result['processes'],'processes.')

