"""Inspect scheduling noise before accepting a timing group, without inspecting winners."""
from argparse import ArgumentParser
from pathlib import Path
from statistics import median, quantiles
import json
import math

def inspect(path):
    data = json.loads(path.read_bytes())
    ratios = []
    for task in data['tasks']:
        for values in task['samples'].values():
            if len(values) != data['rounds'] or not all(math.isfinite(t) and t > 0 for t in values):
                raise ValueError('Missing or invalid samples')
            lo, _, hi = quantiles(values, n=4, method='inclusive')
            ratios.append(hi / lo)
    noisy = sum(r > 1.5 for r in ratios)
    clean = noisy * 10 <= len(ratios) and max(ratios) <= 2.5
    print(path.name, 'series',len(ratios),'above 1.5',noisy,'median',round(median(ratios),3),
          'peak',round(max(ratios),3),'ordinary' if clean else 'contended')
    return clean

if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('files',nargs='+',type=Path)
    args = parser.parse_args()
    ok = [inspect(path) for path in args.files]
    raise SystemExit(0 if all(ok) else 1)
