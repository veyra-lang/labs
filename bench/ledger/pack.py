"""Write a flat, portable row-quantized checkpoint for the Veyra decoder.

The small model is trained locally. For Qwen3 the caller provides the
official, unmodified safetensors checkpoint. No network or pickle loading.
"""
import argparse
import hashlib
import json
from pathlib import Path
import numpy as np
from questions import LENGTHS, OFFSETS, vocabulary

QWEN_SHA="f47f71177f32bcd101b7573ec9171e6a57f4f4d31148d38e382306f42996874b"

def sha(path):
    with open(path,'rb') as f:
        return hashlib.file_digest(f,'sha256').hexdigest()

class Checkpoint:
    def __init__(self,path):
        self.path=path
        with path.open('rb') as f:
            length=int.from_bytes(f.read(8),'little')
            if not 0<length<1<<20:raise ValueError("Invalid safetensors header.")
            self.tensors=json.loads(f.read(length))
        self.start=length+8
    def load(self,name,shape):
        item=self.tensors[name+'.weight']
        if tuple(item['shape'])!=tuple(shape):
            raise ValueError(f'Unexpected shape for {name}.')
        a,b=item['data_offsets']
        dtype={'F32':'<f4','BF16':'<u2','F16':'<f2'}[item['dtype']]
        if a<0 or b-a!=np.prod(shape)*np.dtype(dtype).itemsize or self.start+b>self.path.stat().st_size:
            raise ValueError('Invalid tensor offset.')
        return np.memmap(self.path,mode='r',dtype=dtype,offset=self.start+a,shape=tuple(shape))

def f32(data):
    if data.dtype==np.dtype('<u2'):
        return (np.asarray(data,'<u4')<<16).view('<f4')
    return np.asarray(data,'<f4')

def pack(directory,out,qwen=False):
    cfg=json.loads((directory/'config.json').read_text())
    path=directory/('model.safetensors' if qwen else 'best.safetensors')
    digest=sha(path)
    if qwen:
        if digest!=QWEN_SHA:raise ValueError('Expected the official Qwen3-0.6B checkpoint.')
        from tokenizers import Tokenizer
        tok=Tokenizer.from_file(str(directory/'tokenizer.json'))
        if not hasattr(tok,"encode"):tok=tok.compile()
        answers=[tok.encode(' '+chr(65+i),add_special_tokens=False).ids for i in range(max(LENGTHS))]
        if any(len(ids)!=1 for ids in answers):raise ValueError('Expected single letter tokens.')
        targets=[v[0] for v in answers]
        D,H,K,HEAD,FF,L,V,OUTPUT,CAP=1024,16,8,128,3072,28,151936,len(targets),1024
    else:
        if cfg['words']!=vocabulary():
            raise ValueError("Checkpoint does not match the vocabulary.")
        targets=[3+i for i in range(cfg['output'])]
        D,H,K,HEAD,FF,L,V,OUTPUT,CAP=(cfg[k] for k in ('d','h','k','head','ff','layers','vocab','output','cap'))
        CAP+=6
    Q=H*HEAD
    KV=K*HEAD
    state=Checkpoint(path)
    out.mkdir(exist_ok=True,parents=True)
    data=out/'ledger.bin'
    scales=[]
    gain=[]
    peak=0.
    err=0.
    count=0
    with data.open('wb') as stream:
        def matrix(key,height,width,subset=None):
            nonlocal err,count,peak
            value=state.load(key,(height,width))
            if subset is not None:value=value[subset]
            for i in range(0,len(value),2048):
                x=f32(value[i:i+2048])
                if not np.isfinite(x).all():raise ValueError(key)
                step=np.maximum(1e-16,np.max(np.abs(x),axis=-1))/np.float32(127.)
                codes=np.rint(x/step[:,None]).clip(-127,127).astype(np.int8)
                delta=codes*step[:,None]-x
                peak=max(peak,float(np.max(np.abs(delta))))
                err+=float(np.sum(delta*delta,dtype=np.float64))
                count+=x.size
                scales.append(step.astype('<f4'))
                stream.write(codes.tobytes())
        def norm(key,size):
            f=f32(state.load(key,(size,)))
            if not np.isfinite(f).all():raise ValueError(key)
            gain.append(f)
        matrix('model.embed_tokens' if qwen else 'words',V,D)
        for i in range(L):
            p=('model.' if qwen else '')+f'layers.{i}.'
            name=lambda a,b:p+(b if qwen else a)
            norm(name('norm','input_layernorm'),D)
            norm(name('qnorm','self_attn.q_norm'),HEAD)
            norm(name('knorm','self_attn.k_norm'),HEAD)
            norm(name('post','post_attention_layernorm'),D)
            matrix(name('q','self_attn.q_proj'),Q,D)
            matrix(name('k','self_attn.k_proj'),KV,D)
            matrix(name('v','self_attn.v_proj'),KV,D)
            matrix(name('out','self_attn.o_proj'),D,Q)
            matrix(name('gate','mlp.gate_proj'),FF,D)
            matrix(name('up','mlp.up_proj'),FF,D)
            matrix(name('down','mlp.down_proj'),D,FF)
        norm('model.norm' if qwen else 'last',D)
        if qwen:
            matrix('lm_head',V,D,targets)
        else:
            matrix('readout',OUTPUT,D)
        scale=np.concatenate(scales)
        gain=np.concatenate(gain)
        stream.write(scale.tobytes())
        stream.write(gain.tobytes())
    constants=dict(WIDTH=D,HEADS=H,PAIRS=K,HEAD=HEAD,EXPAND=FF,DEPTH=L,VOCAB=V,
                   OUTPUTS=OUTPUT,CONTEXT=CAP,FULL='true' if qwen else 'false')
    v='\n'.join(f'const {k} = {n}' for k,n in constants.items())
    v+='\n\nbuffer choices = ['+', '.join(map(str,targets[:19]))+',\n    '+', '.join(map(str,targets[19:]))+']\n'
    (out/'shape.vey').write_text(v)
    info=dict(format=1,kind='Qwen3-0.6B' if qwen else 'Ledger',fileBytes=data.stat().st_size,sha256=sha(data),
        checkpoint=digest,parameters=count+len(gain),weights=count,scales=len(scale),gain=len(gain),
        rmse=(err/count)**.5,peakError=peak)
    print(info)
    info.update(lengths=LENGTHS,offsets=OFFSETS,outputs=targets)
    if not qwen:
        info.update(words=cfg['words'],training=cfg['trainingSha256'],step=json.loads((directory/'best.json').read_text())['step'])
    (out/'ledger.json').write_text(json.dumps(info,ensure_ascii=False,indent=2)+'\n')

if __name__=='__main__':
    args=argparse.ArgumentParser()
    args.add_argument('model',type=Path)
    args.add_argument('out',type=Path)
    args.add_argument('--qwen',action='store_true')
    a=args.parse_args()
    pack(a.model,a.out,a.qwen)
