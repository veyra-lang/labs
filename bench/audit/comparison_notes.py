"""Derive the comparison narrative from the actual four runs, including all losses."""
from collections import Counter


def comparison_notes(evidence, refs, paths, code, machine, files):
    def link(task, lang):
        spec = refs[task][lang]
        return f"[{lang} {spec['start']}–{spec['end']}](../../{spec['source']}#L{spec['start']}-L{spec['end']})"

    def times(row):
        return f"{row['veyraNs'] / 1000:.3f} / {row['rustNs'] / 1000:.3f}"

    def verdicts(rows):
        return ''.join({'Veyra': 'V', 'Rust': 'R', 'Unclear': '?'}[r['verdict']] for r in rows)

    def interval(row):
        return f"{row['ratio']:.3f}× [{row['lower']:.3f}, {row['upper']:.3f}]"

    current = code['current']
    assert current['compiler'] == evidence['compiler']
    assert current['source'] == evidence['source']
    first = evidence['selection']
    story = evidence['story']
    wins = Counter(story[k]['byTarget']['web'][0]['verdict'] for k in first)
    n = sum(story[k]['byTarget']['web'][0]['earlierLower'] > 1 for k in first)
    tests = evidence['totals']
    intro = [
        '# How the compiler changed across four inputs',
        '',
        f"Veyra {current['version']} and Rust were timed on 120 algorithms for each of four inputs. "
        f"Across the 480 WebAssembly comparisons Veyra had a clear advantage in {tests['web']['allCells'][0]} "
        f"and Rust in {tests['web']['allCells'][2]}. In native code those counts were "
        f"{tests['native']['allCells'][0]} and {tests['native']['allCells'][2]}. "
        "Intervals crossing one remain unresolved.",
        '',
        '[All 960 comparisons](cells.csv) · [Task definitions](../../bench/audit/ATLAS-INSPECTION.md) · '
        '[All cases favouring Rust](../atlas-review/RUST-LOSSES.md) · [Independent checks](../atlas-review/README.md)',
        '',
        '## The full experiment',
        '',
        'Each ratio divides the Rust median by the Veyra median. Above one favours Veyra. '
        'A lead requires the full paired 95% bootstrap interval to lie on the corresponding side of one. '
        'Intervals are individual and have no correction for multiple comparisons. '
        'The web measurements ran on V8 in Node. Native measurements include the public call adapter.',
        '',
        '| Input | Target | Veyra faster | Unclear | Rust faster | Median ratio |',
        '| --- | --- | ---: | ---: | ---: | ---: |',
    ]
    for lane, label in [('web','WebAssembly'),('native','Native')]:
        for name, file, seed in files:
            item = evidence['summaries'][lane][name]
            a, b, c = item['outcomes']
            assert a+b+c == 120
            intro.append(f"| [{name}](../{file}) | {label} | {a} | {b} | {c} | {item['median']:.3f}× |")
    intro += [
        '',
        f"The direction of the median of paired ratios differs from the ratio of medians in {tests['web']['flips']} "
        f"web and {tests['native']['flips']} native cells. The [raw table](cells.csv) flags these cases individually.",
        '',
        '## Where the earlier compiler lost the most',
        '',
        "Select the twelve lowest WebAssembly ratios from the [frozen preview](../../bench/atlas/history/measurements.json). "
        f"On Random A in the current run, {wins['Veyra']} of these favour Veyra, {wins['Rust']} favour Rust "
        f"and {wins['Unclear']} are unresolved. The same-run comparison against the preview gives {n} clear gains.",
        '',
        'Each time pair is Veyra / Rust in microseconds on Random A. Preview gain compares the old and current '
        'Veyra modules in the same timing run. A number above one means the current module was faster. '
        'The interval letters read in input order A, B, Ramps, Constant. V indicates Veyra, R indicates Rust and ? is unresolved.',
        '',
        '| Task and source | Archived µs | Current µs | Rust / Veyra and interval | Preview gain | Wasm | Native |',
        '| --- | ---: | ---: | ---: | ---: | :---: | :---: |',
    ]
    for key in first:
        record = story[key]
        web, native = (record['byTarget'][target] for target in ('web','native'))
        current_row = web[0]
        title = current_row['title'].replace('|','&#124;')
        intro.append(f"| {title} <br>{link(key,'Veyra')} · {link(key,'Rust')} | {times(record['archive'])} | "
                     f"{times(current_row)} | {interval(current_row)} | {current_row['earlierRatio']:.2f}× | "
                     f"{verdicts(web)} | {verdicts(native)} |")
    collision = story['impulses']['byTarget']['native']
    intro += [
        '',
        '## Why input choice matters',
        '',
        f"The collision test checks {paths['A']['impulses']['tested']:,} pairs. On Random A, "
        f"{paths['A']['impulses']['active']:,} receive an impulse. On Ramps, "
        f"{paths['Ramps']['impulses']['active']:,} do. The native Rust / Veyra ratio is "
        f"{interval(collision[0])} on Random A and {interval(collision[2])} on Ramps. "
        "The [work counts](paths.json) follow the same input order as the timing reports.",
        '',
        'The [loss table](../atlas-review/RUST-LOSSES.md) includes every case with an interval favouring Rust '
        'or a four-input geometric mean below one. It gives the largest observed time gap for each case. '
        'The [cross-input file](../atlas-review/cross-input.csv) also preserves inconclusive results.',
        '',
        '## What the code comparison shows',
        '',
        f"The [release check](release.json) recompiles identical input with {code['old']['version']} and {current['version']}. "
        f"Of 120 Wasm function bodies, {len(code['changedBodies'])} differ. It also checks each compiler's emitted "
        "C against the copy used for that measurement. Native library digests changed even for the comparator builds, "
        "so a digest difference cannot establish a speed change.",
        '',
        "The [0.2.1 verification archive](../../bench/atlas/history/version-0.2.1/README.md) contains the original "
        "report comparing 0.2.0 with 0.2.1. Those two releases had identical standard Wasm sections on these tasks. "
        "The older preview used for the same-run timing column predates both releases.",
        '',
        'The following [ARM64 listings](machine.json) count static instructions within seven selected symbols, '
        'including untaken branches. Each hash covers the mnemonic sequence. Register choices, memory layouts, '
        'iteration counts, cache behaviour and instruction latencies can still differ.',
        '',
        '| Function | Preview | Veyra | Rust | Same Veyra and Rust mnemonic sequence |',
        '| --- | ---: | ---: | ---: | --- |',
    ]
    for key, values in machine['functions'].items():
        a, b, c = (values[tag] for tag in ('before','veyra','rust'))
        same = 'Yes' if b['sequenceDigest'] == c['sequenceDigest'] else 'No'
        intro.append(f"| {key} | {a['listedInstructions']} | {b['listedInstructions']} | "
                     f"{c['listedInstructions']} | {same} |")
    intro += [
        '',
        '## Recheck the comparison',
        '',
        'From the Labs checkout, use the recorded data and both self-contained archives.',
        '',
        '~~~sh',
        'python3 -B bench/atlas/verify.py',
        'node bench/atlas/changes.mjs --check',
        'python3 -B bench/audit/verify_history.py',
        'python3 -B bench/audit/compare_releases.py',
        'node bench/audit/compare-releases.mjs',
        'python3 -B bench/audit/verify_record.py',
        'python3 -B bench/audit/comparisons.py',
        '~~~',
        '',
        'Static inspection additionally requires the exact trusted macOS binaries of the recorded build.',
        '',
        '~~~sh',
        'for entry in before veyra rust; do',
        '  otool -tvV ".tmp/atlas/$entry.dylib" > ".tmp/atlas/$entry-arm64.s"',
        'done',
        'python3 -B bench/audit/disassembly.py',
        '~~~',
        '',
        'The [reproduction guide](../../bench/audit/ATLAS-CHECKS.md) covers full-memory comparisons, '
        'independent reference calculations and deliberate input changes.',
    ]
    return '\n'.join(intro)+'\n'
