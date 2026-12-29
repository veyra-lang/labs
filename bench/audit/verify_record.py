"""Verify the stored Atlas review without running supplied binaries."""
from hashlib import sha256
from pathlib import Path
import math
import struct
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
LAB = HERE.parents[1]
RESULTS = LAB / "results/atlas-review"
sys.path.insert(0, str(LAB / "bench/atlas"))
from report_contract import strict_json


def read(name):
    return strict_json((RESULTS / name).read_text(encoding="utf-8"))


def check(ok, label):
    if not ok:
        raise ValueError("Check " + label)


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def validate_numeric(compiler):
    numeric = read("numeric.json")
    strict = read("numeric-strict.json")
    check(numeric["compiler"] == compiler and numeric["contract"]["strict"] is False,
          "numeric compiler and contract")
    check(not numeric["requiredDifferences"] and
          numeric["result"] == "numeric-pass-with-nan-bit-differences", "numeric evidence")
    check(strict["result"] == "failure" and strict["contract"]["strict"] is True,
          "strict numeric failure")
    check(strict["requiredDifferences"] == numeric["summary"]["nanOperand"] == 5496,
          "arithmetic NaN encodings")
    fields = ("finiteBits", "zeroSign", "infinity", "nanClass", "copyBits", "otherBytes", "trap", "result")
    counts = numeric["summary"]
    check(all(counts[k] == 0 for k in fields) and counts["comparedBytes"] == 19549280,
          "numeric disagreements by kind")
    for key, count in counts.items():
        check(count == sum(row[key] for row in numeric["byComparison"].values()), "total " + key)
    # Strict mode must have compared the exact same bytes and saved the same examples.
    for key in ("result", "requiredDifferences"):
        strict[key] = numeric[key]
    strict["contract"]["strict"] = False
    check(numeric == strict, "numeric and all-bits observations differ")


def differences(record):
    check(record["byteExact"] is False, "preserve negative control")
    found = {}
    for row in record["differences"]:
        channel, index, function, mode = row["description"].split()
        key = (int(index), function, mode)
        check(channel == "native" and key not in found, "location of byte differences")
        check(row["changes"] == row["nanEncodings"] > 0 and "firstOther" not in row,
              "byte differences outside NaN encoding")
        check(len(row["examples"]) == min(4, row["changes"]), "negative witnesses")
        for example in row["examples"]:
            expected = bytes.fromhex(example["expectedLE"])
            actual = bytes.fromhex(example["actualLE"])
            kind = {"values": "<d", "samples": "<f"}[example["field"]]
            check(expected != actual and example["bothNan"] is True and
                  all(math.isnan(struct.unpack(kind, word)[0]) for word in (expected, actual)),
                  "negative witness is not two different NaN words")
        found[key] = {k: v for k, v in row.items() if k != "description"}
    return found


def validate_optimizer(compiler, seed):
    record = read(f"optimizer-{seed}.json")
    check(record["compiler"] == compiler and record["seed"] == seed, "optimizer test identity")
    check(record["generator"] == digest(HERE / "programs.mjs") and
          record["runner"] == digest(HERE / "run.mjs"), "optimizer test sources")
    modes = record["modes"]
    check(len(record["shapes"]) == 6 and len(set(modes)) == len(modes) == 12,
          "six geometries and twelve modes")
    traps = 0
    for i, shape in enumerate(record["shapes"]):
        check(shape["index"] == i and len(shape["functions"]) == 18, "function coverage")
        check([x["mode"] for x in shape["inputs"]] == modes, "complete input list")
        traps += sum(len(f["traps"]) for f in shape["functions"].values())
    check(record["checks"] == {"native": 1296, "wasm": 2592, "traps": traps}, "optimizer checks")
    found = differences(record)
    check(found and all(key[2] in ("special", "payload") for key in found),
          "keep the canonical NaN control separate")
    # These are two frozen releases of the same experiment. Compare the entire
    # workload, flags and every failure, including the raw before/after bits.
    before = read(f"input-history/0.2.0-{seed}.json")
    check(before["compiler"] != compiler, "independent compiler revisions")
    check(dict(before, compiler=compiler) == record, "cross-release matched-input replay")
    # Reconstruct each early report using the actual per-shape input digest.
    # This rejects a changed failure count even if the labels still look right.
    for version, parent in (("0.2.0", before), ("0.2.1", record)):
        pilot = read(f"input-history/{version}-pilot-{seed}.json")
        check(pilot["compiler"] == parent["compiler"] and pilot["seed"] == seed and
              len(pilot["shapes"]) == 6 and pilot["modes"] == modes[:-1], "pilot identity")
        check(pilot["checks"] == {"native": 1188, "wasm": 2376, "traps": traps}, "pilot counts")
        restored = {}
        for i, (shape, first) in enumerate(zip(parent["shapes"], pilot["shapes"])):
            check(dict(first, inputs=shape["inputs"]) == shape, "pilot shape and optimizer labels")
            check([x["mode"] for x in first["inputs"]] == pilot["modes"], "pilot modes")
            for sample in first["inputs"]:
                mode = sample["mode"]
                options = (mode, "canonical") if mode == "special" else (mode,)
                selected = [x["mode"] for x in shape["inputs"]
                            if x["mode"] in options and dict(x, mode=mode) == sample]
                check(len(selected) == 1, "unique input reconstruction")
                for name in shape["functions"]:
                    key = (i, name, selected[0])
                    if key in found:
                        restored[i, name, mode] = found[key]
        check(restored == differences(pilot), "reconstructed pilot NaN encodings")


def main():
    compiler = digest(LAB / "compiler/veyrac.wasm")
    proof = read("correctness.json")
    check(proof["scope"] == "measured-build" and not proof["failures"], "completed binary run")
    check(len(proof["inputs"]) == 16, "additional inputs")
    identity = proof["identity"]
    check(identity["compiler"] == compiler, "compiler identity")
    check(identity["wasmBodyCount"] == 120 and len(identity["records"]) == 120, "function count")
    for key in ("permutedCodeEqual", "wasmCodeEqual", "nativeTextEqual"):
        check(identity[key] is True, key)
    check(identity["labelDifferences"] == [] and identity["literalHits"] == [], "identifier audit")
    for name, old in proof["scripts"].items():
        folder = LAB / "bench/atlas" if name in ("verify.py", "report_contract.py") else HERE
        check(digest(folder / name) == old, "audit source " + name)
    for name, expected in read("inputs.json").items():
        path = RESULTS / "tools.json" if name == ".tmp/atlas/tools.json" else LAB / name
        check(path.resolve().is_relative_to(LAB), "input path")
        check(digest(path) == expected, "measurement source " + name)
    calls = [row for target in ("web", "native") for row in proof[target].values()]
    counts = [sum(row[key] for row in calls) for key in ("calls", "arrays", "guardChecks")]
    check(counts == [57456, 459648, 51072], "observation counts")
    check(proof["nativeGo"]["fixtureOutputs"] == 1440, "native Go answers")
    with tempfile.TemporaryDirectory() as work:
        subprocess.run([sys.executable, "-B", str(HERE / "atlas_readout.py"),
                        "--checked", str(RESULTS / "correctness.json"), "--out", work], check=True)
        for file in ("RUST-LOSSES.md", "summary.json", "cross-input.csv", "short-batches.csv"):
            check((Path(work) / file).read_bytes() == (RESULTS / file).read_bytes(), file)
    check(read("application.json")["compiler"] == compiler, "application sample")
    validate_numeric(compiler)
    for seed in (1579204061, 20948194):
        validate_optimizer(compiler, seed)
    print("Verified the cross-input tables, source hashes and negative results.")


if __name__ == "__main__":
    main()
