"""Untimed, offline Atlas cross-check. Load only a trusted local Atlas build."""
from argparse import ArgumentParser
from base64 import b64encode, b64decode
import ctypes
import hashlib
import json
import math
from pathlib import Path
import shutil
import struct
import subprocess
import sys
import tempfile
from random import Random
import zlib

from atlas_inputs import DEFAULT_SEED, WIDTH, input_pairs
from atlas_oracles import answers
from atlas_fraction import fractional_pairs

HERE = Path(__file__).resolve().parent
LAB = HERE.parents[1]
ATLAS = LAB / "bench/atlas"
GENERATED = ATLAS / "generated"
COLUMNS = "abrtxyzw"
STORAGE = {"r": -1_000_003, "t": 1_000_033, "z": -640.125, "w": 347.0625}
STRIDES = {"r": -3, "t": 5, "z": -0.125, "w": 0.0625}
TOLERANCE = 1e-8
sys.path.insert(0, str(ATLAS))
from cases import cases
from report_contract import strict_json


def published_inputs(seed):
    if seed == -1:
        return [0] * WIDTH, [255] * WIDTH
    if seed == 0:
        up = [i % 256 for i in range(WIDTH)]
        return up, [255 - value for value in up]
    rng = Random(seed)
    return [rng.randrange(256) for _ in range(WIDTH)], [rng.randrange(256) for _ in range(WIDTH)]


def require(condition, message):
    if not condition:
        raise ValueError(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def read_json(path):
    return strict_json(path.read_text(encoding="utf-8"))


def encode(data):
    return b64encode(zlib.compress(data, level=1)).decode("ascii")


def decode(data):
    return zlib.decompress(b64decode(data, validate=True))


def packed(name, values):
    return struct.pack("<4096" + ("i" if name in "abrt" else "d"), *values)


def as_double(value):
    return struct.pack("<d", value)


def near(value, expected, real):
    allowance = TOLERANCE * max(1.0, abs(expected)) if real else 0
    return math.isfinite(value) and abs(value - expected) <= allowance


class CheckedColumn:
    """Catch negative Python indices, input mutation and reads of stale scratch."""

    def __init__(self, values, scratch=False):
        self.values = values
        self.written = bytearray(WIDTH) if scratch else None

    def __getitem__(self, index):
        if not 0 <= index < WIDTH:
            raise IndexError(index)
        if self.written is not None and not self.written[index]:
            raise ValueError(f"Scratch index {index} read before assignment")
        return self.values[index]

    def __setitem__(self, index, value):
        if self.written is None:
            raise ValueError("Reference mutated a read-only input")
        if not 0 <= index < WIDTH:
            raise IndexError(index)
        self.written[index] = 1
        self.values[index] = value


def generated_sources(work):
    # The generator writes both generated/ and ../../.tmp/atlas. Place both
    # inside an isolated temporary tree, including during source-only checks.
    folder = work / "fresh/bench/atlas"
    folder.mkdir(parents=True)
    for name in ("cases.py", "generate.py"):
        shutil.copyfile(ATLAS / name, folder / name)
    subprocess.run(
        [sys.executable, "-B", "generate.py"],
        cwd=folder, stdout=subprocess.PIPE, check=True,
    )
    files = ("suite.vey", "suite.cpp", "suite.rs", "suite.go", "suite.ts",
             "fixtures.json", "tasks.json")
    result = {}
    for name in files:
        data = (folder / "generated" / name).read_bytes()
        require(data == (GENERATED / name).read_bytes(), f"Stale generated file {name}")
        result[name] = sha(data)
    return result


def all_pairs(seed):
    fresh = list(input_pairs(seed))
    fixed = read_json(GENERATED / "fixtures.json")
    require(len(fresh) == 8 and len(fixed) == 4, "Expected eight new and four public pairs")
    seen = set()
    for name, a, b in fresh:
        require(len(a) == len(b) == WIDTH, f"Wrong input size for {name}")
        require(sha(a + b) not in seen, "Duplicate holdout")
        seen.add(sha(a + b))
        yield name, a, b, None
    for fixture in fixed:
        a, b, *_ = published_inputs(fixture["seed"])
        require(a == fixture["a"] and b == fixture["b"], "Published generator mismatch")
        a, b = bytes(a), bytes(b)
        require(sha(a + b) not in seen, "A new input repeats a published fixture")
        seen.add(sha(a + b))
        yield "public-" + str(fixture["seed"]), a, b, fixture["results"]


def fixture(tasks, name, a, b, published, columns=None):
    inputs = dict(a=a, b=b, x=[p / 256 for p in a], y=[p / 256 for p in b])
    if columns is not None:
        inputs["x"], inputs["y"] = columns
        require(all(0 <= v < 1 for values in columns for v in values), "Invalid fractional value")
    poison = {
        key: [base + i * STRIDES[key] for i in range(WIDTH)]
        for key, base in STORAGE.items()
    }
    start = {k: encode(packed(k, col)) for k, col in {**inputs, **poison}.items()}
    reference_inputs = {k: CheckedColumn(values) for k, values in inputs.items()}
    secondary = answers(a, b) if columns is None else None
    require(secondary is None or list(secondary) == [r["id"] for r in tasks], "Independent coverage mismatch")
    rows = []
    drift = {}
    for i, (task, (group, title, function)) in enumerate(zip(tasks, cases, strict=True)):
        key = task["id"]
        identity = (function.__name__, group, title)
        require(identity == (key, task["group"], task["title"]), f"Case mismatch at {i}")
        # A few algorithms consume doubles and return an integer.
        floating_input = function.__code__.co_varnames[0] == "x"
        if columns is not None and not floating_input:
            rows.append(None)
            continue
        first, second = "xy" if floating_input else "ab"
        scratch = {k: CheckedColumn(poison[k].copy(), True) for k in ("zw" if floating_input else "rt")}
        try:
            expected = function(reference_inputs[first], reference_inputs[second], *scratch.values())
        except Exception as error:
            raise ValueError(f"Reference failed in {name}/{key}") from error
        real = task["kind"] == "double"
        require(math.isfinite(expected), f"Invalid result for {key}")
        if not real:
            require(type(expected) is int and -2**31 <= expected < 2**31, f"{key} exceeds i32")
        if published is not None:
            require(as_double(expected) == as_double(published[i]), f"Published answer mismatch for {key}")
        # Different algebra is allowed to round differently from the sequential program.
        if secondary is not None:
            other = secondary[key]
            require(near(other, expected, real), f"Second calculation failed on {name}/{key}: {other} vs {expected}")
            if as_double(expected) != as_double(other):
                drift[key] = abs(expected - other)
        changed = {}
        for k, column in scratch.items():
            if any(column.written):
                changed[k] = encode(packed(k, column.values))
        rows.append({"expected": expected, "scratch": changed})
    result = {
        "id": name,
        "public": published is not None,
        "scope": "byte-grid" if columns is None else "fractional-stress",
        "cases": sum(row is not None for row in rows),
        "input": sha(a + b) if columns is None else sha(packed("x", columns[0]) + packed("y", columns[1])),
        "answers": sha(b"".join(as_double(row["expected"]) for row in rows if row is not None)),
        "referenceWrites": sum(bool(r["scratch"]) for r in rows if r is not None),
        "secondaryBitDifferences": len(drift),
        "largestAbsoluteDifference": max(drift.values(), default=0.0),
    }
    return result, {"id": name, "start": start, "rows": rows}


def native_bind(path, tasks):
    lib = ctypes.CDLL(str(path))
    ptr = lib.ptr
    ptr.restype = ctypes.c_void_p
    ptr.argtypes = [ctypes.c_int]
    pointers = {k: ptr(i) for i, k in enumerate(COLUMNS)}
    require(all(pointers.values()) and len(set(pointers.values())) == 8, "Unexpected buffer pointers")
    calls = []
    for i, task in enumerate(tasks):
        fn = getattr(lib, "task" + str(i))
        fn.argtypes = []
        fn.restype = ctypes.c_double if task["kind"] == "double" else ctypes.c_int32
        calls.append(fn)
    return lib, pointers, calls


def clean_stats():
    return dict(calls=0, arrays=0, guardChecks=0, scalarRounding=0, scratchRounding=0,
                maxAbsoluteDelta=0.0, affected=[], failures=[])


def judge_float(stats, tag, observed, wanted, strict, field):
    delta = abs(observed - wanted)
    stats["maxAbsoluteDelta"] = max(stats["maxAbsoluteDelta"], delta)
    stats[field] += 1
    if tag not in stats["affected"]:
        stats["affected"].append(tag)
    # Exact state is required of every Veyra control. The original scalar
    # tolerance covers rounded peer values, never a reversal of zero's sign.
    if strict or not near(observed, wanted, True) or observed == wanted == 0:
        stats["failures"].append(tag + " " + field)


def check_cells(stats, tag, key, actual, wanted, initial, written, strict):
    if actual == wanted:
        return
    if key not in "zw" or not written or len(actual) != len(wanted):
        stats["failures"].append(tag + " " + key)
        return
    for j in range(0, len(actual), 8):
        if actual[j:j + 8] == wanted[j:j + 8]:
            continue
        if wanted[j:j + 8] == initial[j:j + 8]:
            stats["failures"].append(tag + " outside writes")
            break
        judge_float(stats, tag, struct.unpack_from("<d", actual, j)[0],
                    struct.unpack_from("<d", wanted, j)[0], strict, "scratchRounding")


def native_check(tasks, fixtures, path, strict, padding=0):
    lib, pointers, calls = native_bind(path, tasks)
    stats = clean_stats()
    for fixture in fixtures:
        initial = {k: decode(v) for k, v in fixture["start"].items()}
        tails = {k: b"\xa5" * (padding * (4 if k in "abrt" else 8)) for k in COLUMNS}
        for i, row in enumerate(fixture["rows"]):
            if row is None:
                continue
            expected = initial | {k: decode(v) for k, v in row["scratch"].items()}
            tag = fixture["id"] + "/" + tasks[i]["id"]
            for k, data in initial.items():
                ctypes.memmove(pointers[k], data, len(data))
                if padding:
                    ctypes.memmove(pointers[k] + len(data), tails[k], len(tails[k]))
            for repeat in range(2):
                v = calls[i]()
                stats["calls"] += 1
                if as_double(v) != as_double(row["expected"]):
                    if tasks[i]["kind"] == "double":
                        judge_float(stats, tag, v, row["expected"], strict, "scalarRounding")
                    else:
                        stats["failures"].append(tag + " integer")
                for k, wanted in expected.items():
                    data = ctypes.string_at(pointers[k], len(wanted))
                    stats["arrays"] += 1
                    if padding:
                        stats["guardChecks"] += 1
                        if ctypes.string_at(pointers[k] + len(wanted), len(tails[k])) != tails[k]:
                            stats["failures"].append(tag + " guard tail " + k)
                    check_cells(stats, tag, k, data, wanted, initial[k], k in row["scratch"], strict)
    return stats


def verify_build(folder, reports):
    result = {}
    activation = None
    for name in ("atlas.json", "atlas-repeat.json", "atlas-ramp.json", "atlas-flat.json"):
        report = read_json(reports / name)
        artifact = report["artifacts"]
        sizes = {name: (folder / (name + ".wasm")).stat().st_size
                 for name in ("veyra", "rust", "cpp", "go")}
        require(report["wasmBytes"] == sizes, "Wrong recorded module size")
        built = read_json(folder / "tools.json")
        for field in ("tools", "artifacts", "options", "rustflags", "common"):
            require(report[field] == built[field], "Mismatched build metadata: " + field)
        if activation is None:
            activation = artifact
        require(artifact == activation, "Input reports do not share an artifact set")
        result[name] = sha((reports / name).read_bytes())
    extension = ".dylib" if sys.platform == "darwin" else ".so"
    actual = {}
    expected = {
        "veyra.wasm": activation["wasm"]["after"],
        "before.wasm": activation["wasm"]["before"],
        "gobench": activation["goDriver"],
        "nativebench": activation["driver"],
        "data.bin": activation["controls"],
    }
    for key in ("rust", "cpp", "go"):
        expected[key + ".wasm"] = activation["wasm"][key]
    for key in ("veyra", "before", "rust", "cpp"):
        expected[key + extension] = activation["libraries"][key]
    for name, digest in expected.items():
        actual[name] = sha((folder / name).read_bytes())
        require(actual[name] == digest, f"Build does not match reports for {name}")
    return {"reports": result, "binaries": actual}


def native_go(folder, inputs):
    # This binary exposes no pointer ABI. Feed its existing four-fixture
    # correctness loop. Zero requested timing rounds produce no timing columns.
    def raw(f):
        columns = f["start"]
        a = bytes(struct.unpack("<4096i", decode(columns["a"])))
        b = bytes(struct.unpack("<4096i", decode(columns["b"])))
        return a + b + struct.pack("<120d", *(r["expected"] for r in f["rows"]))

    groups = 0
    for i in range(0, len(inputs), 4):
        chunk = b"".join(raw(f) for f in inputs[i:i + 4])
        checked = subprocess.run(
            [str(folder / "gobench"), "0", "0"],
            input=chunk,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            timeout=90,
            check=True,
        )
        lines = checked.stdout.decode("ascii").splitlines()
        require(len(lines) == 120, "Missing native Go task")
        for idx, line in enumerate(lines):
            cells = line.split("\t")
            require(len(cells)==8 and cells[:5]==[str(idx),"Go","1","1","1"] and
                    all(value.isdecimal() for value in cells[5:]), "Unexpected native Go probes")
        groups += 1
    return {"fixtureOutputs": groups * 4 * 120, "groups": groups,
            "timingSamples": 0, "scratchInspected": False}


def native_suite(work, folder, tasks, fixtures, padding):
    suffix = ".dylib" if sys.platform == "darwin" else ".so"
    results = {}
    for key, label in [("veyra", "Veyra"), ("before", "Previous"), ("rust", "Rust"), ("cpp", "C++")]:
        results[label] = native_check(tasks, fixtures, folder / (key + suffix), key in {"veyra", "before"})
    for key in ("Scalar", "Renamed", "Permuted"):
        results[key] = native_check(tasks, fixtures, work / (key + suffix), True)
    results["Padded"] = native_check(tasks, fixtures, work / ("Padded" + suffix), True, padding)
    return results


def validate_counts(report, size):
    failures = list(report["failures"])
    shared = {"Veyra", "Previous", "Rust", "C++", "Scalar", "Renamed", "Permuted", "Padded"}
    for target, expected in (("web", shared | {"Go", "TypeScript"}), ("native", shared)):
        require(set(report[target]) == expected, "Unexpected " + target + " implementations")
        for name, stats in report[target].items():
            if stats["calls"] != size * 2 or stats["arrays"] != size * 2 * 8:
                failures.append(target + "/" + name + " incomplete")
            if stats["guardChecks"] != (size * 2 * 8 if name == "Padded" else 0):
                failures.append(target + "/" + name + " missing guards")
            failures.extend(target + "/" + name + " " + f for f in stats["failures"][:32])
    require(report["nativeGo"] == dict(fixtureOutputs=120 * 12, groups=3, timingSamples=0,
                                       scratchInspected=False), "Unexpected native Go coverage")
    return failures


def run(args, work):
    tasks = read_json(GENERATED / "tasks.json")
    require(len(tasks) == len(cases) == 120, "Expected 120 tasks")
    generated = generated_sources(work)
    fixtures = []
    summary = []
    for name, a, b, published in all_pairs(args.seed):
        details, data = fixture(tasks, name, a, b, published)
        summary.append(details)
        fixtures.append(data)
    regular_count = len(fixtures)
    for name, x, y in fractional_pairs(args.seed):
        details, data = fixture(tasks, name, bytes(WIDTH), bytes(WIDTH), None, (x, y))
        summary.append(details)
        fixtures.append(data)
    require(regular_count == 12 and len(summary) == 16, "Unexpected number of inputs")
    require(len({item["input"] for item in summary}) == 16, "Repeated inputs")
    require(all(item["cases"] == 39 for item in summary[regular_count:]), "Incomplete floating coverage")
    report = {
        "schema": "veyra.atlas.correctness.v2",
        "scope": "reference-only" if args.source_only else "measured-build",
        "seed": args.seed,
        "generated": generated,
        "inputs": summary,
        "cases": [t["id"] for t in tasks],
        "python": sys.version.split()[0],
        "scripts": {p.name: sha(p.read_bytes()) for p in [
            HERE / "check_atlas.py",
            HERE / "atlas_oracles.py",
            HERE / "atlas_fraction.py",
            HERE / "atlas_inputs.py",
            HERE / "atlas_check.mjs",
            HERE / "atlas_identity.mjs",
            HERE / "atlas_coverage.mjs",
            HERE / "atlas_readout.py",
            HERE / "test_atlas.py",
            ATLAS / "verify.py",
            ATLAS / "report_contract.py",
        ]},
    }
    if args.source_only:
        return report
    require(sys.byteorder == "little" and struct.calcsize("P") == 8, "Use a 64-bit little-endian host")
    build, reports = args.artifacts.resolve(), args.reports.resolve()
    evidence = verify_build(build, reports)
    expected = {"seed": args.seed, "fixtures": fixtures}
    (work / "inputs.json").write_text(json.dumps(expected, allow_nan=False), encoding="utf-8")
    subprocess.run(
        [args.node, str(HERE / "atlas_check.mjs"), str(work), str(build), str(reports), args.cc],
        check=True,
    )
    browser = read_json(work / "checked.json")
    require(not report.keys() & browser.keys(), "Overlapping check metadata")
    report.update(browser)
    report["artifacts"] = evidence
    report["native"] = native_suite(work, build, tasks, fixtures, report["identity"]["padding"])
    report["nativeGo"] = native_go(build, fixtures[:regular_count])
    require(verify_build(build, reports) == evidence, "The measured build changed during the check")
    report["failures"] = validate_counts(report, sum(r["cases"] for r in summary))
    return report


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--seed", type=int, default=DEFAULT_SEED)
    parser.add_argument("--artifacts", type=Path, default=LAB / ".tmp/atlas")
    parser.add_argument("--reports", type=Path, default=LAB / "results")
    parser.add_argument("--cc", default="cc")
    parser.add_argument("--node", default="node")
    parser.add_argument("--source-only", action="store_true", help="Reference checks only, no binary claim")
    parser.add_argument("--out", type=Path, help="Write the compact JSON report, including any mismatches")
    args = parser.parse_args()
    require(0 <= args.seed <= 0xffffffff, "Seed must be an unsigned 32-bit integer")
    with tempfile.TemporaryDirectory(prefix="atlas-correctness-") as name:
        report = run(args, Path(name))
    if args.out:
        args.out.write_text(json.dumps(report, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    ordinary = [r for r in report["inputs"] if r["scope"] == "byte-grid"]
    print("Independent calculations", len(ordinary) * 120,
          "including", sum(not r["public"] for r in ordinary) * 120, "fresh inputs")
    print("Additional floating checks", sum(r["cases"] for r in report["inputs"] if r["scope"] != "byte-grid"))
    if args.source_only:
        print("No compiled program was checked")
        return
    for target in ("web", "native"):
        for engine, stats in report[target].items():
            print(target, engine, stats["calls"], "calls", stats["arrays"], "buffers",
                  stats["scalarRounding"], "scalar differences", stats["scratchRounding"],
                  "scratch differences", len(stats["failures"]), "failures")
    print("Native Go", report["nativeGo"]["fixtureOutputs"], "scalar checks only")
    if report["failures"]:
        raise SystemExit("Mismatch: " + ", ".join(report["failures"][:8]))
    print("Verified against the recorded Atlas build")


if __name__ == "__main__":
    main()
