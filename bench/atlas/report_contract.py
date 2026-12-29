"""Structural checks for the current Atlas report format. No execution or timing."""

from datetime import datetime
import json
import math
from statistics import median
import re


def require(condition, message):
    if not condition:
        raise ValueError(message)


def strict_json(text):
    """The ordinary decoder silently keeps only the last copy of a key."""
    def object_pairs(items):
        result = {}
        for key, value in items:
            require(key not in result, f"Duplicate field {key}")
            result[key] = value
        return result

    def reject_constant(text):
        raise ValueError("Non-finite JSON constant " + text)

    def number(token):
        value = float(token)
        require(math.isfinite(value), "Non-finite JSON number")
        return value

    return json.loads(text, object_pairs_hook=object_pairs, parse_constant=reject_constant,
                      parse_float=number)


def positive(value):
    return type(value) in (float, int) and math.isfinite(value) and value > 0


def digest(value):
    return isinstance(value, str) and re.fullmatch(r"[a-f0-9]{64}", value) is not None


def metadata(report, quick=False):
    """Check declared settings against the protocol, not just against each other."""
    require(report.get('protocol') == 'atlas/2', 'Use the archived verifier for earlier protocols')
    require(report.get('calibration') == {
        "targetNs": 640000 if quick else 7000000, "floorNs": 80000 if quick else 1000000,
        "probes": 3, "attempts": 8, "maximum": 500000, "growth": 64,
        "lowPercent": 85, "highPercent": 135,
        "clocks": {"web":"performance.now","native":"CLOCK_MONOTONIC",
                   "Go":"time.Since","Python":"perf_counter_ns"}
    }, "Wrong calibration settings")
    rounds = report["rounds"]
    require(type(rounds) is int and rounds == (5 if quick else 21), "Wrong round count")
    require(report["ms"] == (0.64 if quick else 7), "Wrong calibration target")
    require(report["unit"] == "ns", "Wrong measurement unit")
    require(type(report["timedSeed"]) is int, "Invalid timed seed")
    require(report["when"].endswith("Z"), "Missing UTC timestamp")
    datetime.fromisoformat(report["when"][:-1] + "+00:00")
    require(report["os"].split()[1] and report["cpu"].strip(), "Missing host identification")
    tools = report["tools"]
    for name in ("veyra", "rust", "zig", "cc", "cxx", "go", "python", "node", "v8"):
        require(isinstance(tools.get(name), str) and tools[name].strip(), f"Missing tool {name}")
    cpu = "-mcpu=native" if report["os"].split()[1] == "arm64" else "-march=native"
    require(report["common"] == [
        "-O3", "-ffp-contract=off", "-fno-math-errno", "-fPIC", cpu
    ], "Unexpected native C arguments")
    require(report["rustflags"] == [
        "--edition=2021", "-Copt-level=3", "-Ccodegen-units=1", "-Clto=fat",
        "-Cpanic=abort", "-Cstrip=symbols", "--crate-type=cdylib",
    ], "Unexpected Rust arguments")
    order = report["order"]
    require(order["task"] == "(47*position + 17*round) % 120", "Wrong task order")
    require(order["first"] == "(task + round) % group.length", "Wrong first candidate")
    require(order["step"] == "Descending on zero-based even rounds, ascending on odd rounds",
            "Wrong rotation direction")
    require(order["separate"] == ["CPython", "native Go"], "Wrong separate timings")
    sizes = report["wasmBytes"]
    require(set(sizes) == {"veyra", "cpp", "rust", "go"}, "Missing module size")
    require(all(type(n) is int and n > 0 for n in sizes.values()), "Invalid module length")
    artifact = report["artifacts"]
    for key in ("source", "inputs", "compiler", "controls", "driver", "goDriver"):
        require(digest(artifact[key]), f"Invalid {key} digest")
    for group, names in [
        ("wasm", ("before", "after", "rust", "cpp", "go")),
        ("native", ("before", "after")),
        ("glue", ("before", "after")),
        ("libraries", ("before", "veyra", "rust", "cpp")),
    ]:
        require(set(artifact[group]) == set(names), f"Invalid {group} identities")
        require(all(digest(v) for v in artifact[group].values()), f"Invalid {group} digests")
    require(digest(artifact["backend"]["source"]), "Missing compiler source digest")


def check_candidate_map(row):
    # The old compiler is an extra control. Do not silently overwrite it
    # when reconstructing a rotation or count it as another language.
    require("Previous" not in row["results"], "Reference compiler duplicated in ranking")
    require(positive(row["ratio"]), "Invalid Rust ratio")
    for pair in (row, row["previous"]):
        interval = pair["ci"]
        require(positive(pair["ratio"]), "Invalid ratio")
        require(isinstance(interval, list) and len(interval) == 2 and
                all(positive(n) for n in interval) and interval[0] <= interval[1],
                "Invalid paired interval")


def check_batch(name, record, rounds):
    batch = record["batch"]
    require(type(batch) is int and batch >= 1, "Invalid integer batch for " + name)
    require(batch <= 500000, "Batch exceeds the driver limit")
    raw = record["raw"]
    require(isinstance(raw, list) and len(raw) == rounds, "Wrong number of observations")
    require(all(positive(n) and round(n, 3) == n for n in raw), "Invalid recorded observation")
    require(all(positive(record[key]) for key in ("median", "lo", "hi")),
            "Invalid timing summary")


def check_calibration(record, rounds, quick=False):
    """Independently reconstruct the counts, stopping point and stored per-call times."""
    target = 640000 if quick else 7000000
    probes = record["probes"]
    require(isinstance(probes, list) and 1 <= len(probes) <= 8, "Invalid probe count")
    n = 1
    for attempt, probe in enumerate(probes):
        require(isinstance(probe, list) and len(probe) == 4 and
                all(type(v) is int and 0 <= v < 2**53 for v in probe), "Expected four integer readings")
        require(probe[0] == n, "Unexpected probe size")
        duration = sorted(probe[1:])[1]
        stop = (attempt == 7 or
                ((n == 500000 or duration * 100 >= 85 * target) and
                 (n == 1 or duration * 100 <= 135 * target)))
        require(stop == (attempt + 1 == len(probes)), "Calibration stopped at the wrong attempt")
        if not stop:
            dt = max(1, duration)
            n = min(500000, n * 64, max(1, (n * target + dt // 2) // dt))
    require(record["batch"] == n, "Measured batch differs from final probe")
    observed = record["elapsedNs"]
    require(isinstance(observed, list) and len(observed) == rounds and
            all(type(value) is int and value > 0 and value * 1000 + n // 2 < 2**53
                for value in observed), "Invalid elapsed times")
    require(record["raw"] == [((v * 1000 + n // 2) // n) / 1000 for v in observed],
            "Per-call values differ from batch measurements")
    floor = 80000 if quick else 1000000
    require(record["sufficient"] is (median(observed) >= floor), "Invalid duration qualification")
