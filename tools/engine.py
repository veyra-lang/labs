"""Verify the reviewed Engine sources carried by Labs.

Run without options for a fully offline check. Use --from PATH to compare
with the tracked engine snapshot. Use --pin after reviewing and copying a
new set of sources. No command in this tool modifies the engine checkout.
"""
import argparse
from fnmatch import fnmatchcase
import hashlib
import io
import json
from pathlib import Path
import re
import subprocess
import tarfile

ROOT = Path(__file__).resolve().parents[1]
UPSTREAM = "https://github.com/veyra-lang/engine"
LOCK = ROOT / "engine.lock.json"
AREAS = ("web/lighting", "packages/engine", "packages/studio", "web/studio", "web/island", "web/covers/light")
ILLUSTRATIONS = ("web/covers/canal.jpg", "web/covers/garden.jpg", "web/covers/terrace.jpg")
PATTERNS = (
    "tools/studio-*.mjs", "tools/engine-*.mjs", "tools/ports-*.mjs",
    "tools/render-*.mjs", "tools/arena-template.mjs", "tools/glass-template.mjs",
    "tools/gamepad-source.mjs", "tests/gamepad-input.test.mjs",
    "tools/character-source.mjs", "tools/physics3-source.mjs", "tools/nav-source.mjs",
    "tools/lighting-kernel.mjs", "tools/directory.mjs", "tests/nav-reference.mjs", "tests/native-file.mjs",
    "tests/nav.test.mjs", "tests/physics3.test.mjs", "tests/lighting.test.mjs",
    "tools/bridge-source.mjs", "tools/lib/studio-*", "tests/engine*.mjs",
    "tests/tiles.test.mjs", "tests/prefabs*.mjs", "tests/projection-fixture.mjs",
    "tests/godot.test.mjs", "tests/studio-*.mjs", "tests/bridge-physics*.mjs",
    "tests/mesh-bake*.mjs", "tests/play-*.mjs", "tests/rollback-*.mjs",
    "tests/render*.test.mjs", "tests/terrain-export.test.mjs",
)


def require(ok, message):
    if not ok:
        raise SystemExit(message)


# These checks also exercise the Labs CLI and integrated website. They do
# not belong to the standalone engine checkout.
LABS_TESTS = {
    "tools/studio-" + slug + ".mjs" for slug in (
        "assets-appearance", "assets-camera", "assets-clip-runtime", "assets-clips",
        "assets-coast", "assets-test", "capture-test", "live-test", "playback-test",
        "playtest", "profile", "references-test", "rollback-room", "rule-test",
    )
}


def selected(name):
    if name in ILLUSTRATIONS or name == "packages/engine/cli/templates/common/package.json":
        return True
    if name.startswith("web/lighting/"):
        return Path(name).name in {"address.mjs", "prompts.mjs", "catalog.mjs", "instrument.mjs",
                                   "observatory.mjs", "form.mjs"}
    if name.startswith(tuple(area + "/" for area in AREAS)):
        return (Path(name).name not in ("package.json", "LICENSE", ".DS_Store")
                and not (name.startswith("packages/studio/gen/") and name.endswith(".html.gz"))
                and "node_modules" not in name.split("/")
                and "__pycache__" not in name.split("/"))
    if name in LABS_TESTS or name == "tools/studio-docs-test.mjs":
        return False
    return any(fnmatchcase(name, pattern) for pattern in PATTERNS)


def relocate(name, raw):
    """Use the language package in this checkout, keeping export paths intact."""
    if name == "packages/engine/README.md":
        # The Engine manual lives in its own repository and on Engine Pages.
        for slug in ("physics3", "nav"):
            raw = raw.replace(f"](../../manual/{slug}.md)".encode(),
                              f"](https://veyra-lang.github.io/engine/guide/{slug}.html)".encode())
        return raw
    if not name.endswith(".mjs"):
        return raw
    text = raw.decode("utf8")
    text = re.sub(r"(?<=')((?:\.\./)+)vendor/veyra/src/", r"\1src/", text)
    text = text.replace("resolve('vendor/veyra/src/", "resolve('src/")
    if name.startswith("web/studio/"):
        text = text.replace("'vendor/veyra/compiler/UNICODE-LICENSE.txt'",
                            "'compiler/UNICODE-LICENSE.txt'")
    if name == "tests/engine-cli.test.mjs":
        # Run the upstream assertions unchanged, including its two child
        # processes. Their self imports require the actual package manifest.
        text = text.replace("import {\n  findBrowser,", """import { enginePackage } from '../tools/lib/engine-package.mjs'
const fixture = enginePackage()
test.after(fixture.remove)
const {
  findBrowser,""")
        text = text.replace("} from '../packages/engine/cli/index.mjs'",
                            "} = await import(new URL('cli/index.mjs', fixture.root))")
        text = text.replace("import { compileGame } from '../packages/engine/cli/project.mjs'",
                            "const { compileGame } = await import(new URL('cli/project.mjs', fixture.root))")
        text = text.replace("new URL('../packages/engine/cli/main.mjs', import.meta.url)",
                            "new URL('cli/main.mjs', fixture.root)")
        require(text.count("fixture.root") == 3 and "enginePackage()" in text,
                "Review the engine CLI integration test.")
    if name == "web/studio/project-build.mjs":
        text = re.sub(r"function compiler\(files\) \{\s*const pkg\s*=\s*JSON.parse\(read\(local \+ 'package.json'\)\)",
                      "function compiler(files, pkg) {", text)
        text = re.sub(r"(lstatSync|readdirSync|read)\(local\s*\+\s*path\)", r"\1(path)", text)
        text = text.replace("compiler(files)\n", "compiler(files, config)\n")
        require("function compiler(files, pkg)" in text, "Review the exported project adapter.")
    return text.encode()


def digest(name, data):
    if name.endswith((".mjs", ".mts", ".vey", ".css", ".md", ".html",
                      ".json", ".java", ".c", ".m", ".h", ".sh", ".cpp")):
        data = data.replace(b"\r\n", b"\n")
    return hashlib.sha256(data).hexdigest()


def sources():
    files = {}
    for name in ILLUSTRATIONS:
        path = ROOT / name
        require(path.is_file() and not path.is_symlink(), "Invalid illustration " + name)
        files[name] = digest(name, path.read_bytes())
    for folder in AREAS + ("tools", "tests"):
        for path in (ROOT / folder).rglob("*"):
            name = path.relative_to(ROOT).as_posix()
            if selected(name) and not path.is_dir():
                require(path.is_file() and not path.is_symlink(), "Invalid source " + name)
                files[name] = digest(name, path.read_bytes())
    return dict(sorted(files.items()))


def upstream(folder, pin):
    def git(*args):
        return subprocess.check_output(["git", "-C", str(folder), *args])
    sha = git("rev-parse", "HEAD").decode().strip() if pin else json.loads(LOCK.read_text())["revision"]
    require(re.fullmatch(r"[a-f0-9]{40}", sha), "Invalid pinned engine revision")
    payload = git("archive", "--format=tar", sha, "--", *AREAS, *ILLUSTRATIONS, "tools", "tests", "vendor/veyra.lock.json")
    files = {}
    with tarfile.open(fileobj=io.BytesIO(payload)) as archive:
        vendor = json.load(archive.extractfile("vendor/veyra.lock.json"))
        language = json.loads((ROOT / "language.lock.json").read_text())
        require(vendor["files"]["compiler/veyrac.wasm"] == language["wasmSha256"],
                "Review the compiler mismatch before updating the engine.")
        for item in archive:
            if item.isdir() or not selected(item.name):
                continue
            require(item.isfile(), "Unexpected engine input " + item.name)
            data = relocate(item.name, archive.extractfile(item).read())
            files[item.name] = digest(item.name, data)
    return sha, files


def match(files, expected):
    different = [name for name in sorted(files.keys() | expected.keys())
                 if files.get(name) != expected.get(name)]
    require(not different, "Engine source differences: " + ", ".join(different))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--from", type=Path, dest="checkout")
    parser.add_argument("--pin", action="store_true")
    args = parser.parse_args()
    require(not args.pin or args.checkout, "Use --pin with --from PATH")
    local = sources()
    if args.checkout:
        sha, records = upstream(args.checkout, args.pin)
        match(local, records)
        if args.pin:
            LOCK.write_text(json.dumps({"repository": UPSTREAM, "revision": sha, "files": local},
                                       indent=2) + "\n")
    locked = json.loads(LOCK.read_text())
    require(locked["repository"] == UPSTREAM, "Wrong engine repository")
    require(re.fullmatch(r"[a-f0-9]{40}", locked["revision"]), "Bad engine revision.")
    match(local, locked["files"])
    print("Veyra Engine", locked["revision"][:12], len(local), "reviewed files")


if __name__ == "__main__":
    main()
