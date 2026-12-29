"""Cross-input descriptive statistics after running bench/atlas/verify.py."""
from argparse import ArgumentParser
import csv
from hashlib import sha256
import json
from pathlib import Path
from statistics import median, geometric_mean
import sys

LAB = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(LAB / "bench/atlas"))
from report_contract import strict_json, metadata, check_candidate_map, check_batch, check_calibration

ORDER = ("sample", "repeat", "ramp", "flat")
TITLES = ["Random A", "Random B", "Ramps", "Constant"]
GROUPS = {"web": "WebAssembly", "native": "Native"}


def load_reports(folder):
    reports = []
    hashes = {}
    for key in ORDER:
        name = "atlas" + ("" if key == "sample" else "-" + key) + ".json"
        data = (folder / name).read_bytes()
        hashes[name] = sha256(data).hexdigest()
        report = strict_json(data.decode("utf8"))
        metadata(report)
        if report["timedInput"] != key or len(report["rows"]) != 120:
            raise ValueError("Wrong suite or ordering")
        if reports and report["artifacts"] != reports[0]["artifacts"]:
            raise ValueError("Different artifact sets")
        reports.append(report)
    return reports, hashes


def inspect_row(name, entries, labels):
    ratios = []
    directions = []
    deltas = []
    lower = []
    upper = []
    paired = []
    fastest = []
    prior = []
    for entry in entries:
        check_candidate_map(entry)
        group = entry["results"]
        rust, veyra = group["Rust"], group["Veyra"]
        numerator = median(rust["raw"])
        denominator = median(veyra["raw"])
        ratio = numerator / denominator
        if entry["ratio"] != ratio:
            raise ValueError("Wrong reported ratio for " + name)
        ratios.append(ratio)
        paired.append(median(r / v for r, v in zip(rust["raw"], veyra["raw"], strict=True)))
        deltas.append(denominator - numerator)
        lo, hi = entry["ci"]
        lower.append(lo)
        upper.append(hi)
        directions.append("V" if lo > 1 else "R" if hi < 1 else "?")
        best = min(v["median"] for v in group.values())
        leaders = [k for k, v in group.items() if v["median"] == best]
        fastest.append(leaders[0] if len(leaders) == 1 else "tie")
        prior.append(entry["previous"]["ratio"])
    return {
        "id": name, "ratio": ratios, "intervalLow": lower, "intervalHigh": upper,
        "direction": "".join(directions), "mean": geometric_mean(ratios),
        "twoRandom": geometric_mean(ratios[:2]), "withoutConstant": geometric_mean(ratios[:3]),
        "differenceNs": deltas, "pairedMedians": paired,
        "previous": prior, "lowestMedian": fastest, "labels": labels,
    }


def classify(rows):
    def count(condition):
        return sum(bool(condition(row)) for row in rows)

    return {
        "meanAboveOne": count(lambda r: r["mean"] > 1),
        "meanBelowOne": count(lambda r: r["mean"] < 1),
        "ratioAboveOneOnAllFour": count(lambda r: min(r["ratio"]) > 1),
        "lowerBoundAboveOneOnAllFour": count(lambda r: r["direction"] == "VVVV"),
        "upperBoundBelowOneOnAllFour": count(lambda r: r["direction"] == "RRRR"),
        "lowerBoundAboveOneCells": sum(r["direction"].count("V") for r in rows),
        "upperBoundBelowOneCells": sum(r["direction"].count("R") for r in rows),
        "inconclusiveCells": sum(r["direction"].count("?") for r in rows),
        "reversals": [r["id"] for r in rows if "R" in r["direction"] and "V" in r["direction"]],
        "aboveOneOnlyWithConstant": [r["id"] for r in rows
                                   if r["mean"] > 1 and r["withoutConstant"] < 1],
        "hiddenLossOnBothRandomInputs": [r["id"] for r in rows
                                       if r["mean"] > 1 and max(r["ratio"][:2]) < 1],
        "belowOneWithoutAnyDecisiveRustCell": [r["id"] for r in rows
                                               if r["mean"] < 1 and "R" not in r["direction"]],
        "ratioOfMediansVsMedianOfRatiosChangesSide": sum(
            (v - 1) * (w - 1) < 0 for r in rows for v, w in zip(r["ratio"], r["pairedMedians"])),
        "inputCounts": [
            {
                "input": key,
                "medianRatio": median(r["ratio"][i] for r in rows),
                "aboveOne": count(lambda r: r["ratio"][i] > 1),
                "belowOne": count(lambda r: r["ratio"][i] < 1),
                "clearVeyra": count(lambda r: r["direction"][i] == "V"),
                "clearRust": count(lambda r: r["direction"][i] == "R"),
                "unresolved": count(lambda r: r["direction"][i] == "?"),
                "lowestRecordedMedian": count(lambda r: r["lowestMedian"][i] == "Veyra"),
            }
            for i, key in enumerate(ORDER)
        ],
    }


def write_csv(path, groups):
    with path.open("w", encoding="utf-8", newline="") as output:
        writer = csv.writer(output, lineterminator="\n")
        series = ("ratio", "intervalLow", "intervalHigh", "differenceNs", "pairedMedians", "previous", "lowestMedian")
        writer.writerow(["case", "target", "mean", "twoRandom", "withoutConstant", "direction", "labels"] +
                        [key + "_" + item for key in series for item in ORDER])
        for target, rows in groups.items():
            for row in rows:
                writer.writerow([row["id"], target, row["mean"], row["twoRandom"],
                                 row["withoutConstant"], row["direction"], " ".join(row["labels"])] +
                                [v for key in series for v in row[key]])


def batch_sizes(reports):
    totals = {}
    for sample in reports:
        for target in GROUPS:
            for task in sample["rows"]:
                cell = task[target]
                for method, stats in dict(cell["results"], Previous=cell["previous"]).items():
                    check_batch(method, stats, sample["rounds"])
                    check_calibration(stats, sample["rounds"])
                    duration = median(stats["elapsedNs"]) / 1e6
                    totals.setdefault(target + "/" + method, []).append(duration)
    return {key: {"count": len(v), "minMs": min(v), "medianMs": median(v), "maxMs": max(v),
                 "under1ms": sum(t < 1.0 for t in v)} for key, v in totals.items()}


def short_batches(path, reports):
    # Keep diagnostics for the full input, including a rejected staged run.
    with path.open("w", encoding="utf-8", newline="") as output:
        writer = csv.writer(output, lineterminator="\n")
        writer.writerow(["input", "target", "task", "engine", "medianNs", "batch",
                         "batchMs", "minBatchMs", "maxBatchMs", "nsRaw", "rustOverVeyra", "ciLo", "ciHi"])
        for sample in reports:
            for target in GROUPS:
                for task in sample["rows"]:
                    row = task[target]
                    for name, stats in dict(row["results"], Previous=row["previous"]).items():
                        batch = stats["batch"]
                        typical = median(stats["elapsedNs"]) / 1e6
                        if typical < 1:
                            raw = stats["raw"]
                            writer.writerow([sample["timedInput"], target, task["id"], name,
                                             stats["median"], batch, typical, min(stats["elapsedNs"]) / 1e6,
                                             max(stats["elapsedNs"]) / 1e6, " ".join(str(t) for t in raw),
                                             row["ratio"], *row["ci"]])


def display(x):
    return f"{x:.6f}" if abs(x - 1) < 0.001 else f"{x:.3f}"


def write_tables(path, groups):
    lines = [
        "# Where Rust took less time",
        "",
        "These tables contain every case whose four-input geometric mean is below one or"
        " whose Rust interval ends below one for at least one input. Each cell divides"
        " the Rust median by the Veyra median. Values below one favour Rust.",
        "",
        "The four letters follow the same input order as the columns. R means the upper"
        " interval endpoint is below one, V means the lower endpoint is above one and"
        " ? means the interval includes one. These are individual, unadjusted intervals."
        " There is no interval for the four-input geometric mean.",
        "",
        "The time column is the largest observed Veyra-minus-Rust median difference in"
        " nanoseconds among the four inputs. This is a descriptive maximum selected"
        " after seeing the results. The complete CSV includes every interval, difference"
        " and static optimization label for all 120 tasks.",
    ]
    for target, rows in groups.items():
        lines.extend(["", "## " + GROUPS[target], "",
                      "| Case | " + " | ".join(TITLES) + " | Mean | Intervals | Largest gap (ns) |",
                      "|---|---:|---:|---:|---:|---:|---|---:|"])
        selected = [r for r in rows if r["mean"] < 1 or "R" in r["direction"]]
        for r in sorted(selected, key=lambda s: (-s["direction"].count("R"), s["mean"])):
            cells = [r["id"], *map(display, r["ratio"]), display(r["mean"]),
                   r["direction"], f'{max(r["differenceNs"]):.1f}']
            lines.append("| " + " | ".join(cells) + " |")
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--reports", type=Path, default=LAB / "results")
    parser.add_argument("--checked", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    options = parser.parse_args()
    reports, hashes = load_reports(options.reports)
    check = strict_json(options.checked.read_text(encoding="utf-8"))
    identity = check["identity"]
    artifacts = reports[0]["artifacts"]
    if check["artifacts"]["reports"] != hashes or check["failures"]:
        raise ValueError("Verify the current build and all four input reports first")
    if (identity["compiler"] != artifacts["backend"]["compiler"]
            or identity["wasm"] != artifacts["wasm"]["after"]
            or identity["native"] != artifacts["native"]["after"]):
        raise ValueError("Compiler, WebAssembly or native source digest mismatch")
    buckets = {t: [] for t in GROUPS}
    for i, labels in enumerate(identity["records"]):
        name = labels["id"]
        entries = [r["rows"][i] for r in reports]
        if any(e["id"] != name for e in entries):
            raise ValueError("Label attached to wrong program")
        for t in GROUPS:
            tags = sorted({v["kind"] for v in labels[t]})
            buckets[t].append(inspect_row(name, [entry[t] for entry in entries], tags))
    if any(len(rows) != 120 for rows in buckets.values()):
        raise ValueError("Incomplete task coverage")
    summary = {k: classify(v) for k, v in buckets.items()}
    for key, r in summary.items():
        print(key, r["meanAboveOne"], r["ratioAboveOneOnAllFour"], r["lowerBoundAboveOneOnAllFour"])
    options.out.mkdir(parents=True, exist_ok=True)
    short_batches(options.out / "short-batches.csv", reports)
    write_csv(options.out / "cross-input.csv", buckets)
    write_tables(options.out / "RUST-LOSSES.md", buckets)
    summary.update(reports=hashes, medianBatchDurations=batch_sizes(reports))
    (options.out / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
