"""Replay each input in a fresh process. Only this parent samples the OS."""
import argparse
import ctypes
import datetime
import json
import os
from pathlib import Path
import random
import select
import struct
import subprocess
import sys

from prepare import binary, digest, write_json
from scenario import (BOOT, CREATE, EMIT, TICK, CLEAR, RESET, COLLECT, DROP,
                      FAIL_GROWTH, Event, main_tape, random_tape, reference)

FIELDS = ['accepted','live','capacityWords','checksum','acquires','resizes','retires',
          'requestBytes','linearBytes']
EXTRAS = {
  'go': ['goHeapAlloc','goHeapSys','goTotalAllocDelta','goMallocsDelta'],
  'python': ['pythonArraySize','pythonAllocatedBlocks',None,None],
  'node': ['nodeHeapUsed','nodeHeapTotal','nodeArrayBuffers','nodeExternal'],
  'native': ['controlBytes','usableBlockBytes',None,None],
}
if sys.platform == 'darwin':
    _proc=ctypes.CDLL('/usr/lib/libproc.dylib',use_errno=True)
    _proc.proc_pid_rusage.argtypes=[ctypes.c_int,ctypes.c_int,ctypes.c_void_p]
    _proc.proc_pid_rusage.restype=ctypes.c_int


def memory(pid):
    if sys.platform == 'darwin':
        # rusage_info_v2 in sys/resource.h. A UUID and six uint64_t values
        # precede resident bytes and physical footprint.
        data=ctypes.create_string_buffer(1024)
        if _proc.proc_pid_rusage(pid,2,data):
            raise OSError(ctypes.get_errno(),'Cannot read child memory counters')
        rss,footprint=struct.unpack_from('=QQ',data.raw,16+6*8)
        return {'rssBytes':rss,'footprintBytes':footprint}
    if sys.platform.startswith('linux'):
        # Linux reports these quantities in KiB. There is no Darwin footprint.
        line=next(s for s in Path(f'/proc/{pid}/status').read_text().splitlines() if s.startswith('VmRSS:'))
        return {'rssBytes':int(line.split()[1])*1024}
    raise RuntimeError('The observer needs macOS or Linux.')


def group(lane):
    if lane.endswith('-wasm') or lane=='typescript':
        return 'node'
    if lane in ('go','python'):
        return lane
    return 'native'


def executable(work,lane,mode,node):
    build=work/'bin'
    if lane in ('cpp','veyra','rust','clean'):
        return [build/mode/lane]
    if lane in ('zig','swift'):
        return [build/lane]
    if lane=='go':
        return [build/'go',mode]
    if lane=='python':
        return [sys.executable,'-I',build/'particles.py',mode]
    if lane=='typescript':
        return [node,'--expose-gc',build/'particles.mts',mode,lane]
    if lane in ('veyra-wasm','rust-wasm'):
        module='game.wasm' if lane=='veyra-wasm' else 'rust.wasm'
        return [node,'--expose-gc',build/'particles.mts',mode,lane.split('-')[0],build/mode/module]
    raise ValueError(lane)


def abort(message, lane, mode, event):
    raise AssertionError(f'{lane}/{mode} at {event.name}: {message}')


def validate(frame,prior,expected,lane,mode,event):
    fixed=mode=='fixed'
    for key in ('accepted','live','checksum'):
        if frame[key]!=expected[key]:
            abort(f'{key} {frame[key]} != {expected[key]}',lane,mode,event)
    capacity=frame.pop('capacityWords')*4
    if capacity!=expected[mode+'Bytes']:
        abort(f'capacity {capacity} != {expected[mode+"Bytes"]}',lane,mode,event)
    frame['capacityBytes']=capacity
    frame['liveBytes']=frame['live']*32
    if frame['liveBytes']>capacity:
        abort('active data exceeds the buffer',lane,mode,event)
    if lane.endswith('-wasm'):
        if frame['linearBytes']<capacity or frame['linearBytes']%65536:
            abort('invalid linear-memory bounds',lane,mode,event)
        if lane=='veyra-wasm' and frame['linearBytes']!=(capacity+65535)//65536*65536:
            abort('unexpected page count',lane,mode,event)
    if not frame['accepted']:
        for key in ('checksum','live','capacityBytes','linearBytes'):
            if frame.get(key)!=prior.get(key):
                abort('rejection changed '+key,lane,mode,event)
    if lane not in ('clean','veyra-wasm'):
        previous=prior.get('capacityBytes',0)
        increasing=capacity>previous
        if frame['acquires']+frame['resizes']!=int(increasing):
            abort('unexpected storage request count',lane,mode,event)
        if frame['requestBytes']!=(capacity if increasing else 0):
            abort('unexpected requested byte count',lane,mode,event)
        if event.op in (TICK,CLEAR,COLLECT) and frame['retires']:
            abort('active storage changed on an in-place operation',lane,mode,event)
    if not frame.get('rssBytes',1):
        abort('empty process sample',lane,mode,event)


def play(work,node,lane,mode,tape,expected,measured):
    process=subprocess.Popen([str(x) for x in executable(work,lane,mode,node)],
                             stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,bufsize=0)
    frames=[]
    keys=FIELDS+EXTRAS[group(lane)]
    peak=0
    try:
        for i,event in enumerate(tape):
            process.stdin.write(event.wire(mode=='fixed'))
            if not select.select([process.stdout],[],[],25)[0]:
                raise TimeoutError(lane+' did not finish '+event.name)
            line=process.stdout.readline()
            if not line:
                raise RuntimeError(lane+' returned no row. '+process.stderr.read().decode(errors='replace')[-1000:])
            numbers=list(map(int,line.split()))
            if len(numbers)!=len(keys):
                abort('incomplete sample',lane,mode,event)
            frame={key:n for key,n in zip(keys,numbers) if key and n!=-1}
            if measured:
                frame.update(memory(process.pid))
            validate(frame,frames[-1] if frames else {},expected[i],lane,mode,event)
            frames.append(frame)
        process.stdin.close()
        _,status,usage=os.wait4(process.pid,0)
        process.returncode=os.waitstatus_to_exitcode(status)
        peak=usage.ru_maxrss*(1 if sys.platform=='darwin' else 1024)
        err=process.stderr.read().decode(errors='replace')
        if process.returncode!=0:
            raise RuntimeError(lane+' exited with '+str(process.returncode)+' '+err[-600:])
    finally:
        if process.returncode is None:
            process.kill()
            process.wait()
        if not process.stdin.closed:
            process.stdin.close()
        process.stdout.close()
        process.stderr.close()
    return {'lane':lane,'mode':mode,'frames':frames,'processPeakBytes':peak}


def all_lanes(plan):
    return [*plan['native'],*plan['wasm'],*plan['managed']]


def check(work,node,plan):
    trial=random_tape()
    values=reference(trial)
    assert values==json.loads((work/'random.json').read_text())
    for lane in all_lanes(plan)+['clean']:
        for mode in ('fixed','grow'):
            play(work,node,lane,mode,trial,values,False)
        print('Checked',lane,len(values),'randomized commands per policy',flush=True)
    failure=[Event('boot',BOOT),Event('init',CREATE),Event('live',EMIT,257,91,9),
             Event('fail',FAIL_GROWTH,3000,350,7),Event('retry',EMIT,3000,350,7),Event('stop',DROP)]
    captured=play(work,node,'veyra','grow',failure,reference(failure),False)
    captured['frames']=[{key:row[key] for key in ('live','accepted','checksum','capacityBytes')} for row in captured['frames']]
    captured.pop('processPeakBytes')
    assert captured['frames'][2]['checksum']==captured['frames'][3]['checksum']
    assert captured['frames'][3]['accepted']==0 and captured['frames'][4]['live']==3257
    # Compare public native libraries with the audited versions on the full tape too.
    main=main_tape()
    baseline=reference(main)
    assert baseline==json.loads((work/'main.json').read_text())
    for mode in ('fixed','grow'):
        for lane in ('clean','veyra'):
            play(work,node,lane,mode,main,baseline,False)
    checks={'randomCommands':len(trial),'randomizedPolicies':2,'stockLibraryMatched':True,
            'eventsSHA256':plan['eventsSHA256'],'faultInjection':captured}
    write_json(work/'checks.json',checks)
    print('Limits, injected allocation failure, retry and stock libraries verified.')


def record(work,node,plan,options):
    if options.repeat<3:
        raise ValueError('Use at least three independent process samples.')
    checks=json.loads((work/'checks.json').read_text())
    assert checks['stockLibraryMatched'] and checks['eventsSHA256']==plan['eventsSHA256']
    tape=main_tape()
    expected=json.loads((work/'main.json').read_text())
    assert expected==reference(tape)
    for key in ('fixed','grow'):
        encoded=b''.join(event.wire(key=='fixed') for event in tape)
        (work/(key+'.txt')).write_bytes(encoded)
    folder=work/'raw'
    folder.mkdir()
    seed=283109
    rng=random.Random(seed)
    order=[]
    start=datetime.datetime.now(datetime.timezone.utc)
    for run in range(options.repeat):
        pairs=[(lane,mode) for lane in all_lanes(plan) for mode in ('fixed','grow')]
        rng.shuffle(pairs)
        order.append(pairs)
        for index,(lane,mode) in enumerate(pairs):
            shot=play(work,node,lane,mode,tape,expected,True)
            shot.update(repeat=run,order=index)
            write_json(folder/f'{run:02}-{mode}-{lane}.json',shot)
        elapsed=(datetime.datetime.now(datetime.timezone.utc)-start).total_seconds()
        print(f'{run+1}/{options.repeat} rounds complete. {elapsed:.1f} s elapsed.',flush=True)
    write_json(work/'session.json',{'start':start.isoformat(),
               'end':datetime.datetime.now(datetime.timezone.utc).isoformat(),
               'seed':seed,'repetitions':options.repeat,'order':order})


if __name__=='__main__':
    cli=argparse.ArgumentParser()
    cli.add_argument('command',choices=['check','record'])
    cli.add_argument('--out',type=Path,required=True)
    cli.add_argument('--node',default='node')
    cli.add_argument('--repeat',type=int,default=7)
    args=cli.parse_args()
    if not __debug__:
        raise RuntimeError('Validation requires Python assertions.')
    root=args.out.resolve()
    data=json.loads((root/'build.json').read_text())
    assert digest(root/'main.json')==data['eventsSHA256']
    assert digest(root/'random.json')==data['checksSHA256']
    for file,expected in data['sourceFiles'].items():
        if digest(Path(__file__).parent/file)!=expected:
            raise RuntimeError('Source changed after preparation. Rebuild before recording.')
    for file,expected in data['binaries'].items():
        if digest(root/'bin'/file)!=expected:
            raise RuntimeError('Executable changed after preparation. Rebuild before recording.')
    node=binary(args.node)
    if subprocess.check_output([node,'--version']).decode().strip()!=data['versions']['node']:
        raise RuntimeError('The Node host differs from the one selected during preparation.')
    if args.command=='check':
        check(root,node,data)
    else:
        record(root,node,data,args)
