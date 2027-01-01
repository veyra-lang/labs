"""Build and reopen the GitHub release archives for the verified native CLI."""

import argparse
import gzip
import hashlib
import io
import json
from pathlib import Path
import re
import tarfile
from tempfile import TemporaryDirectory
import zipfile

ROOT = Path(__file__).resolve().parents[2]


def require(condition, message):
    if not condition:
        raise ValueError(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def sums(files):
    return "".join(f"{sha(data)}  {name}\n" for name, data in sorted(files.items())).encode()


def read(path, expected):
    require(path.is_file() and not path.is_symlink(), f"Missing or linked file {path}")
    data = path.read_bytes()
    require(sha(data) == expected, f"Unexpected bytes in {path}")
    return data


def archive(prefix, files, exe):
    stream = io.BytesIO()
    entries = {prefix + "/" + name: data for name, data in sorted(files.items())}
    if exe.endswith(".exe"):
        with zipfile.ZipFile(stream, "w") as bundle:
            for name, data in entries.items():
                item = zipfile.ZipInfo(name, (2020, 1, 1, 0, 0, 0))
                item.create_system = 3
                item.external_attr = (0o100755 if name.endswith("/" + exe) else 0o100644) << 16
                bundle.writestr(item, data, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
        with zipfile.ZipFile(stream, "r") as bundle:
            require(bundle.namelist() == list(entries), "Unexpected ZIP entries")
            for name, data in entries.items():
                require(bundle.read(name) == data, f"ZIP mismatch in {name}")
        return prefix + ".zip", stream.getvalue()

    with gzip.GzipFile(fileobj=stream, mode="wb", mtime=0) as compressed:
        with tarfile.open(fileobj=compressed, mode="w", format=tarfile.USTAR_FORMAT) as bundle:
            for name, data in entries.items():
                item = tarfile.TarInfo(name)
                item.mode = 0o755 if name.endswith("/" + exe) else 0o644
                item.size = len(data)
                bundle.addfile(item, io.BytesIO(data))
    stream.seek(0)
    with tarfile.open(fileobj=stream, mode="r:gz") as bundle:
        require(bundle.getnames() == list(entries), "Unexpected tar entries")
        for name, data in entries.items():
            item = bundle.getmember(name)
            require(item.isfile() and bundle.extractfile(item).read() == data, f"Tar mismatch in {name}")
            require(item.mode == (0o755 if name.endswith("/" + exe) else 0o644), f"Mode of {name}")
    return prefix + ".tar.gz", stream.getvalue()


def instructions(version, target, revision, digest):
    windows = target.startswith("win32-")
    command = ".\\veyra.exe" if windows else "./veyra"
    run = command + " run hello.vey"
    toolchain = "a C11 compiler available as cc"
    if windows:
        run += " --cc C:\\llvm\\bin\\clang.exe"
        toolchain = "LLVM-MinGW and adjust the absolute path to clang.exe"
    signing = ""
    if target.startswith("darwin-"):
        signing = "\nThis build has an ad hoc signature. It has no Developer ID signature or notarization.\n"
    if windows:
        signing = "\nThis build has no publisher certificate.\n"
    return f"""# Veyra {version} for {target}

Extract all files, then run the following commands from this folder.

    {command} --version
    {command} check hello.vey
    {command} build hello.vey --strip -o hello.wasm

These commands work without Node.js or npm. To run the example locally,
install {toolchain}. The result should be 42.

    {run}

Keep the license files with the executable when redistributing it.

[Source revision](https://github.com/veyra-lang/veyra/tree/{revision}) · [Language guide](https://github.com/veyra-lang/veyra/blob/{revision}/docs/language.md)

Executable SHA-256 {digest}.
{signing}""".encode()


def build(folder):
    version = json.loads((ROOT / "package.json").read_bytes())["version"]
    require(re.fullmatch(r"\d+\.\d+\.\d+", version), "Invalid release version")
    record = ROOT / "tools" / "native-npm" / "releases" / version / "binaries.json"
    manifest = json.loads(read(folder / "manifest.json", sha(record.read_bytes())))
    lock = json.loads((ROOT / "language.lock.json").read_bytes())
    require(manifest["version"] == version and manifest["revision"] == lock["revision"],
            "The release record must match the source lock")
    require(manifest["wasm"] == lock["wasmSha256"], "Compiler mismatch")
    licenses = {name: read(folder / "notices" / name, digest)
                for name, digest in manifest["licenses"].items()}
    files = {name: licenses[name] for name in ("LICENSE", "UNICODE-LICENSE.txt")}
    files["veyrac.wasm"] = read(ROOT / "compiler" / "veyrac.wasm", manifest["wasm"])
    index = {key: manifest[key] for key in ("version", "revision", "wasm")}
    index["files"] = []
    expected = {f"{os}-{arch}" for os in ("darwin", "linux", "win32") for arch in ("arm64", "x64")}
    for item in manifest["files"]:
        target, exe = item["path"].split("/")
        require(target in expected, f"Unexpected or duplicate target {target}")
        expected.remove(target)
        require(exe == ("veyra.exe" if target.startswith("win32-") else "veyra"), "Invalid command")
        binary = read(folder / item["path"], item["sha256"])
        require(len(binary) == item["bytes"], "Executable size mismatch")
        contents = {exe: binary, "hello.vey": b"pub fn main() -> int = 42\n",
                    "README.md": instructions(version, target, manifest["revision"], sha(binary))}
        for name in ("LICENSE", "UNICODE-LICENSE.txt", "ZIG-LICENSE.txt"):
            contents[name] = licenses[name]
        if target.startswith("linux-"):
            contents["MUSL-COPYRIGHT.txt"] = licenses["MUSL-COPYRIGHT.txt"]
        if target.startswith("win32-"):
            contents["MINGW-COPYING.txt"] = licenses["MINGW-COPYING.txt"]
        contents["SHA256SUMS"] = sums(contents)
        name, payload = archive(f"veyra-{version}-{target}", contents, exe)
        files[name] = payload
        index["files"].append(dict(target=target, archive=name, sha256=sha(payload),
                                   bytes=len(payload), executableSHA256=sha(binary)))
    require(not expected, "Missing target")
    files["manifest.json"] = (json.dumps(index, indent=2) + "\n").encode()
    files["SHA256SUMS"] = sums(files)
    return files


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("binaries", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    require(not args.output.exists() and not args.output.is_symlink(), "Use a new output directory")
    assets = build(args.binaries)
    with TemporaryDirectory(dir=args.output.parent) as tmp:
        staging = Path(tmp) / "verified"
        staging.mkdir()
        for name, data in assets.items():
            (staging / name).write_bytes(data)
        staging.rename(args.output)
    print(f"Verified {len(assets)} release files in {args.output}")
