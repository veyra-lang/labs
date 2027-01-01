"""Check the rejected series without executing any file from its archive."""

from hashlib import sha256
from pathlib import Path
from statistics import median
import sys
import zipfile
from verify_history import AFTER, verified_archive

ROOT = Path(__file__).resolve().parents[2]
ATLAS = ROOT / 'bench/atlas'
sys.path.insert(0, str(ATLAS))
from report_contract import strict_json, check_calibration, check_candidate_map, check_batch

ARCHIVE = '7513f01d14cc2fa0ed108cc92406e89d84df24373ab186db153237fcf1965525'
LOCK = 'b8c95141e384dda067e396edf25dc9d5d06e30d6d4321fb9cfff4662b18468a9'
REPORTS = ('atlas.json', 'atlas-repeat.json', 'atlas-ramp.json', 'atlas-flat.json')


def check(ok, message):
    if not ok:
        raise ValueError(message)


def main():
    path = ATLAS / 'history/version-0.2.1-first/verification.zip'
    check(sha256(path.read_bytes()).hexdigest() == ARCHIVE, 'Archived series changed')
    count, short = 0, []
    with zipfile.ZipFile(path) as archive, verified_archive(AFTER) as retry:
        check(sha256(archive.read('inputs.json')).hexdigest() == LOCK, 'Driver inventory changed')
        inventory = strict_json(archive.read('inputs.json').decode())
        for name, digest in inventory.items():
            entry = 'tools.json' if name == '.tmp/atlas/tools.json' else name
            check(sha256(archive.read(entry)).hexdigest() == digest, 'Archived input ' + name)
        for file in REPORTS:
            failed = strict_json(archive.read('results/' + file).decode())
            accepted = strict_json(retry.read('results/' + file).decode('utf8'))
            for key in ('cpu', 'os', 'tools', 'options', 'protocol', 'seeds', 'order',
                        'timedSeed', 'timedInput', 'calibration', 'rounds', 'artifacts'):
                check(failed[key] == accepted[key], file + ' changed ' + key)
            check(failed['when'] < accepted['when'], 'The retry must follow the first attempt')
            check(len(failed['rows']) == len(accepted['rows']) == 120, file)
            for original, repeat in zip(failed['rows'], accepted['rows']):
                check(original['id'] == repeat['id'], 'Task order changed')
                for target in ('web', 'native'):
                    group = original[target]
                    check_candidate_map(group)
                    check(set(group['results']) == set(repeat[target]['results']), 'Participants changed')
                    for name, sample in dict(group['results'], Previous=group['previous']).items():
                        check_batch(name, sample, 21)
                        check_calibration(sample, 21)
                        count += len(sample['raw'])
                        ns = median(sample['elapsedNs'])
                        if ns < failed['calibration']['floorNs']:
                            short.append((file, target, original['id'], name, sample['batch'], ns))
    check(count == 120960, 'Expected one complete experiment')
    check(short == [('atlas.json', 'web', 'topk', 'Python', 4, 739041)], 'Unexpected short batch record')
    print(count, 'original measurements retained and compared to the accepted protocol.', short[0])


if __name__ == '__main__':
    main()
