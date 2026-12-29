"""Recompute the evidence in all four input reports. Use Python 3, no dependencies."""

from collections import Counter
import hashlib
import sys
import re
import struct
from pathlib import Path
from statistics import median
from cases import cases
from report_contract import strict_json, metadata, check_candidate_map, check_batch, check_calibration

here = Path(__file__).resolve().parent
load = lambda name: strict_json((here / name).read_text(encoding="utf-8"))
quick = "--quick" in sys.argv

if not __debug__:
    raise RuntimeError("Run without -O so validation is enabled")
stage = sys.argv[sys.argv.index("--stage") + 1] if "--stage" in sys.argv else None
if stage and not re.fullmatch(r"series-[a-zA-Z0-9]+", stage):
    raise ValueError("Invalid run ID")


def report_for(file):
    if stage:
        return load("../../.tmp/atlas/" + stage + "/" + file)
    if quick:
        return load("../../.tmp/atlas/" + file.replace("atlas", "quick"))
    return load("../../results/" + file)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def stream(fixtures):
    return b"".join(
        bytes(f["a"]) + bytes(f["b"]) + struct.pack("<120d", *f["results"]) for f in fixtures
    )


primary = report_for("atlas.json")
artifact = primary["artifacts"]
for key, path in (
    ("source", "generated/suite.vey"),
    ("inputs", "generated/fixtures.json"),
    ("compiler", "history/before.zip"),
):
    assert artifact[key] == digest((here / path).read_bytes())
files = [
    "generated/tasks.json",
    "generated/fixtures.json",
    "generated/suite.vey",
    "generated/suite.ts",
    "generated/suite.cpp",
    "generated/suite.rs",
    "generated/suite.go",
    "cases.py",
    "generate.py",
    "python_time.py",
    "inputs.mjs",
    "wasm-run.mjs",
    "run.mjs",
    "timed.mjs",
    "native-run.c",
    "native-go.txt",
    "native-glue.mjs",
    "c-flags.mjs",
    "build.mjs",
    "changes.mjs",
    "baseline.mjs",
    "current.mjs",
    "../../compiler/browser.mjs",
    "../../compiler/veyrac.wasm",
    "../../web/benchmarks/standings.mjs",
]
assert artifact["files"] == {p: digest((here / p).read_bytes()) for p in files}
assert artifact["backend"]["implementation"] == "Veyra"
assert artifact["backend"]["compiler"] == artifact["files"]["../../compiler/veyrac.wasm"]
fixtures = load("generated/fixtures.json")
tasks = load("generated/tasks.json")
assert artifact["controls"] == digest(stream(fixtures))
assert [f["seed"] for f in fixtures] == [20261223, 0, -1, 341098]
assert len(tasks) == len(cases) == len(primary["rows"]) == 120
for f in fixtures:
    a, b = f["a"], f["b"]
    assert len(a) == len(b) == 4096
    assert len(f["results"]) == 120
    x, y = [v / 256 for v in a], [v / 256 for v in b]
    for i, (_, _, reference) in enumerate(cases):
        assert tasks[i]["id"] == primary["rows"][i]["id"] == reference.__name__
        args = (
            (x, y, [0.0] * 4096, [0.0] * 4096)
            if reference.__code__.co_varnames[0] == "x"
            else (a, b, [0] * 4096, [0] * 4096)
        )
        answer = reference(*args)
        assert answer == f["results"][i], (reference.__name__, answer, f["results"][i])
    # Independent 3x3 neighbourhood reconstruction using row boundaries.
    expected = 0
    for top in range(62):
        for left in range(62):
            nine = [
                a[row * 64 + col] for row in range(top, top + 3) for col in range(left, left + 3)
            ]
            expected += max(nine) - min(nine)
    assert f["results"][[t["id"] for t in tasks].index("morph")] == expected
assert [f["results"][53] for f in fixtures if f["seed"] == 341098] == [788732]


total = 0
for label, seed, filename in [
    ("sample", 341098, "atlas.json"),
    ("repeat", 20261223, "atlas-repeat.json"),
    ("ramp", 0, "atlas-ramp.json"),
    ("flat", -1, "atlas-flat.json"),
]:
    report = report_for(filename)
    metadata(report, quick)
    rows = report["rows"]
    rounds = report["rounds"]
    for field in (
        "tools",
        "artifacts",
        "options",
        "order",
        "cpu",
        "os",
        "ms",
        "rounds",
        "wasmBytes",
        "common",
        "rustflags",
    ):
        assert primary[field] == report[field]
    assert report["unit"] == "ns"
    assert report["timedInput"] == label and report["timedSeed"] == seed
    order = sorted(fixtures, key=lambda f: f["seed"] == seed)
    assert report["checked"] == [f["seed"] for f in order]
    assert report["supplied"] == digest(stream(order))
    assert report["order"]["groups"] == [
        ["Veyra", "Rust", "C++", "Go", "TypeScript", "Previous"],
        ["Veyra", "Rust", "C++", "Previous"],
    ]
    assert report["options"]["rust"]["web"] == report["rustflags"] + [
        "--target",
        "wasm32-unknown-unknown",
        "-Ctarget-feature=+simd128",
    ]
    assert report["options"]["rust"]["native"] == report["rustflags"] + ["-Ctarget-cpu=native"]
    assert "-Copt-level=3" in report["rustflags"]
    for task, row in zip(tasks, rows, strict=True):
        assert all(row[k] == v for k, v in task.items() if k != "code")
    assert len(rows) == len(tasks) == len(cases) == 120
    assert len(set(row["id"] for row in rows)) == 120
    assert list(Counter(t["group"] for t in rows).values()) == [10] * 12
    assert rounds == (5 if quick else 21)
    assert report["seeds"] == [f["seed"] for f in fixtures]

    assert len(fixtures) == 4
    samples = 0
    for platform, group in zip(["web", "native"], report["order"]["groups"], strict=True):
        positions = [Counter(dict.fromkeys(range(len(group)), 0)) for row in rows]
        prior = {}
        for r in range(rounds):
            order = [(47 * j + 17 * r) % len(rows) for j in range(len(rows))]
            assert len(set(order)) == len(rows)
            for i in order:
                n = len(group)
                sequence = [(i + r + (j if r % 2 else -j)) % n for j in range(n)]
                assert set(sequence) == set(range(n))
                positions[i][sequence[0]] += 1
                if r % 2:
                    assert prior[i][::-1] == sequence
                else:
                    prior[i] = sequence
        assert all(
            len(p) == len(group) and max(p.values()) - min(p.values()) <= 1 for p in positions
        )
        outcomes = Counter()
        ratios = []
        for row in rows:
            rec = row[platform]
            check_candidate_map(rec)
            impl = dict(rec["results"], Previous=rec["previous"])
            assert set(impl) == set(group + (["Python"] if platform == "web" else ["Go"]))
            for name, result in impl.items():
                check_batch(name, result, rounds)
                check_calibration(result, rounds, quick)
                if not result["sufficient"] and not quick:
                    raise ValueError(f"{label} {platform} {row['id']} {name} has a sub-millisecond median batch. Keep the staged reports for diagnosis.")
                raw = result["raw"]
                assert result["median"] == median(raw)
                assert result["lo"] == sorted(raw)[int(rounds * 0.05)]
                assert result["hi"] == sorted(raw)[int(rounds * 0.95)]
                samples += len(raw)
            rust, veyra = impl["Rust"], impl["Veyra"]
            ratio = rust["median"] / veyra["median"]
            assert rec["ratio"] == ratio
            paired = median(v / w for v, w in zip(rust["raw"], veyra["raw"], strict=True))
            assert type(rec["pairedMedian"]) in (int, float) and rec["pairedMedian"] == paired
            ratios.append(ratio)
            state, bootstrap, changes = 421, [], []
            for iteration in range(800):
                indices = []
                for _ in range(rounds):
                    state = (state * 1664525 + 1013904223) % 2**32
                    indices.append(state * rounds // 2**32)
                lhs = median(rust["raw"][i] for i in indices)
                rhs = median(veyra["raw"][i] for i in indices)
                bootstrap.append(lhs / rhs)
                changes.append(median(impl["Previous"]["raw"][i] for i in indices) / rhs)
            changes.sort()
            assert rec["previous"]["ratio"] == impl["Previous"]["median"] / veyra["median"]
            assert rec["previous"]["ci"] == [changes[20], changes[-21]]
            bootstrap.sort()
            low, high = bootstrap[20], bootstrap[-21]
            assert [low, high] == rec["ci"]
            outcomes["Veyra" if low > 1 else "Rust" if high < 1 else "unclear"] += 1
        print(label, platform, f"{median(ratios):.3f}x", dict(outcomes))
    assert samples == 120 * 12 * rounds
    total += samples
print("Verified", total, "measurements across four runs and 480 reference outputs")
