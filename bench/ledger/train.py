"""Train the small decoder on a Mac. Keep weights and optimizer outside the checkout."""
import argparse
import hashlib
import json
import random
import time
from pathlib import Path
import numpy as np
import mlx.core as mx
import mlx.nn as nn
import mlx.optimizers as optim
from mlx.utils import tree_flatten
from questions import generate, tokenize, vocabulary, LENGTHS, OFFSETS, WIDTH

D, K, H, HEAD, FF, L = 256, 2, 8, 32, 704, 10
CAP=30
WORDS=vocabulary()
# 0 = pad, 1 = unknown, 2 = plan, 3..42 = prior output tokens
TOKENS={word:i+3+WIDTH for i,word in enumerate(WORDS)}
V=(len(WORDS)+3+WIDTH+63)//64*64
MASK=np.full((6,WIDTH),-1e5,np.float32)
for slot,(offset,size) in enumerate(zip(OFFSETS,LENGTHS)):
    MASK[slot,offset:offset+size]=0

class Block(nn.Module):
    def __init__(self):
        super().__init__()
        self.norm=nn.RMSNorm(D,eps=1e-6)
        self.q=nn.Linear(D,D,False)
        self.k=nn.Linear(D,K*HEAD,False)
        self.v=nn.Linear(D,K*HEAD,False)
        self.qnorm=nn.RMSNorm(HEAD,eps=1e-6)
        self.knorm=nn.RMSNorm(HEAD,eps=1e-6)
        self.out=nn.Linear(D,D,False)
        self.post=nn.RMSNorm(D,eps=1e-6)
        self.gate=nn.Linear(D,FF,False)
        self.up=nn.Linear(D,FF,False)
        self.down=nn.Linear(FF,D,False)
    def __call__(self,x):
        b,t,d=x.shape
        def heads(a,num):
            return a.reshape(b,t,num,HEAD).transpose(0,2,1,3)
        def twist(a):
            return mx.fast.rope(a,HEAD,traditional=False,base=1e6,scale=1.,offset=0)
        s=self.norm(x)
        query=twist(self.qnorm(heads(self.q(s),H)))
        key=twist(self.knorm(heads(self.k(s),K)))
        value=heads(self.v(s),K)
        updated=mx.fast.scaled_dot_product_attention(query,key,value,scale=HEAD**-.5,mask='causal')
        x=x+self.out(updated.transpose(0,2,1,3).reshape(b,t,d))
        s=self.post(x)
        return x+self.down(nn.silu(self.gate(s))*self.up(s))

class LanguageModel(nn.Module):
    def __init__(self):
        super().__init__()
        self.words=nn.Embedding(V,D)
        self.layers=[Block() for _ in range(L)]
        self.last=nn.RMSNorm(D,eps=1e-6)
        self.readout=nn.Linear(D,WIDTH,False)
    def __call__(self,ids,start):
        x=self.words(ids)
        for layer in self.layers:
            x=layer(x)
        x=x[mx.arange(x.shape[0])[:,None],start[:,None]+mx.arange(6)[None,:]]
        return self.readout(self.last(x)).astype(mx.float32)

def examples(seed,n):
    r=random.Random(seed)
    xs=np.zeros((n,CAP+6),np.int32)
    starts=np.empty(n,np.int32)
    ys=np.empty((n,6),np.int32)
    digest=hashlib.sha256()
    for i in range(n):
        while True:
            text,labels=generate(r)
            words=tokenize(text)
            if len(words)<=CAP:
                break
        ids=[TOKENS[word] if r.random()>.013 else 1 for word in words]
        ys[i]=np.add(labels,OFFSETS)
        seq=ids+[2]+[3+int(o) for o in ys[i,:-1]]
        digest.update((text+'\n').encode())
        xs[i,:len(seq)]=seq
        starts[i]=len(ids)
    return (mx.array(xs),mx.array(starts),mx.array(ys)),digest.hexdigest()

def assess(model,batch):
    ids,starts,expected=batch
    arrays=[]
    for i in range(6):
        result=model(ids,starts)[:,i]+mx.array(MASK[i])
        guess=mx.argmax(result,-1).astype(mx.int32)
        arrays.append(guess)
        if i!=5:
            ids=mx.where(mx.arange(ids.shape[1])[None,:]==starts[:,None]+1+i,3+guess[:,None],ids)
        mx.eval(ids,guess)
    correct=mx.stack(arrays,axis=-1)==expected
    ok=mx.where(expected[:,0]==0,correct[:,0],mx.all(correct,axis=1))
    return float(mx.mean(ok).item()),mx.mean(correct,axis=0).tolist()

def main():
    arg=argparse.ArgumentParser()
    arg.add_argument('--out',type=Path,required=True)
    arg.add_argument('--steps',type=int,default=2000)
    arg.add_argument('--batch',type=int,default=64)
    arg.add_argument('--rate',type=float,default=.00065)
    arg.add_argument('--seed',type=int,default=923)
    arg.add_argument('--report',type=int,default=125)
    cfg=arg.parse_args()
    cfg.out.mkdir(parents=True,exist_ok=True)
    mx.random.seed(cfg.seed)
    model=LanguageModel()
    mask=mx.array(MASK)
    param_count=sum(p.size for _,p in tree_flatten(model.parameters()))
    print('Training',param_count,'parameters',mx.default_device(),cfg.steps,'steps',cfg.batch,'utterances/update')
    warm=min(100,max(2,cfg.steps//12))
    schedule=optim.join_schedules([optim.linear_schedule(1e-5,cfg.rate,warm),
                                   optim.cosine_decay(cfg.rate,max(2,cfg.steps-warm),end=cfg.rate*.06)],[warm])
    opt=optim.AdamW(learning_rate=schedule,weight_decay=.025)
    def objective(model,ids,start,classes):
        scores=model(ids,start)
        losses=nn.losses.cross_entropy(scores+mask[None],classes)
        # Rejections stop at token one.
        w=mx.where((classes[:,:1]==0)&(mx.arange(6)[None,:]!=0),0.,1.)
        w=w*mx.array([2.,1.,1.,1.,1.,1.])
        return (w*losses).sum()/w.sum()
    grad=nn.value_and_grad(model,objective)
    def train(ids,start,classes):
        loss,g=grad(model,ids,start,classes)
        g,norm=optim.clip_grad_norm(g,1.)
        opt.update(model,g)
        return loss,norm
    opt.init(model.trainable_parameters())
    state=[model.state,opt.state]
    step=mx.compile(train,inputs=state,outputs=state)
    valid,_=examples(cfg.seed+1000,256)
    (ids,starts,labels),digest=examples(cfg.seed+1,cfg.steps*cfg.batch)
    mx.eval(state,ids,starts,labels)
    history=[]
    best=-1
    t=time.perf_counter()
    for i in range(cfg.steps):
        batch=slice(i*cfg.batch,(i+1)*cfg.batch)
        loss,norm=step(ids[batch],starts[batch],labels[batch])
        mx.eval(state,loss,norm)
        if i==0 or (i+1)%cfg.report==0 or i+1==cfg.steps:
            quality,slots=assess(model,valid)
            point=dict(step=i+1,loss=round(loss.item(),5),valid=round(quality,6),
                    slots=[round(n,3) for n in slots],elapsed=round(time.perf_counter()-t,2),
                    peak=mx.get_peak_memory())
            history.append(point)
            print(point,flush=True)
            if quality>=best:
                best=quality
                model.save_weights(str(cfg.out/'best.safetensors'))
                (cfg.out/'best.json').write_text(json.dumps(point,indent=2))
            metadata=dict(d=D,head=HEAD,h=H,k=K,ff=FF,layers=L,vocab=V,output=WIDTH,cap=CAP,
                        parameters=param_count,seed=cfg.seed,batch=cfg.batch,steps=cfg.steps,rate=cfg.rate,
                        trainingSha256=digest,words=WORDS,history=history)
            (cfg.out/'config.json').write_text(json.dumps(metadata,ensure_ascii=False,indent=2)+'\n')
    model.save_weights(str(cfg.out/'last.safetensors'))

if __name__=='__main__':main()
