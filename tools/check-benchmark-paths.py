"""Compare public benchmark modules to the recorded inputs without logging local paths."""

from pathlib import Path
import re
import subprocess

root = Path(__file__).resolve().parents[1]
recorded = "25bac57a3757df2ecb8104bc47be17bfe9373950"
modules = {
    "bench/heldout/frozen/cpp.wasm": 2,
    "bench/heldout/frozen/rust.wasm": 1,
    **{f"bench/independent/series/{revision}/cpp.wasm": 1
       for revision in ("0d039ba", "4d7a5ed", "11636ed")},
}


def number(data, start):
    value = 0
    for shift in range(0, 35, 7):
        byte = data[start]
        start += 1
        value |= (byte & 127) << shift
        if byte < 128:
            return value, start
    raise ValueError("Invalid section length")


def verify(name, count):
    raw = subprocess.check_output(["git", "-C", str(root), "show", recorded + ":" + name])
    public = (root / name).read_bytes()
    if raw[:8] != b"\0asm\1\0\0\0" or len(raw) != len(public):
        raise ValueError(name)
    expected = bytearray(raw)
    offset = 8
    changes = 0
    while offset < len(raw):
        tag = raw[offset]
        size, offset = number(raw, offset + 1)
        end = offset + size
        if raw[offset:end] != public[offset:end]:
            if name.endswith("/rust.wasm"):
                if tag != 11:
                    raise ValueError("Unexpected change outside the Rust data section")
            else:
                length, pos = number(raw, offset)
                if tag != 0 or raw[pos:pos + length] != b".debug_str":
                    raise ValueError("Unexpected change outside C++ debug strings")
            # Only the absolute directory prefix changes. Keep all lengths,
            # section offsets, instructions, filenames and timing records.
            prefix = rb"/Users/[^/\0]+/(?:[^/\0]+/){3}labs(?=/bench/|\0)"
            marker = b"/build/veyra-" + b"_" * 26 + b"/labs"
            normalized, n = re.subn(prefix, marker, raw[offset:end])
            if len(normalized) != size:
                raise ValueError("Unexpected path length")
            changes += n
            expected[offset:end] = normalized
        offset = end
    if offset != len(raw) or changes != count or public != bytes(expected):
        raise ValueError(name)
    print(name, "verified", changes, "path replacements")


for filename, replacements in modules.items():
    verify(filename, replacements)
