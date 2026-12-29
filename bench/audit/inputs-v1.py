"""Reproduce the four control inputs and reference answers, without invoking a compiler."""
import hashlib
import json
import math
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "atlas"))
from cases import cases

SIZE = 4096
SEEDS = dict(fresh=470131, continuous=773761, plateaus=514229, edges=886739)


def encode(value):
    return json.dumps(value, allow_nan=False, separators=(",", ":")).encode()


def runs(value, rng):
    sequence = []
    while len(sequence) < SIZE:
        sequence += [value()] * rng.randint(3, 97)
    return sequence[:SIZE]


def vectors(kind, seed):
    rng = random.Random(seed)
    if kind in ("fresh", "continuous"):
        a, b = [[rng.randrange(256) for _ in range(SIZE)] for _ in range(2)]
        if kind == "fresh":
            x, y = [[w / 256 for w in ar] for ar in (a, b)]
        else:
            x, y = [[rng.random() for _ in range(SIZE)] for _ in range(2)]
    elif kind == "plateaus":
        a, b = [runs(lambda: rng.randrange(1, 256), rng) for _ in range(2)]
        x, y = [runs(lambda: 0.01 + 0.98 * rng.random(), rng) for _ in range(2)]
    elif kind == "edges":
        choices = [0, 1, 2, 63, 64, 127, 128, 191, 254, 255]
        a, b = [[rng.choice(choices) for _ in range(SIZE)] for _ in range(2)]
        x = [0.5 + 0.45 * math.sin(j * 0.03125) for j in range(SIZE)]
        y = [0.5 + 0.42 * math.cos(j * 0.09375 + 0.25) for j in range(SIZE)]
    else:
        raise ValueError(kind)
    return a, b, x, y


def control(kind, seed):
    source = vectors(kind, seed)
    before = encode(source)
    a, b, x, y = source
    answers = []
    for _, _, fn in cases:
        if fn.__code__.co_varnames[0] == "a":
            answer = fn(a, b, [0] * SIZE, [0] * SIZE)
        else:
            answer = fn(x, y, [0.0] * SIZE, [0.0] * SIZE)
        if not math.isfinite(answer) or (type(answer) is int and not -(1 << 31) <= answer < (1 << 31)):
            raise ValueError((fn.__name__, answer))
        answers.append(answer)
    if len(answers) != 120 or before != encode(source):
        raise ValueError("Reference program or input mismatch")
    return dict(id=kind, seed=seed, a=a, b=b, x=x, y=y, results=answers)


def main():
    raw = encode([control(kind, seed) for kind, seed in SEEDS.items()])
    digest = hashlib.sha256(raw).hexdigest()
    print("Generated v1 input SHA-256", digest)
    if len(sys.argv) > 1:
        with Path(sys.argv[1]).open("xb") as output:
            output.write(raw)
    if digest != "b9a2e938164e11bcd1a6ead7cfead7cea7600a60a455e4e288bc639606ef1c5f":
        raise ValueError("Different input or answer bits. Check the source, Python version and libm.")


if __name__ == "__main__":
    main()
