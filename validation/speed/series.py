"""Recheck both accepted workload series and preserve complete rejected groups."""
import json
from pathlib import Path
import sys

sys.dont_write_bytecode = True
from quality import inspect

HERE = Path(__file__).resolve().parent
LABS = HERE.parents[1]
REVISION = json.loads((LABS / 'language.lock.json').read_bytes())['revision']


def group(label, paths, size, accepted):
    files = sorted(paths)
    if len(files) != size:
        raise ValueError(f'{label} has {len(files)} files, expected {size}')
    results = []
    for path in files:
        record = json.loads(path.read_bytes())
        revision = record.get('revision') or record['compiler']['revision']
        if revision != REVISION or len(record['tasks']) != (12 if size == 2 else 16):
            raise ValueError(f'Unexpected series identity in {path.name}')
        results.append(inspect(path))
    if all(results) != accepted:
        raise ValueError(f'Unexpected dispersion for {label}')


if __name__ == '__main__':
    attempts = HERE / 'contention'
    series = LABS / 'bench/independent'
    current = json.loads((series / 'series.json').read_bytes())[-1]['id']
    for key in sorted({f.stem.rsplit('-', 1)[0] for f in attempts.glob('heldout-*.json')}):
        group(key, attempts.glob(key + '-*.json'), 2, False)
    for directory in sorted(attempts.glob('timing-*')):
        group(directory.name, directory.glob('*.json'), 6, False)
    group('twelve', [LABS / 'results' / file for file in ('heldout.json', 'heldout-node25.json')], 2, True)
    group('sixteen', (series / 'series' / current).glob('[0-9]*.json'), 6, True)
    print('Complete groups match the recorded decisions.')
