"""Independent first-token checks against the published MLX-LM implementations."""
import argparse
import gc
import importlib.metadata
import json
from pathlib import Path
import mlx.core as mx
from mlx_lm.utils import load_model
from prompts import chat, encode
from baseline import Decoder, MODELS, SMOKE

def compare(path):
    ours=Decoder(path)
    peer,_=load_model(path,strict=True,trust_remote_code=False)
    peer.eval()
    tests=[]
    for sql in [True,False]:
        for q in SMOKE:
            ids=encode(ours.tok,chat(ours.model,q,sql))
            a,_=ours.decode(ids)
            b=peer(mx.array([ids]))[0,-1].astype(mx.float32)
            mx.eval(a,b)
            if not (bool(mx.all(mx.isfinite(a)).item()) and bool(mx.all(mx.isfinite(b)).item())):
                raise ValueError('Non-finite model score')
            primary=int(mx.argmax(a).item())
            secondary=int(mx.argmax(b).item())
            diff=float(mx.max(mx.abs(a-b)).item())
            cosine=float((mx.sum(a*b)/mx.sqrt(mx.sum(a*a)*mx.sum(b*b))).item())
            tests.append(dict(mode='sql' if sql else 'grammar',tokens=len(ids),
                              primary=primary,independent=secondary,
                              maxLogitDelta=diff,cosine=round(cosine,6)))
            print(path.name,len(ids),tests[-1],flush=True)
    return tests

if __name__=='__main__':
    arg=argparse.ArgumentParser(description=__doc__)
    arg.add_argument('--root',type=Path,required=True)
    arg.add_argument('--out',type=Path,required=True)
    args=arg.parse_args()
    results={}
    for name in MODELS:
        results[name]=compare(args.root/name)
        gc.collect()
        mx.clear_cache()
    result=dict(packages={k:importlib.metadata.version(k) for k in ['mlx-lm','mlx','tokenizers']},results=results)
    with args.out.open('x') as stream:
        json.dump(result,stream,indent=2,allow_nan=False)
        stream.write('\n')
    all_tests=[row for rows in results.values() for row in rows]
    print(sum(t['primary']==t['independent'] for t in all_tests),'of',len(all_tests),'same top token')
    if min(t['cosine'] for t in all_tests)<.985:raise ValueError('Review reference decoder differences')
