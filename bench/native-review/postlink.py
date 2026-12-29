"""Read the runner's own linked ELF code only, after raw timing records exist."""
import argparse,hashlib,json,platform,re,shutil,subprocess
from pathlib import Path
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('work',type=Path,help='Timing directory with its own compiled shared libraries')
p.add_argument('output',type=Path)
args=p.parse_args()
if platform.system()!='Linux' or platform.machine()!='x86_64':raise RuntimeError('Linux x86-64 only')
if not shutil.which('objdump'):raise RuntimeError('objdump unavailable')
if not (args.work/'raw.json').is_file():raise RuntimeError('Only inspect a completed run')
manifest=json.loads((args.work/'manifest.json').read_text())
out={}
for group in ('original','neighbours'):
    cfg=manifest['programs'][group]
    root=args.work/group
    for implementation in ('base','candidate','rust'):
        library=implementation+'.so'
        observed=hashlib.sha256((root/library).read_bytes()).hexdigest()
        if observed!=cfg['artifacts'][library]:raise ValueError('Local artifact changed')
        for label,sym,_,_ in cfg['records']:
            symbol=sym if implementation=='rust' else 'vx_'+sym
            text=subprocess.check_output(['objdump','--no-show-raw-insn','-d','--disassemble='+symbol,library],
                                         cwd=root,text=True)
            found=re.search(r'^([0-9a-f]+) <'+re.escape(symbol)+r'>:\s*\n(.*?)(?:\n\n|\Z)',text,re.M|re.S)
            if not found:raise ValueError('Missing exported function: '+symbol)
            at=int(found.group(1),16)
            out.setdefault(label,{})[implementation]={'residue64':at%64,'imageOffset':at,
                                                       'body':found.group(2).splitlines(),
                                                       'sha256':observed}
args.output.write_text(json.dumps(out,indent=2,sort_keys=True)+'\n')
