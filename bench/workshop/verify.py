"""Verify Workshop raw pairs and the earlier formula-engine experiment offline."""
import argparse
from hashlib import sha256
import json
from math import isclose, isfinite
from pathlib import Path
from statistics import median
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[2]
HISTORY = ROOT / 'bench/workshop/history/sheet'
KIT = ('sheet', 'series', 'graph', 'vectors', 'text', 'join', 'diff', 'atlas', 'rig', 'profile')
INDEXES = {'sheet', 'series', 'vectors', 'text', 'rig'}
SERIES = '4c1d02234b26c7b969727a95d4086cd7f22e56454909e573f0c34dadacf95ae0'
BEFORE = '084aa953bfee9a00c62efcac765b32b646d2b76ce74fb1c912278d0998987a61'


def check(condition, message):
    if not condition:
        raise ValueError(message)


def digest(data):
    return sha256(data).hexdigest()


def samples(data, rounds, where):
    values = data['raw']
    check(len(values) == rounds and all(isfinite(x) and x > 0 for x in values), where)
    check(data['median'] == median(values), where + ' median')


def compare(data, cases):
    check(data['unit'] == 'microseconds' and data['rounds'] == 21, 'Protocol')
    check(tuple(data['cases']) == tuple(cases) and data['seed'] == 17935, 'Workloads')
    check(data['goalMs'] == 12, 'Calibration')
    count = 0
    for name in cases:
        row = data['cases'][name]
        check(row['operation'] and row['baseline'] and row['check'], name)
        check(row['bytes'] > 0 and row['bytes'] % 65536 == 0, name + ' memory')
        check(('build' in row) == (name in INDEXES), name + ' build')
        for mode in ('time', 'build') if name in INDEXES else ('time',):
            pair = row[mode]
            batch = pair['batch']
            check(1 <= batch <= 16384 and batch & (batch-1) == 0, name + ' count')
            for side in ('veyra', 'typescript'):
                samples(pair[side], 21, name + '/' + mode + '/' + side)
            expected = pair['typescript']['median'] / pair['veyra']['median']
            check(isclose(expected, pair['ratio'], rel_tol=1e-14), name + ' ratio')
            count += 42
    return count


def current():
    path = ROOT / 'results/workshop.json'
    data = json.loads(path.read_bytes())
    version = json.loads((ROOT / 'package.json').read_bytes())['version']
    check(data['version'] == version, 'Rebuild with the current version.')
    inputs = {'bench/workshop/run.mjs', 'bench/workshop/reference.ts', 'tools/kernels.mjs',
              'src/index.mjs', 'compiler/veyrac.wasm', 'packages/tools/index.mjs',
              'packages/tools/runtime.mjs'}
    for name in KIT:
        inputs.update({'packages/tools/kernels/' + name + '.vey',
                       'packages/tools/' + name + '.mjs', 'packages/tools/gen/' + name + '.mjs'})
    check(set(data['files']) == inputs, 'Missing implementation files')
    for file in sorted(inputs):
        check(digest((ROOT / file).read_bytes()) == data['files'][file], 'Recheck ' + file)
    print('Workshop', compare(data, KIT), 'batches over', len(inputs), 'implementation files')


def history():
    saved = (HISTORY / 'before.json').read_bytes()
    check(digest(saved) == BEFORE, 'Historical report changed')
    compare(json.loads(saved), KIT)
    path = HISTORY / 'series.zip'
    check(digest(path.read_bytes()) == SERIES, 'Historical archive changed')
    tested = {}
    total = 0
    with ZipFile(path) as archive:
        check(archive.testzip() is None, 'Invalid archive')
        names = archive.namelist()
        check(len(names) == len(set(names)), 'Duplicate files')

        def load(name):
            return json.loads(archive.read(name))

        evidence = load('review/evidence.json')
        check(len(evidence['series']) == 2, 'Expected both controls')
        check(sum(item['cases'] for item in evidence['correctness']) == 2952, 'Missing graph')
        check(sum(item['steps'] for item in evidence['correctness']) == 73800, 'Missing edit')
        expected = {item['id'] for item in load('sealed.json')['cases']}
        expected.update({'spread', 'spreadPermutation'})
        check(len(expected) == 17, 'Unexpected test set')
        control = None
        for index, prefix in enumerate(('series-a/', 'series-b/')):
            meta = load(prefix + 'summary.json')
            check(meta['index'] == index and meta['profile'] == 'normal', prefix)
            check(meta['suite'] == 'heldout', 'Wrong input series')
            if index:
                check(control == meta['hashes'], 'Different implementations')
            control = meta['hashes']
            for file, value in control.items():
                check(digest(archive.read(file)) == value, file)
            series = evidence['series'][index]
            check(set(series['scenarios']) == expected, prefix + ' profiles')
            cases = [row['name'] for row in meta['calls']]
            check(len(cases) == len(set(cases)), 'Repeated case')
            check(set(cases) == expected | {'official-base', 'official-candidate'}, 'Missing case')
            for row in meta['calls']:
                name = row['name']
                raw = archive.read(prefix + name + '.json')
                check(digest(raw) == row['digest'], prefix + name)
                case = json.loads(raw)
                if name.startswith('official-'):
                    total += compare(case, ['sheet'])
                    continue
                identity = [case[key] for key in ('leaves', 'edits', 'inputDigest',
                                                   'rootsDigest', 'finalDigest', 'linearBytes')]
                check(case['id'] == name and tested.setdefault(name, identity) == identity, name)
                check(case['linearBytes']['base'] == case['linearBytes']['candidate'], name)
                for mode, step in case['stages'].items():
                    key = prefix + name + '/' + mode
                    actors = [record['name'] for record in step['stats']]
                    check(len(actors) == len(set(actors)), key)
                    check({'base','candidate'} <= set(actors), key)
                    order = step['positions']
                    n = step['rounds']
                    setup = mode in ('copy', 'build')
                    expected_rounds = (13 if setup else 21) if name == 'workshop' else (7 if setup else 13)
                    check(n == len(order) == expected_rounds, key + ' rounds')
                    for j, permutation in enumerate(order):
                        check(sorted(permutation) == sorted(actors), key + ' order')
                        if j & 1:
                            check(permutation == order[j-1][::-1], key + ' reversal')
                    note = series['scenarios'][name]['stages'][mode]
                    for stat in step['stats']:
                        samples(stat, n, key)
                        check(note['medians'][stat['name']] == stat['median'], key)
                        total += n
                    for actor, metric in note['paired'].items():
                        ratio = note['medians'][actor] / note['medians']['candidate']
                        check(isclose(ratio, metric['ratio'], rel_tol=1e-14), key + ' ratio')
    print('Tree history', len(tested), 'cases in each series and', total, 'batches')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--history-only', action='store_true')
    args = parser.parse_args()
    history()
    if not args.history_only:
        current()
