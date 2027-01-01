"""Re-run the 0.4.0 checkpoint from three sibling Git checkouts on POSIX."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent
LABS = HERE.parent if (HERE.parent / 'language.lock.json').is_file() else HERE.parent / 'labs'
ENGINE = LABS.parent / 'engine'
CORE = LABS.parent / 'veyra'
BASE = '89487d69f5e01d1050a6b4535563ad48d223bb9cc398ba882c3d9bd1083eee70'


def read(path):
    return json.loads(path.read_bytes())


def check(code, why):
    if not code:
        raise ValueError(why)


def verify(root, full):
    def node(script, *args, save=None):
        print('node', script, *args, flush=True)
        command = ['node', script, *args]
        if save:
            output = subprocess.check_output(command, cwd=root)
            check(json.loads(output) == read(HERE / 'evidence' / save), save)
        else:
            subprocess.run(command, cwd=root, check=True)

    language = read(LABS / 'language.lock.json')
    binary = LABS / 'compiler/veyrac.wasm'
    check(sha256(binary.read_bytes()).hexdigest() == language['wasmSha256'], 'compiler digest')
    receipt = read(HERE / 'play/results/build.json')
    check(receipt['revision'] == language['revision'], 'recorded compiler revision')
    check(receipt['compiler'] == language['wasmSha256'], 'recorded compiler digest')
    measured = read(HERE / 'frozen/11636ed/engine.lock.json')
    check(receipt['engine'] == measured['revision'], 'recorded engine')
    shipped = read(LABS / 'engine.lock.json')
    check(shipped['repository'] == measured['repository'], 'engine repository')
    changes = {name for name in shipped['files'].keys() | measured['files'].keys()
               if shipped['files'].get(name) != measured['files'].get(name)}
    check(changes <= {'packages/engine/README.md', 'tools/studio-test.mjs',
                      'tools/studio-games-test.mjs'}, 'engine runtime differs from the recorded build')
    for directory, expected in [(ENGINE, receipt['engine']), (CORE, receipt['revision'])]:
        ref = subprocess.check_output(['git', '-C', str(directory), 'rev-parse', 'HEAD'], text=True)
        check(expected == ref.strip(), f'Use {directory.name} at {expected}')
    for name, repo in [('labs', LABS), ('engine', ENGINE)]:
        (root / name).symlink_to(repo, target_is_directory=True)
    # The reference tests use the same layout as the original experiment.
    # Avoid writing to an existing checkout or overwriting any earlier build.
    work = root / 'veyra'
    (work / 'build/baseline').mkdir(parents=True)
    for name in ['examples', 'tests']:
        (work / name).symlink_to(CORE / name, target_is_directory=True)
    shutil.copyfile(binary, work / 'build/veyra.wasm')
    baseline = HERE / 'frozen/0fe29ad/veyrac.wasm'
    check(sha256(baseline.read_bytes()).hexdigest() == BASE, 'initial compiler')
    shutil.copyfile(baseline, work / 'build/baseline/veyra.wasm')
    shutil.copytree(HERE, root / 'validation', ignore=shutil.ignore_patterns('__pycache__'))
    for stage in ('first', 'results'):
        node('validation/play/verify.mjs', stage)
    for major in ('22', '25'):
        node('validation/play/host.mjs', 'verify', 'validation/play/host/' + major + '.json')
    node('validation/play/host.mjs', 'check')
    if full:
        for script in ('checked', 'hot', 'float-wire', 'gallery', 'cards', 'nav', 'game', 'rover', 'godot'):
            node('validation/' + script + '.mjs')
        for script, name in [('columns', 'column-writes'), ('windows', 'loop-windows'),
                             ('guards', 'extra-guards'), ('lowering', 'lowering'),
                             ('play/interrupt', 'game-fuel')]:
            node('validation/' + script + '.mjs', save=name + '.json')
    print('All requested checkpoint checks passed.')


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--full', action='store_true', help='also run the generators and all replay controls')
    args = cli.parse_args()
    with TemporaryDirectory(prefix='veyra-check-') as folder:
        verify(Path(folder), args.full)
