"""Reference inference on local safetensors. No checkpoint code is executed.

Run baseline.py --root DIR --check to verify tokenization, prefix caching and
the single-token path before a scored run. Each model sees the same examples.
"""
from __future__ import annotations

import argparse
import importlib.metadata
import json
from pathlib import Path
import time

import mlx.core as mx
import mlx.nn as nn
from pack import sha
from prompts import chat, encode, questions, tokenizer
from questions import LENGTHS

MODELS = {
    "Qwen3-0.6B": "f47f71177f32bcd101b7573ec9171e6a57f4f4d31148d38e382306f42996874b",
    "Qwen2.5-Coder-0.5B-Instruct": "f9523886352217ded3aeeef552b381af79d568c6d49a4b9e423288cea56b0a44",
    "SmolLM2-135M-Instruct": "5af571cbf074e6d21a03528d2330792e532ca608f24ac70a143f6b369968ab8c",
}
SMOKE = [
    "How many orders did we receive?",
    "Which city had the highest total amount?",
    "Number of visits by day",
    "What was the average delivery time for paid orders placed on the web?",
]


def token(tok, value):
    out = encode(tok, value)
    if len(out) != 1:
        raise ValueError(f"{value} is not a single token")
    return out[0]


def stamp():
    return time.perf_counter_ns() / 1e6


class Decoder:
    def __init__(self, path):
        self.model = path.name
        weights = path / "model.safetensors"
        if sha(weights) != MODELS[path.name]:
            raise ValueError("Unexpected checkpoint")
        self.config = json.loads((path / "config.json").read_text())
        self.tok = tokenizer(path)
        self.stop = token(self.tok, "<|im_end|>")
        self.mapping = [token(self.tok, " " + chr(65+i)) for i in range(max(LENGTHS))]
        self.masks = [mx.array(self.mapping[:n]) for n in LENGTHS]
        self.w = mx.load(str(weights))
        self.embedding = self.w["model.embed_tokens.weight"]
        self.head = self.w.get("lm_head.weight", self.embedding)
        self.qwen3 = self.config["model_type"] == "qwen3"
        self.qwen2 = self.config["model_type"] == "qwen2"
        if not (self.qwen3 or self.qwen2 or self.config["model_type"] == "llama"):
            raise ValueError("Unknown decoder")
        self.h = self.config["num_attention_heads"]
        self.k = self.config["num_key_value_heads"]
        self.size = self.config["hidden_size"]
        self.head_size = self.config.get("head_dim", self.size // self.h)
        self.eps = self.config["rms_norm_eps"]
        self.theta = float(self.config["rope_theta"])
        self.depth = self.config["num_hidden_layers"]
        if self.config.get("rope_scaling") or self.config.get("use_sliding_window"):
            raise ValueError("This runner expects ordinary rotary embeddings and full attention")
        if self.config.get("hidden_act") != "silu":
            raise ValueError("Expected SiLU")
        for i in range(self.depth):
            key = f"model.layers.{i}.self_attn."
            assert (key+"q_norm.weight" in self.w) == self.qwen3
            for name in "qkv":
                assert (key+name+"_proj.bias" in self.w) == self.qwen2
        mx.eval(self.w, self.masks)

    def decode(self, ids, cache=None, choices=None):
        if not ids:
            raise ValueError("Expected at least one token")
        n = len(ids)
        start = 0 if cache is None else cache[0][0].shape[2]
        x = self.embedding[mx.array(ids)][None]
        mask = None
        if n>1 and start==0:
            mask = "causal"
        elif n>1:
            block = mx.arange(n+start)[None] > mx.arange(start,start+n)[:,None]
            mask = mx.where(block, -float('inf'), 0.).astype(x.dtype)
        next_cache = []
        for i in range(self.depth):
            prefix = f"model.layers.{i}."
            def norm(x, key):
                return mx.fast.rms_norm(x, self.w[prefix + key + ".weight"], self.eps)
            def linear(x, key, bias=False):
                y = x @ self.w[prefix + key + ".weight"].T
                if bias:
                    y = y + self.w[prefix + key + ".bias"]
                return y
            z = norm(x, "input_layernorm")
            def heads(name, count):
                h = linear(z, "self_attn." + name + "_proj", self.qwen2)
                h = h.reshape(1, n, count, self.head_size)
                if self.qwen3 and name != "v":
                    h = norm(h, "self_attn." + name + "_norm")
                h = h.transpose(0, 2, 1, 3)
                if name == "v":
                    return h
                return mx.fast.rope(h, self.head_size, traditional=False, base=self.theta,
                                    scale=1., offset=start)
            q, k, v = heads("q", self.h), heads("k", self.k), heads("v", self.k)
            if cache is not None:
                k = mx.concatenate([cache[i][0], k], axis=2)
                v = mx.concatenate([cache[i][1], v], axis=2)
            next_cache.append((k,v))
            h = mx.fast.scaled_dot_product_attention(q,k,v,scale=self.head_size**-.5,mask=mask)
            z = h.transpose(0,2,1,3).reshape(1,n,-1)
            x = x + linear(z, "self_attn.o_proj")
            z = norm(x, "post_attention_layernorm")
            y = nn.silu(linear(z, "mlp.gate_proj")) * linear(z, "mlp.up_proj")
            x = x + linear(y, "mlp.down_proj")
        h = mx.fast.rms_norm(x[:,-1,:],self.w["model.norm.weight"],self.eps)
        output = self.head if choices is None else self.head[choices]
        return (h @ output.T)[0].astype(mx.float32), next_cache

    def prime(self, sql):
        start = stamp()
        head = chat(self.model,'',sql).split('<|im_start|>user')[0]
        self.prompt = encode(self.tok, head)
        _, self.cache = self.decode(self.prompt)
        mx.eval(self.cache)
        self.sql = sql
        return dict(tokens=len(self.prompt),ms=round(stamp()-start,3))

    def answer(self, text):
        start = stamp()
        ids = encode(self.tok, chat(self.model, text, self.sql))
        offset = len(self.prompt)
        if ids[:offset] != self.prompt:
            # One token can cross a text boundary. Never approximate a cache hit.
            offset = 0
        cache = self.cache if offset else None
        tail = ids[offset:]
        answer, stop = [], False
        for turn in range(96 if self.sql else 6):
            logits, cache = self.decode(tail, cache, None if self.sql else self.masks[turn])
            winner = int(mx.argmax(logits).item())
            if self.sql:
                if winner == self.stop:
                    stop = True
                    break
                answer.append(winner)
                tail = [winner]
            else:
                answer.append(winner)
                if turn==0 and winner==0:
                    break
                tail = [self.mapping[winner]]
        if self.sql:
            reply = dict(sql=self.tok.decode(answer, skip_special_tokens=False),eos=stop)
        else:
            reply = dict(plan=answer+[0]*(6-len(answer)))
        reply.update(input=len(ids),reused=offset,generated=len(answer)+int(stop),ms=round(stamp()-start,4))
        return reply

    def check(self):
        for sql in [False, True]:
            print('prefix',self.prime(sql))
            ids = encode(self.tok,chat(self.model,SMOKE[0],sql))
            full, _ = self.decode(ids)
            split, _ = self.decode(ids[len(self.prompt):], self.cache)
            _, cached = self.decode(ids[:-1])
            last, _ = self.decode(ids[-1:], cached)
            for x in [full, split, last]:
                assert mx.all(mx.isfinite(x)).item()
            # Prefill and sequential decoding may use different GPU kernels.
            tops = [int(mx.argmax(x).item()) for x in (full,split,last)]
            scores = [float(mx.max(mx.abs(x-full)).item()) for x in (split,last)]
            print('check',self.model,'SQL' if sql else 'plan',tops,'peak delta',scores)
            if len(set(tops)) != 1 and max(scores) > 1.0:
                raise RuntimeError("Large cached-prefix discrepancy")
            for q in SMOKE:
                print(q, self.answer(q),flush=True)


def evaluate(path, items, out, check):
    start = stamp()
    model = Decoder(path)
    if check:
        model.check()
        return
    result = dict(model=path.name,modelSha=MODELS[path.name],loadMs=round(stamp()-start,2),
                  tokenSha=sha(path/"tokenizer.json"),configSha=sha(path/"config.json"),
                  mlx=importlib.metadata.version("mlx"), runs={})
    for sql in [False,True]:
        run = dict(prefix=model.prime(sql),answers=[])
        for i,row in enumerate(items):
            reply = model.answer(row['question'])
            run["answers"].append(reply)
            if (i+1)%10==0:
                print(path.name,'SQL' if sql else 'grammar',i+1,'of',len(items),flush=True)
        result["runs"]["sql" if sql else "grammar"] = run
    result["peak"] = mx.get_peak_memory()
    with out.open("x") as f:
        json.dump(result,f,indent=2)
        f.write("\n")


if __name__=="__main__":
    arg = argparse.ArgumentParser(description=__doc__)
    arg.add_argument('--root',required=True,type=Path)
    arg.add_argument('--check',action="store_true")
    arg.add_argument('--questions',type=Path)
    arg.add_argument('--out',type=Path)
    arg.add_argument('--model',choices=list(MODELS))
    opts=arg.parse_args()
    if not opts.check and not (opts.questions and opts.out):
        arg.error('A scored run needs --questions and --out')
    if opts.out:
        opts.out.mkdir(exist_ok=True,parents=True)
    for name in ([opts.model] if opts.model else MODELS):
        mx.reset_peak_memory()
        items = [] if opts.check else questions(opts.questions)
        evaluate(opts.root/name,items,None if opts.check else opts.out/(name+'.json'),opts.check)
        mx.clear_cache()
