"""Replay the historical 0.2.0 to 0.2.1 comparison in an isolated directory.

The old equality assertions apply to those exact releases. The current
compiler has separate measurements and correctness controls.
"""
from hashlib import sha256
from io import BytesIO
from pathlib import Path, PurePosixPath
from subprocess import run
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import stat
import sys

ROOT = Path(__file__).resolve().parents[2]
HISTORY = Path('bench/atlas/history')
BEFORE = HISTORY / 'version-0.2.0/verification.zip'
AFTER = HISTORY / 'version-0.2.1/verification.zip'
HASHES = {
    BEFORE: 'fc5bb1db05dad5934967ac76dab466b55a3ae214025d08e83b781856cb8035cc',
    AFTER: 'fa93fa2b857550c79db5f64518e25ffb69ee6680a150dfb53fc1e72db1607981',
}


def verified_archive(name):
    raw = (ROOT / name).read_bytes()
    if sha256(raw).hexdigest() != HASHES[name]:
        raise ValueError('Changed archive ' + str(name))
    return ZipFile(BytesIO(raw))


def main():
    if not __debug__:
        raise RuntimeError('Run the history checks with Python assertions enabled.')
    before = (ROOT / BEFORE).read_bytes()
    if sha256(before).hexdigest() != HASHES[BEFORE]:
        raise ValueError('Changed archive ' + str(BEFORE))
    with TemporaryDirectory(prefix='veyra-history-') as path:
        work = Path(path)
        (work / BEFORE).parent.mkdir(parents=True)
        (work / BEFORE).write_bytes(before)
        with verified_archive(AFTER) as archive:
            for entry in archive.infolist():
                file = PurePosixPath(entry.filename)
                if (file.is_absolute() or '..' in file.parts or '\\' in entry.filename or
                        not stat.S_ISREG(entry.external_attr >> 16) or entry.file_size > 16 << 20):
                    raise ValueError('Unexpected historical member')
                output = work / file
                output.parent.mkdir(parents=True, exist_ok=True)
                with output.open('xb') as stream:
                    stream.write(archive.read(entry))
        # Use the original validators with the original compiler, including
        # the strict NaN controls, warmup counts and per-input comparison.
        for script in ('atlas/verify.py', 'audit/verify_record.py',
                       'audit/comparisons.py', 'audit/compare_releases.py'):
            run([sys.executable, '-B', 'bench/' + script], cwd=work, check=True)
        run(['node', 'bench/audit/compare-releases.mjs'], cwd=work, check=True)
    print('Verified the archived 0.2.0 and 0.2.1 comparison.')


if __name__ == '__main__':
    main()
