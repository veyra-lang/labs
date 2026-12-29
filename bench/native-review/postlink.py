"""Report code alignment of the measured shared libraries after the run."""

import argparse
import hashlib
import json
from pathlib import Path
import platform
import re
import subprocess


def listing(root, library, name):
    # Rust cdylibs can have no regular symbol table, or several names
    # sharing a function address. dlsym resolves the dynamic table.
    table = subprocess.check_output(
        ['readelf', '--dyn-syms', '--wide', library], cwd=root, text=True)
    symbols = [parts for row in table.splitlines()
               if len(parts := row.split()) >= 8 and parts[3] == 'FUNC'
               and parts[6] != 'UND' and parts[7].split('@')[0] == name]
    if len(symbols) != 1:
        raise ValueError(f'Expected one exported function for {name} in {library}')
    offset, length = int(symbols[0][1], 16), int(symbols[0][2], 0)
    if not 0 < length < 1 << 20:
        raise ValueError(f'Unexpected code size for {name}')
    listing = subprocess.check_output(
        ['objdump', '-d', '--no-show-raw-insn', '--start-address='+hex(offset),
         '--stop-address='+hex(offset+length), library], cwd=root, text=True)
    rows = [line for line in listing.splitlines() if re.match(r'^\s*[0-9a-fA-F]+:', line)]
    if not rows or int(rows[0].split(':')[0], 16) != offset:
        raise ValueError(f'No instructions at {name} in {library}')
    return {'residue64': offset % 64, 'imageOffset': offset, 'bytes': length, 'body': rows}


def inspect(work):
    if platform.system() != 'Linux' or platform.machine() != 'x86_64':
        raise RuntimeError('Linux x86-64 only')
    if not (work / 'raw.json').is_file():
        raise RuntimeError('Only inspect a completed run')
    manifest = json.loads((work / 'manifest.json').read_text())
    out = {}
    for group in ('original', 'neighbours'):
        cfg = manifest['programs'][group]
        root = work / group
        for variant in ('base', 'candidate', 'rust'):
            library = variant + '.so'
            observed = hashlib.sha256((root / library).read_bytes()).hexdigest()
            if observed != cfg['artifacts'][library]:
                raise ValueError('Local artifact changed')
            for label, symbol, _, _ in cfg['records']:
                name = symbol if variant == 'rust' else 'vx_' + symbol
                out.setdefault(label, {})[variant] = {
                    **listing(root, library, name), 'sha256': observed}
    return out


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('work', type=Path, help='Completed timing directory')
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    args.output.write_text(json.dumps(inspect(args.work), indent=2, sort_keys=True) + '\n')
