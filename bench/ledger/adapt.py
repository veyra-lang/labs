"""Train only rank-8 updates and a task head, leaving the Qwen3 checkpoint untouched.

The compact vocabulary is a gather of the original embeddings. After the merge
the Veyra decoder executes the same set of dense layers as the base network.
Use a local copy of the exact official checkpoint. This script is offline.
"""

import argparse
import hashlib
import json
from pathlib import Path
import random
import string
import time

import mlx.core as mx
import mlx.nn as nn
import mlx.optimizers as optim
from mlx.utils import tree_flatten
import numpy as np

from pack import sha, QWEN_SHA
from prompts import tokenizer, encode
from questions import generate, tokenize, vocabulary, LENGTHS, OFFSETS, WIDTH

TOKENIZER_SHA = "aeb13307a71acd8fe81861d94ad54ab689df773318809eed3cbe794b4492dae4"
D, H, K, HEAD, FF, L = 1024, 16, 8, 128, 3072, 28
RANK, SCALE = 8, 2.0
DIMS = dict(d=D, h=H, k=K, head=HEAD, ff=FF, layers=L, output=WIDTH, cap=90)
MASK = np.full((6, WIDTH), -1e5, np.float32)
for slot, (offset, size) in enumerate(zip(OFFSETS, LENGTHS)):
    MASK[slot, offset:offset+size] = 0


def lexicon(directory):
    if sha(directory / "tokenizer.json") != TOKENIZER_SHA:
        raise ValueError("Unexpected Qwen tokenizer")
    tok = tokenizer(directory)
    words = vocabulary()
    ids = {w: encode(tok, " " + w) for w in words}
    pieces = sorted({t for seq in ids.values() for t in seq})
    # 0 pad, 1 unknown, 2 start answer, 3..42 previous choices
    reserved = [" ", " ?", " :"] + [" " + s for s in string.ascii_letters[:WIDTH]]
    prefix = [encode(tok, s) for s in reserved]
    if any(len(row) != 1 for row in prefix):
        raise ValueError("Each reserved item must have one token")
    remap = {n: i + len(prefix) for i, n in enumerate(pieces)}
    return {s: [remap[t] for t in ts] for s, ts in ids.items()}, [a[0] for a in prefix] + pieces


def sample(seed, count, ids, cap):
    r = random.Random(seed)
    xs = np.zeros((count, cap+6), np.int32)
    starts = np.empty(count, np.int32)
    ys = np.empty((count, 6), np.int32)
    digest = hashlib.sha256()
    for i in range(count):
        while True:
            text, labels = generate(r)
            tokens = [t for word in tokenize(text) for t in (ids[word] if r.random() > .009 else [1])]
            if len(tokens) <= cap:
                break
        ys[i] = np.add(labels, OFFSETS)
        seq = tokens + [2] + [3 + int(o) for o in ys[i, :-1]]
        digest.update((text + "\n").encode())
        xs[i, :len(seq)] = seq
        starts[i] = len(tokens)
    return (mx.array(xs), mx.array(starts), mx.array(ys)), digest.hexdigest()


def base(directory, embedding):
    source = directory / "model.safetensors"
    if sha(source) != QWEN_SHA:
        raise ValueError("Expected the original Qwen3-0.6B safetensors checkpoint")
    weights = mx.load(str(source))

    def get(name):
        return weights["model." + name + ".weight"]

    blocks = []
    for i in range(L):
        names = {
            "norm": "input_layernorm",
            "qnorm": "self_attn.q_norm",
            "knorm": "self_attn.k_norm",
            "post": "post_attention_layernorm",
            "q": "self_attn.q_proj",
            "k": "self_attn.k_proj",
            "v": "self_attn.v_proj",
            "out": "self_attn.o_proj",
            "up": "mlp.up_proj",
            "gate": "mlp.gate_proj",
            "down": "mlp.down_proj",
        }
        blocks.append({k: get(f"layers.{i}.{w}") for k, w in names.items()})
    model = (get("embed_tokens")[mx.array(embedding)], blocks, get("norm"))
    mx.eval(model)
    return model


def init():
    params = {"readout": mx.random.normal((WIDTH,D)) * .001}
    for i in range(L):
        for name, channels in [("q", H), ("v", K)]:
            key = f"layers.{i}.{name}"
            params[key+".a"] = mx.random.normal((RANK,D)) * D**-.5
            params[key+".b"] = mx.zeros((channels*HEAD, RANK))
    return params


def run(weights, params, ids, start):
    words, blocks, last = weights
    b, t = ids.shape
    x = words[ids]

    def norm(a, w):
        return mx.fast.rms_norm(a, w, eps=1e-6)

    def rope(a):
        return mx.fast.rope(a, HEAD, traditional=False, base=1e6, scale=1., offset=0)

    def heads(a, number):
        return a.reshape(b, t, number, HEAD).transpose(0, 2, 1, 3)

    for i, w in enumerate(blocks):
        s = norm(x, w["norm"])

        def tuned(name):
            path = f"layers.{i}.{name}"
            a, c = params[path+".a"].astype(s.dtype), params[path+".b"].astype(s.dtype)
            return s @ w[name].T + (SCALE * (s @ a.T)) @ c.T

        q = rope(norm(heads(tuned("q"), H), w["qnorm"]))
        k = rope(norm(heads(s @ w["k"].T, K), w["knorm"]))
        v = heads(tuned("v"), K)
        y = mx.fast.scaled_dot_product_attention(q, k, v, scale=HEAD**-.5, mask="causal")
        x = x + y.transpose(0,2,1,3).reshape(b,t,H*HEAD) @ w["out"].T
        s = norm(x, w["post"])
        x = x + (nn.silu(s @ w["gate"].T) * (s @ w["up"].T)) @ w["down"].T
    positions = start[:, None] + mx.arange(6)[None, :]
    z = x[mx.arange(b)[:, None], positions]
    return norm(z, last).astype(mx.float32) @ params["readout"].T


def merge(directory, adapter, destination):
    from pack import pack
    cfg = json.loads((adapter / "config.json").read_text())
    ids, embedding = lexicon(directory)
    if ids != cfg["pieces"] or embedding != cfg["embedding"]:
        raise ValueError("Vocabulary mismatch")
    words, blocks, last = base(directory, embedding)
    params = mx.load(str(adapter / "best.safetensors"))
    full = {"words.weight": words, "last.weight": last, "readout.weight": params["readout"]}
    for i, block in enumerate(blocks):
        for name, w in block.items():
            path = f"layers.{i}.{name}"
            if name in ("q", "v"):
                w = w.astype(mx.float32) + SCALE * (params[path+".b"] @ params[path+".a"])
            full[path+".weight"] = w
    import tempfile
    destination.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as work:
        folder = Path(work)
        mx.save_safetensors(str(folder / "best.safetensors"), full)
        for f in ["config.json","best.json"]:
            (folder/f).write_bytes((adapter/f).read_bytes())
        pack(folder, destination)
    info = json.loads((destination / "ledger.json").read_text())
    info.update(kind="Qwen3-0.6B-Ledger", base=QWEN_SHA, adapter=sha(adapter/"best.safetensors"), pieces=ids)
    (destination / "ledger.json").write_text(json.dumps(info, ensure_ascii=False, indent=2)+"\n")


def train(args):
    mx.random.seed(args.seed)
    ids, embedding = lexicon(args.base)
    weights = base(args.base, embedding)
    params = init()
    mask = mx.array(MASK)
    print("Device", mx.default_device(), "Trainable", sum(w.size for w in params.values()),
          "Frozen",sum(w.size for _, w in tree_flatten(weights)), flush=True)
    warm = min(90, max(2, args.steps//12))
    rates = optim.join_schedules([
        optim.linear_schedule(1e-5, args.rate, warm),
        optim.cosine_decay(args.rate, max(2, args.steps-warm), end=args.rate*.12)
    ], [warm])
    opt = optim.AdamW(learning_rate=rates, weight_decay=.01)
    opt.init(params)

    def objective(p, x, starts, targets):
        logits = run(weights, p, x, starts) + mask[None]
        losses = nn.losses.cross_entropy(logits, targets)
        weights_per_token = mx.where((targets[:, :1] == 0) & (mx.arange(6)[None, :] != 0), 0., 1.)
        w = weights_per_token * mx.array([2.,1.,1.,1.,1.,1.])
        return (w * losses).sum()/w.sum()

    grad = mx.value_and_grad(objective)
    state = [params, opt.state]

    def update(x, starts, targets):
        value, g = grad(params, x, starts, targets)
        g, norm = optim.clip_grad_norm(g, 1.)
        params.update(opt.apply_gradients(g, params))
        return value, norm

    step = mx.compile(update, inputs=state, outputs=state)
    cfg = dict(**DIMS, vocab=len(embedding), base=QWEN_SHA, tokenizer=TOKENIZER_SHA,
               words=vocabulary(), pieces=ids, embedding=embedding, rank=RANK, scale=SCALE,
               seed=args.seed, batch=args.batch, steps=args.steps, rate=args.rate, history=[])
    valid, _ = sample(args.seed+1000, args.valid, ids, 40)
    data, digest = sample(args.seed+1, args.steps*args.batch, ids, args.cap)
    cfg["trainingSha256"] = digest
    cfg["trainCap"] = args.cap
    mx.eval(state, data, valid)
    start = time.perf_counter()
    best = -1
    for i in range(args.steps):
        batch = slice(i*args.batch, (i+1)*args.batch)
        loss, norm = step(*(a[batch] for a in data))
        mx.eval(state, loss, norm)
        if i < 3 or (i+1) % 25 == 0:
            print(i+1, round(float(loss.item()), 4), round(float(norm.item()), 4),
                  round(time.perf_counter() - start, 2), "s", mx.get_peak_memory(), flush=True)
        if not np.isfinite(loss.item()):
            raise ValueError("Unstable gradients")
        if (i+1) % args.report and i+1 != args.steps:
            continue
        hits = 0
        for offset in range(0, args.valid, args.batch):
            x, first, expected = [v[offset:offset+args.batch] for v in valid]
            correct = []
            for slot in range(6):
                logits = run(weights, params, x, first)[:, slot] + mask[slot]
                guess = mx.argmax(logits, -1).astype(mx.int32)
                correct.append(guess == expected[:, slot])
                x = mx.where(mx.arange(x.shape[1])[None,:] == first[:,None]+1+slot, 3+guess[:,None], x)
                mx.eval(x, correct)
            ok = mx.where(expected[:,0] == 0, correct[0], mx.all(mx.stack(correct, axis=1),axis=1))
            hits += int(mx.sum(ok).item())
        record = dict(step=i+1, valid=hits/args.valid, loss=float(loss.item()),
                      time=round(time.perf_counter()-start,2), peak=mx.get_peak_memory())
        cfg["history"].append(record)
        print(record,flush=True)
        if hits >= best:
            best = hits
            mx.save_safetensors(str(args.out/"best.safetensors"),params)
            (args.out/"best.json").write_text(json.dumps(record, indent=2)+"\n")
        (args.out/"config.json").write_text(json.dumps(cfg,ensure_ascii=False, indent=2)+"\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("base",type=Path)
    parser.add_argument("out",type=Path)
    parser.add_argument("--steps",type=int,default=1250)
    parser.add_argument("--batch",type=int,default=16)
    parser.add_argument("--rate",type=float,default=.00042)
    parser.add_argument("--cap",type=int,default=26)
    parser.add_argument("--valid",type=int,default=128)
    parser.add_argument("--report",type=int,default=125)
    parser.add_argument("--seed",type=int,default=287)
    parser.add_argument("--merge",type=Path)
    args = parser.parse_args()
    if args.merge:
        merge(args.base,args.out,args.merge)
    else:
        args.out.mkdir(exist_ok=True,parents=True)
        train(args)
