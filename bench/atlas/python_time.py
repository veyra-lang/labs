from cases import cases
import sys
import time
import json
import math

rounds, ms = int(sys.argv[1]), float(sys.argv[2])
ns = round(ms * 1_000_000)
fixtures = json.load(open("generated/fixtures.json"))
seed = int(sys.argv[3])
fixtures.sort(key=lambda f: f["seed"] == seed)
if fixtures[-1]["seed"] != seed:
    raise ValueError("Missing input")
for fixture in fixtures:
    for i, (_, _, fn) in enumerate(cases):
        a, b = fixture["a"], fixture["b"]
        numeric = fn.__code__.co_varnames[0] != "a"
        args = (
            ([v / 256 for v in a], [v / 256 for v in b], [0.0] * 4096, [0.0] * 4096)
            if numeric
            else (a, b, [0] * 4096, [0] * 4096)
        )
        if fn(*args) != fixture["results"][i]:
            raise ValueError(f"Fixture {fixture['seed']} failed in {fn.__name__}")
raw = fixtures[-1]
a, b = raw["a"], raw["b"]
args_i = (a, b, [0] * 4096, [0] * 4096)
args_d = ([v / 256 for v in a], [v / 256 for v in b], [0.0] * 4096, [0.0] * 4096)
for i, (_, _, fn) in enumerate(cases):
    args = args_i if fn.__code__.co_varnames[0] == "a" else args_d

    def measure(n):
        begin = time.perf_counter_ns()
        for _ in range(n):
            result = fn(*args)
        dt = time.perf_counter_ns() - begin
        if result != raw["results"][i]:
            raise ValueError(f"Task {i} changed during measurement")
        return dt

    n = 1
    log = []
    for attempt in range(8):
        probes = [measure(n) for _ in range(3)]
        log.extend([n, *probes])
        dt = sorted(probes)[1]
        if attempt == 7 or ((dt * 100 >= 85 * ns or n == 500000) and
                            (dt * 100 <= 135 * ns or n == 1)):
            break
        dt = max(dt, 1)
        n = min(500000, n * 64, max(1, (n * ns + dt // 2) // dt))
    print(i, "Python", n, len(log) // 4, *log, *[measure(n) for _ in range(rounds)], sep="\t")
