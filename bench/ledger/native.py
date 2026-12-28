"""Build the native decoder with no JavaScript and ask it one question per line."""
from contextlib import contextmanager
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile
import time

from prompts import native_encoder, questions

ROOT=Path(__file__).resolve().parents[2]
SOURCE=ROOT/"examples/ledger"
HERE=Path(__file__).resolve().parent

@contextmanager
def runner(path,root=None,compiler=ROOT/'build/veyra',cc="cc",scalar=False):
    encode=native_encoder(path,root)
    info=json.loads((path/'ledger.json').read_text())
    with (path/'ledger.bin').open('rb') as f:
        if hashlib.file_digest(f,'sha256').hexdigest()!=info['sha256']:
            raise ValueError('Checkpoint digest mismatch.')
    with tempfile.TemporaryDirectory() as work:
        lib=Path(work)/'desk.a'
        program=Path(work)/'desk'
        cmd=[compiler,'build',SOURCE/'transformer.vey','--with',path/'shape.vey',
             '--max-bytes','1100000000','--lib','--prefix','desk','-o',lib]
        if scalar:cmd+=['--scalar']
        subprocess.run(cmd,check=True)
        subprocess.run([cc,'-std=c11','-O2','-I',work,HERE/'predict.c',lib,'-lm','-o',program],check=True)
        start=time.perf_counter_ns()
        with subprocess.Popen([program,path/'ledger.bin'],text=True,stdin=subprocess.PIPE,stdout=subprocess.PIPE) as child:
            try:
                if child.stdout.readline()!='ready\n':
                    raise RuntimeError("The decoder did not load the weights.")
                load=(time.perf_counter_ns()-start)/1e6
                def answer(question):
                    start=time.perf_counter_ns()
                    ids=encode(question)
                    child.stdin.write(str(len(ids))+' '+' '.join(str(v) for v in ids)+'\n')
                    child.stdin.flush()
                    values=child.stdout.readline().split()
                    if len(values)!=13:
                        raise ValueError("Invalid decoder output.")
                    elapsed=(time.perf_counter_ns()-start)/1e6
                    return dict(plan=list(map(int,values[:6])),likelihood=list(map(float,values[6:12])),
                                input=len(ids),reused=int(values[12]),ms=round(elapsed,4))
                yield load,answer
            finally:
                child.stdin.close()
                if child.wait(timeout=45):raise RuntimeError('The decoder stopped.')

def main():
    arg=argparse.ArgumentParser()
    arg.add_argument('--model',type=Path,default=SOURCE)
    arg.add_argument('--root',type=Path)
    arg.add_argument('--compiler',type=Path,default=ROOT/'build/veyra')
    arg.add_argument('--cc',default='cc')
    arg.add_argument('--scalar',action='store_true')
    arg.add_argument('--questions',type=Path)
    arg.add_argument('--out',type=Path)
    arg.add_argument('text',nargs='*')
    args=arg.parse_args()
    with runner(args.model,args.root,args.compiler,args.cc,args.scalar) as (load,answer):
        print(f'Loaded in {load:.2f} ms')
        if args.questions:
            items=questions(args.questions)
            replies=[]
            for row in items:
                replies.append(answer(row['question']))
                if len(replies)%10==0:print(len(replies),'of',len(items),flush=True)
            out=dict(load=load,answers=replies)
            args.out.write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
        else:
            for text in args.text:
                print(text,answer(text),flush=True)
if __name__=='__main__':main()
