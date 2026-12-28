"""Verify the offline compiler mirror against a reviewed commit of veyra-lang/veyra.

Run without arguments for the local check. Use --from PATH to compare with
the committed source in a native checkout. --pin also checks the clean native
build and updates the lock after a deliberate compiler upgrade.
"""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]
LOCK = ROOT / "language.lock.json"
BINARY = ROOT / "compiler/veyrac.wasm"
UPSTREAM = "https://github.com/veyra-lang/veyra"
AREAS = ("compiler/engine", "compiler/runtime", "compiler/host", "compiler/boot")
FILES = ("compiler/driver.c", "compiler/win32.c", "compiler/object-cache.h",
         "compiler/UNICODE-LICENSE.txt", "build-windows.cmd", "LICENSE")


def require(ok, message):
    if not ok:
        raise SystemExit(message)


def contents(path):
    require(path.is_file() and not path.is_symlink(), "Invalid input " + str(path.name))
    return path.read_bytes().replace(b"\r\n", b"\n")


def inputs():
    paths = {name: ROOT / name for name in FILES}
    for folder in AREAS:
        for path in (ROOT / folder).iterdir():
            if path.name != "README.md":
                paths[path.relative_to(ROOT).as_posix()] = path
    for path in (ROOT / "src/standard").glob("*.vey"):
        paths["library/" + path.name] = path
    return paths


def records():
    result = {}
    for name, path in sorted(inputs().items()):
        data = contents(path)
        # Rebase one library location and one comment. Everything else must
        # match the exact bytes stored by Git in the language repository.
        if name == "compiler/boot/prepare.c":
            data = data.replace(b'"src/standard/%s.vey"', b'"library/%s.vey"')
        if name == "compiler/engine/unicode.vey":
            data = data.replace(b"See compiler/check/unicode.c", b"See tests/host/unicode.c")
        result[name] = hashlib.sha256(data).hexdigest()
    return result


def compare(checkout, local):
    def git(*args):
        return subprocess.check_output(["git", "-C", str(checkout), *args])
    sha = git("rev-parse", "HEAD").decode().strip()
    require(not git("status", "--porcelain", "--", *AREAS, *FILES, "library"),
            "Commit native changes first.")
    listing = git("ls-tree", "-r", "--name-only", sha, "--", *AREAS, *FILES, "library")
    expected = {p for p in listing.decode().splitlines() if not p.endswith("/README.md")}
    require(expected == local.keys(), "Source list differs " + str(sorted(expected ^ local.keys())))
    stream = git("archive", "--format=tar", sha, "--", *AREAS, *FILES, "library")
    import io
    import tarfile
    with tarfile.open(fileobj=io.BytesIO(stream)) as archive:
        for name, digest in local.items():
            obj = archive.getmember(name)
            require(obj.isfile(), "Not a regular source file " + name)
            data = archive.extractfile(obj).read().replace(b"\r\n", b"\n")
            require(hashlib.sha256(data).hexdigest() == digest, "Different native source " + name)
    return sha


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--from", type=Path, dest="checkout")
    parser.add_argument("--pin", action="store_true")
    args = parser.parse_args()
    require(not args.pin or args.checkout, "Use --pin with --from PATH")
    hashes = records()
    wasm = hashlib.sha256(BINARY.read_bytes()).hexdigest()
    sha = compare(args.checkout, hashes) if args.checkout else None
    if args.pin:
        subprocess.run(["make", "verify"], cwd=args.checkout, check=True)
        require(BINARY.read_bytes() == (args.checkout / "build/veyra.wasm").read_bytes(),
                "The packaged module differs from the native compiler output.")
        metadata = {"repository": UPSTREAM, "revision": sha, "wasmSha256": wasm, "files": hashes}
        LOCK.write_text(json.dumps(metadata, indent=2) + "\n")
    pinned = json.loads(LOCK.read_text())
    require(pinned["repository"] == UPSTREAM, "Unexpected language upstream.")
    require(sha in (None, pinned["revision"]), "Language checkout does not match the pinned commit.")
    previous = pinned["files"]
    changed = sorted(name for name in hashes.keys() | previous.keys() if hashes.get(name) != previous.get(name))
    require(not changed, "Unpinned language changes " + ", ".join(changed))
    require(pinned["wasmSha256"] == wasm, "Rebuild and compare the packaged compiler.")
    print(f"Veyra {pinned['revision'][:12]} · {len(hashes)} sources · Wasm SHA-256 {wasm}")


if __name__ == "__main__":
    main()
