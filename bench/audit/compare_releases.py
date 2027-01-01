"""Compare the accepted 0.2.1 run with 0.4.0 on the same Atlas inputs.

Historical code equality between 0.2.0 and 0.2.1 is independently checked by
verify_history.py. These runs have the same task suite, but new output code.
"""
from hashlib import sha256
from pathlib import Path
import json
from verify_history import AFTER, HASHES, ROOT, verified_archive

if not __debug__:
    raise RuntimeError('Run without -O')


def compare():
    first = None
    with verified_archive(AFTER) as archive:
        for file in ('atlas', 'atlas-repeat', 'atlas-ramp', 'atlas-flat'):
            path = 'results/' + file + '.json'
            prior = json.loads(archive.read(path))
            current = json.loads((ROOT / path).read_bytes())
            before, after = prior['artifacts'], current['artifacts']
            if first is None:
                first = (before, after)
            assert first == (before, after)
            for key in ('protocol', 'calibration', 'options', 'rounds', 'common', 'order',
                        'seeds', 'cpu', 'timedInput', 'timedSeed', 'rustflags', 'ms', 'unit'):
                assert prior[key] == current[key], (file, key)
            assert prior['when'] < current['when']
            assert prior['tools']['veyra'] == '0.2.1' and current['tools']['veyra'] == '0.4.0'
            # Python was run separately. Preserve the actual version from each run.
            for key in prior['tools'].keys() | current['tools'].keys():
                if key not in ('python', 'veyra'):
                    assert prior['tools'][key] == current['tools'][key], key
            assert len(prior['rows']) == len(current['rows']) == 120
            assert [r['id'] for r in prior['rows']] == [r['id'] for r in current['rows']]
        for key in before.keys() | after.keys():
            if key not in ('wasm', 'native', 'backend', 'libraries', 'files'):
                assert before[key] == after[key], key
        assert before['libraries'].keys() == after['libraries'].keys()
        for target in ('wasm', 'native'):
            assert {**before[target], 'after': after[target]['after']} == after[target], target
        names = ('compiler/veyrac.wasm', 'compiler/browser.mjs')
        changed = set('../../' + name for name in names)
        assert {key for key in before['files'].keys() | after['files'].keys()
                if before['files'][key] != after['files'][key]} == changed
        dest = ROOT / '.tmp/compare-releases'
        dest.mkdir(parents=True, exist_ok=True)
        for name in names:
            old = archive.read(name)
            assert sha256(old).hexdigest() == before['files']['../../' + name]
            assert sha256((ROOT / name).read_bytes()).hexdigest() == after['files']['../../' + name]
            if name.endswith('.wasm'):
                assert sha256(old).hexdigest() == before['backend']['compiler']
                assert sha256((ROOT / name).read_bytes()).hexdigest() == after['backend']['compiler']
            (dest / Path(name).name).write_bytes(old)
        (dest / 'prior.json').write_text(json.dumps({
            'old': before, 'current': after, 'archive': HASHES[AFTER],
            'python': [prior['tools']['python'], current['tools']['python']],
        }))
    print('Matched tasks, input pairs, flags, calibration, comparator Wasm binaries and controls.')


if __name__ == '__main__':
    compare()
