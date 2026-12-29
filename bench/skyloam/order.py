"""Recheck the original flight study, the paired trials and both fixed-quality controls."""
import argparse
import base64
from collections import Counter
import gzip
from hashlib import sha256
import json
import math
from pathlib import Path
import re
import zipfile

from verify import BLOCKS, INPUTS, ROOT, build, check

HERE = Path(__file__).resolve().parent
HISTORY = HERE / 'history'
TABLE = ROOT / 'results' / 'skyloam-order.json'
STAGE = ROOT / '.tmp' / 'skyloam-order'
QUALITY = {'auto': None, 'high': (915, 572), 'low': (715, 447)}
VIEWS = (('aerial', 1440), ('close', 360), ('aerial', 360), ('close', 1440))
TYPES = ('original', 'candidate')


def digest(data):
    return sha256(data).hexdigest()


def controlled_page(page, mode):
    """Freeze only the software pixel and work budgets. Keep simulation and shaders intact."""
    if mode == 'auto':
        return page
    lower = b'{pixels:32e4,work:2400}'
    upper = b'{pixels:82e4,work:3200}'
    pair = lower + b',' + upper
    setting = lower if mode == 'low' else upper
    check(page.count(pair) == 1, 'Expected one budget selector')
    script, = [source for source in re.findall(b'<script>(.*?)</script>', page, re.S)
               if pair in source]
    modified = script.replace(pair, setting + b',' + setting)

    def policy(source):
        return b'sha256-' + base64.b64encode(sha256(source).digest())

    check(page.count(policy(script)) == 1, 'Expected one matching script digest')
    return page.replace(script, modified).replace(policy(script), policy(modified))


def statistics(frames, index=0):
    intervals = sorted(f[index] for f in frames)
    check(intervals and all(0 <= v < 1e6 and math.isfinite(v) for v in intervals),
          'Bad frame intervals')
    count = len(frames)
    total = sum(round(dt * 1000) for dt in intervals)
    sizes = Counter((f[8], f[9]) for f in frames)
    return {
        'frames': count,
        'fps': round(1_000_000 * count / total, 3),
        'p95': intervals[math.ceil(0.95 * count) - 1],
        'p99': intervals[math.ceil(0.99 * count) - 1],
        'max': intervals[-1],
        'over25': sum(v > 25 for v in intervals),
        'over50': sum(v > 50 for v in intervals),
        'pixels': round(sum(w * h * n for (w, h), n in sizes.items()) / count),
        'sizes': {f'{w}x{h}': n for (w, h), n in sorted(sizes.items())},
    }


def analyze(mode, pages, read):
    summary = json.loads(read(mode + '/summary.json'))
    targets = VIEWS if mode == 'auto' else (VIEWS[0], VIEWS[-1])
    check(summary['rounds'] == 2, 'Require both orders')
    check(summary['pages'] == {key: digest(page) for key, page in pages.items()}, 'Trial bytes')
    groups = {(view, width): {implementation: [] for implementation in TYPES}
              for view, width in targets}
    series = []
    for index, result in enumerate(summary['runs']):
        which, position = index // 2, index % 2
        cycle, offset = divmod(which, len(targets))
        pair = (targets if cycle == 0 else targets[::-1])[offset]
        view, width = pair
        height = 900 if width == 1440 else 690
        name = TYPES[(position + targets.index(pair) + cycle) % 2]
        tag = f'{cycle + 1}-{position + 1}-{name}-{view}-{width}'
        check(result['tag'] == tag and result['round'] == cycle + 1 and
              result['position'] == position + 1 and result['key'] == name, 'Trial order')
        blob = read(mode + '/' + tag + '.json')
        row = json.loads(blob)
        check(row['result'] == result and result['pageSha256'] == summary['pages'][name],
              'Mismatched individual record')
        check(result['profile'] == dict(view=view, width=width, height=height), 'Camera and size')
        data = row['measured']
        info = result['info']
        check(info['backend'] == 'raster' and info['blocks'] == BLOCKS and info['dpr'] == 1 and
              info['overview'] == (view == 'aerial'), 'Scene settings')
        check(info['software'] == (6356992 if name == 'original' else 7864320), 'Raster memory')
        check(info['game'] == 7602176 and result['reset'] == [BLOCKS, 0, info['game']], 'Restore')
        check(len(data['steady']) == 130, 'Idle sample count')
        frames = data['active']
        check(frames[-1][2:6] == [BLOCKS, 0, BLOCKS, 0], 'Every block must retire')
        for f in frames:
            check(len(f) == len(row['columns']) == 13, 'Frame columns')
            check(0 <= f[2] <= BLOCKS and 0 <= f[3] <= f[2] and
                  f[2] + f[5] == BLOCKS and f[3] + f[4] == f[2], 'Block counts')
            check(f[6] == (f[2] if f[3] else 0) and f[11] == info['game'] and f[12] == 1,
                  'Stream size, linear memory or draw calls')
            check(f[8] > 0 and f[9] > 0, 'Empty canvas')
            if QUALITY[mode]:
                check(tuple(f[8:10]) == QUALITY[mode], 'Fixed-size control changed resolution')
        groups[pair][name] += frames
        for phase in ('steady', 'active', 'dense'):
            portion = (data['steady'] if phase == 'steady' else frames if phase == 'active'
                       else [f for f in frames if f[3] > 0.75 * BLOCKS])
            for index, key in enumerate(('raf', 'wall')):
                measured = statistics(portion, index)
                recorded = result[phase][key]
                check(abs(measured['fps'] - recorded['fps']) <= 0.0011 and
                      all(measured[k] == recorded[k] for k in
                          ('frames', 'p95', 'p99', 'max', 'over25', 'over50')),
                      'Frame summary ' + phase + ' ' + tag)
        series.append(dict(tag=tag, sha256=digest(blob)))
    check(len(series) == 4 * len(targets), 'Every trial must be present')
    table = []
    for (view, width), versions in groups.items():
        row = dict(view=view, width=width)
        for key, frames in versions.items():
            dense = [f for f in frames if f[3] > 0.75 * BLOCKS]
            row[key] = dict(dense=statistics(dense), active=statistics(frames),
                            wallDense=statistics(dense, 1), wallActive=statistics(frames, 1))
        table.append(row)
    return dict(browser=summary['version'], started=summary['started'], finished=summary['finished'],
                pages=summary['pages'], runs=series, profiles=table)


def audit(prepare):
    with zipfile.ZipFile(HISTORY / 'first.zip') as archive:
        original = archive.read('docs/d/islands/index.html')
        inputs = {n: gzip.decompress(archive.read('results/skyloam/' + n + '.gz')) for n in INPUTS}
        recorded = archive.read('results/skyloam/summary.json')
        check(build(inputs, digest(original)) == json.loads(recorded), 'Original flight series')
        earlier = archive.read('gallery/islands/raster.vey')
    report = {}
    with zipfile.ZipFile(HISTORY / 'ordered.zip') as archive:
        candidate = archive.read('ordered.html')
        later = archive.read('ordered.vey')
        proof = archive.read('pixels.json')
        colors = json.loads(proof)
        check(colors['hashes']['baseline'] == digest(original) and
              colors['hashes']['candidate'] == digest(candidate), 'Pixel proof input')
        check(colors['comparedPixels'] == 13892040 and colors['matchesOutsideRaster'] and
              colors['softwareBytes'] == [6356992, 7864320], 'Pixel equivalence')
        if prepare:
            STAGE.mkdir(exist_ok=True, parents=True)
            for name, data in [('original.vey', earlier), ('candidate.vey', later),
                               ('pixels.json', proof)]:
                (STAGE / name).write_bytes(data)
        for mode in QUALITY:
            pages = {key: controlled_page(data, mode) for key, data in zip(TYPES, [original, candidate])}
            report[mode] = analyze(mode, pages, archive.read)
            if prepare:
                folder = STAGE / mode
                folder.mkdir(exist_ok=True)
                for key, data in pages.items():
                    (folder / (key + '.html')).write_bytes(data)
    return report


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--prepare', action='store_true', help='Extract the two renderers for a local replay')
    parser.add_argument('--write', action='store_true', help='Store the audited table')
    options = parser.parse_args()
    tables = audit(options.prepare)
    if options.write:
        TABLE.write_text(json.dumps(tables, indent=2) + '\n')
    check(json.loads(TABLE.read_text()) == tables, 'Published order comparison differs')
    for key, data in tables.items():
        for item in data['profiles']:
            print(key, item['view'], item['width'], item['original']['dense']['fps'],
                  'to', item['candidate']['dense']['fps'])
