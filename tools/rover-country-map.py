"""Pack a DB-IP Country Lite CSV archive for local dual-stack lookups.

Usage: python3 tools/rover-country-map.py dbip-country-lite-YYYY-MM.csv.gz SHA1_OF_CSV
License and attribution: web/rover-server/geo/README.md
"""
import gzip
import hashlib
import ipaddress
import struct
import sys
from pathlib import Path

archive, expected = sys.argv[1:]
digest = hashlib.sha1(usedforsecurity=False)
# Keep a marker for gaps, so an unassigned address never inherits the
# preceding country. A table entry is a big-endian start plus two letters.
tables = {4: bytearray(), 6: bytearray()}
tail = {4: 0, 6: 0}
last = {4: None, 6: None}


def append(version, pos, code):
    if code != last[version]:
        n = 4 if version == 4 else 16
        tables[version].extend(pos.to_bytes(n, 'big') + code)
        last[version] = code


with gzip.open(archive, 'rb') as f:
    for line in f:
        digest.update(line)
        begin, end, country = line.decode('ascii').strip().split(',')
        a, b = ipaddress.ip_address(begin), ipaddress.ip_address(end)
        v = a.version
        if not (v == b.version and tail[v] <= int(a) <= int(b)
                and len(country) == 2 and country.isalpha()):
            raise ValueError('Invalid country range')
        if int(a) > tail[v]:
            append(v, tail[v], b'ZZ')
        append(v, int(a), country.upper().encode('ascii'))
        tail[v] = int(b) + 1
if digest.hexdigest() != expected.lower():
    sys.exit('CSV does not match release checksum')
for v, bits in [(4, 32), (6, 128)]:
    if tail[v] < (1 << bits):
        append(v, tail[v], b'ZZ')
header = struct.pack('>4sII', b'RRC1', len(tables[4]) // 6, len(tables[6]) // 18)
out = Path(__file__).resolve().parents[1]/'web/rover-server/geo/country.bin.gz'
out.parent.mkdir(parents=True, exist_ok=True)
out.write_bytes(gzip.compress(header + tables[4] + tables[6], mtime=0))
print('Packed', len(tables[4]) // 6, len(tables[6]) // 18, 'ranges in', out.stat().st_size, 'bytes')