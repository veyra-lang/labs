"""Static inspection only. Read the hashes of the recorded binaries before parsing otool output."""
from pathlib import Path
from hashlib import sha256
from collections import Counter
import json,re,sys

if not __debug__: raise RuntimeError("Run checks without -O")
here=Path(__file__).resolve().parent
repo=here.parents[1]
stage=repo/'.tmp/atlas'
work=repo/'.tmp/atlas'
read=lambda p: json.loads(p.read_text())
sha=lambda data:sha256(data).hexdigest()
raw=read(repo/'results/atlas.json')
art=raw['artifacts']
keys=[r['id'] for r in raw['rows']]
def loadText(tag):
    data=(work/(tag+'-arm64.s')).read_text()
    out={}
    for m in re.finditer(r'(?m)^(_[^\n:]+):\n((?:[0-9a-f]{16}\t[^\n]*\n)+)',data):
        name,text=m.groups()
        assert name not in out
        out[name]=(text, data.count('\n',0,m.start())+1)
    return out

static={}
samples={}
for tag in ('before','veyra','rust'):
    binary=stage/(tag+'.dylib')
    digest=sha(binary.read_bytes())
    assert digest==art['libraries'][tag]
    static[tag]=dict(dylib=digest)
    if tag!='rust':
        code,sep,key=('previous','\nstatic vy_state* state;','before') if tag=='before' else ('native','\nvoid* ptr(int index) {','after')
        file=(stage/(code+'.c')).read_text()
        point=file.rindex(sep)
        assert sha(file[:point].encode())==art['native'][key] and sha(file[point:].encode())==art['glue'][key]
        static[tag].update(code=art['native'][key],glue=art['glue'][key])
    asm=loadText(tag)
    for k in (3,26,44,47,48,49,64):
        key=keys[k]
        entry=f'_task{k}'
        start=entry
        text,line=asm[start]
        entryLines=text.splitlines()
        # The public function may simply dispatch to a co-located exported body.
        while len(text.splitlines())<13:
            direct=[n for n in re.findall(r'\bbl?\s+(_\w+)',text) if n in asm]
            if not direct:break
            start=direct[0]
            text,line=asm[start]
        lines=text.splitlines()
        instructions=[ln.split()[1] for ln in lines]
        counts=Counter(instructions)
        samples.setdefault(key,{})[tag]=dict(entry=entry,entrySize=len(entryLines),resolved=start,firstLine=line,
          firstAddress=hex(int(lines[0].split()[0],16)),lastAddress=hex(int(lines[-1].split()[0],16)),listedInstructions=len(lines),
          operations=dict(sorted(counts.items())),sequenceDigest=sha(' '.join(instructions).encode()))
assert samples['lis']['before']['operations']['smaxv.4s']>0
# 0.4.0 produces two vector reductions in this symbol. The earlier
# identical 31-instruction listings belong to the archived 0.2.1 build.
assert samples['lis']['veyra']['listedInstructions'] == 101
assert samples['lis']['veyra']['operations']['smaxv.4s'] == 2
assert samples['lis']['rust']['listedInstructions'] == 31
assert 'smaxv.4s' not in samples['lis']['rust']['operations']
for tag in ('veyra','rust'):
    assert samples['topk'][tag]['operations']['b.le']==8
assert samples['mad']['rust']['operations']['saba.4s']==4
assert samples['mad']['veyra']['operations']['abs.4s']==4
assert samples['impulses']['veyra']['operations']['fdiv.2d']==2
assert 'fdiv.2d' not in samples['impulses']['rust']['operations']
result=dict(note='Static ARM64 instructions by symbol including untaken branches. No cycle or runtime instruction counts. Short export stubs are identified separately.',identity=static,functions=samples)
path = repo / 'results/atlas-comparison/machine.json'
text = json.dumps(result, indent=2) + '\n'
if sys.argv[1:] == ['--write']:
    path.write_text(text, encoding='utf8')
elif sys.argv[1:]:
    raise SystemExit('Use --write to regenerate or no flag to verify.')
else:
    assert path.read_text(encoding='utf8') == text
print('Hash-checked ARM64 binaries and the original C/glue boundaries. Static results only.')
for name,rows in samples.items():
    a,b=rows['veyra'],rows['rust']
    print(name,a['resolved'],b['resolved'],a['listedInstructions'],b['listedInstructions'],'same opcode sequence',a['sequenceDigest']==b['sequenceDigest'])
