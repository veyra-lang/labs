"""Audit only publishable paths in the Veyra repository, not user configuration."""
from contextlib import nullcontext
import base64
import hashlib
import gzip
import io
import json
from pathlib import Path, PurePosixPath
import re
import sys
import tarfile
import zipfile

root = Path(__file__).resolve().parents[1]
roots = "bench brand compiler docs editor examples gallery game manual packages results src tests tools web".split()
top = "Makefile build-windows.cmd language.lock.json engine.lock.json RELEASING.md .gitignore .gitattributes package.json package-lock.json README.md SECURITY.md LICENSE THIRD_PARTY.md CONTRIBUTING.md".split()
def publishable_files(folder):
    # A complete checkout may itself live under .tmp or node_modules.
    # Only skip build directories inside this particular checkout.
    for path in (root / folder).rglob("*"):
        if not set(path.relative_to(root).parts) & {"__pycache__", "node_modules", ".tmp"}:
            yield path


paths = [root / name for name in top] + [path for folder in roots for path in publishable_files(folder)]
required = {"compiler/veyrac.wasm", "src/index.mjs", "docs/index.html",
            "docs/downloads/benchmark-inputs.zip", "docs/d/maze/index.html", "tools/check-distribution.py"}
missing = required.difference(path.relative_to(root).as_posix() for path in paths)
if missing:
    raise SystemExit("Distribution inputs missed by the scanner: " + ", ".join(sorted(missing)))
errors, inspected = [], 0
secret = re.compile(rb"(?i)(?:_authToken\s*=|BEGIN (?:OPENSSH |RSA |EC |DSA )?PRIVATE KEY|npm_[a-z0-9]{34,}|gh[pousr]_[a-z0-9]{30,}|github_pat_[a-zA-Z0-9_]{40,}|(?-i:\b(?:AKIA|ASIA)[A-Z0-9]{16}\b)|sk-(?:proj-)?[a-z0-9_\-]{36,}|xox[baprs]-[a-z0-9\-]{18,})")
personal = re.compile(rb"(?i)(?:/(?:Users|home)/(?!runner/)[a-z0-9._\-]+/|/(?:private/)?(?:tmp|var/folders)/[a-z0-9._\-]+/|\.(?:corp|intranet)\b)")
def issue(name, reason):
    errors.append((name, reason))

source_templates = {
    "game/index.html": [b"/*CODE*/"],
    "gallery/shell.html": [b"/*JS*/"],
    "web/relay/meet/screen.html": [],
    "web/relay/rpc/screen.html": [],
}

def verified_source_template(name, data):
    """Check editable source templates separately from the executable pages."""
    archive, marker, member = name.partition("!")
    if archive == "docs/arcade/fizz-riot.zip" and member == "web/arcade/screen.html":
        expected = root / member
        if expected.is_symlink() or data != expected.read_bytes():
            issue(name, "Arcade template differs from source")
        scripts = re.findall(rb"<script\b[^>]*>.*?</script\s*>", data, re.I | re.S)
        if scripts != [b"<script>/*APP*/</script>",
                       b'<script type="text/plain" id="licenses">/*LICENSES*/</script>'] or \
                re.search(rb"\son[a-z]+\s*=|javascript\s*:", data, re.I):
            issue(name, "Unexpected active content in the Arcade source template")
        return True
    if not marker or not re.fullmatch(r"docs/projects/[a-z0-9-]+\.zip", archive):
        return False
    if member not in source_templates:
        return False
    expected = root / member
    scripts = re.findall(rb"<script\b[^>]*>(.*?)</script\s*>", data, re.I | re.S)
    if expected.is_symlink() or data != expected.read_bytes():
        issue(name, "Template differs from its checked-in source")
    if scripts != source_templates[member] or re.search(rb"<script(?!>)|\son[a-z]+\s*=|javascript\s*:", data, re.I):
        issue(name, "Expected inert source with only the documented script placeholder")
    return True

def inspect(name, data, depth=0):
    global inspected
    inspected += 1
    # The downloadable research bundle adds a transport envelope around
    # already archived trials. Compare its historical archives with the
    # reviewed originals, then enforce the same limits on both trees.
    envelope = "docs/downloads/benchmark-inputs.zip!"
    bundled = name.startswith(envelope)
    if bundled and depth == 1 and name.endswith(".zip"):
        source = root / name[len(envelope):]
        if not source.resolve().is_relative_to(root / 'bench') or not source.is_file() or source.read_bytes() != data:
            return issue(name, "Unexpected embedded benchmark archive")
    if len(data) > 40 * 1024 * 1024 or depth > 3 + int(bundled):
        return issue(name, "Size or nesting requires review")
    if secret.search(data):
        issue(name, "Review suspected credential")
    # TypeScript's bundled Intl declarations cite ISO 4217 twice. Their exact
    # public URL includes /home/ and is neither a path nor a build machine.
    scan = data
    if name == "docs/lab/ts-check.js":
        scan = data.replace(b"http://www.currency-iso.org/en/" + b"home/tables/table-a1.html", b"")
    if personal.search(scan):
        issue(name, "Review private path or internal hostname")
    if name.endswith(".html.gz"):
        with gzip.GzipFile(fileobj=io.BytesIO(data)) as file:
            body = file.read(40*1024*1024+1)
        inspect(name.removesuffix(".gz"), body, depth + 1)
    if name.endswith((".zip", ".vsix")):
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            seen = set()
            for item in archive.infolist():
                key = item.filename
                if key in seen or PurePosixPath(key).is_absolute() or ".." in PurePosixPath(key).parts:
                    issue(name, "Unexpected archive member")
                seen.add(key)
                if (item.external_attr >> 16) & 0o170000 == 0o120000:
                    issue(name, "Symlink in archive")
                if item.file_size > 40 * 1024 * 1024:
                    issue(name, "Oversized archive member")
                elif not item.is_dir():
                    inspect(name + "!" + key, archive.read(item), depth + 1)
    if name.endswith(".tgz"):
        with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as archive:
            for item in archive:
                if not item.isfile() or not item.name.startswith("package/") or ".." in PurePosixPath(item.name).parts:
                    issue(name, "Unexpected tar member")
                    continue
                if item.size > 40 * 1024 * 1024:
                    issue(name, "Oversized tar member")
                    continue
                inspect(name + "!" + item.name, archive.extractfile(item).read(), depth + 1)
    if name.startswith("docs/") and name.endswith(".html"):
        if verified_source_template(name, data):
            return
        meta = re.search(rb'<meta http-equiv="Content-Security-Policy" content="([^"]+)">', data)
        if not meta or b"'unsafe-eval'" in meta[1] or b"script-src-attr 'none'" not in meta[1]:
            return issue(name, "Missing script restrictions")
        for found in re.finditer(rb"<script\b([^>]*)>(.*?)</script\s*>", data, re.I | re.S):
            attrs, text = found.groups()
            if found.start() < meta.start():
                issue(name, "Program placed before the policy")
            if b'src=' in attrs or b'type="text/plain"' in attrs:
                continue
            digest = base64.b64encode(hashlib.sha256(text.replace(b"\r\n", b"\n").replace(b"\r", b"\n")).digest())
            if b"'sha256-"+digest+b"'" not in meta[1]:
                issue(name, "Inline script digest does not match the policy")

for file in paths:
    if file.is_dir() and not file.is_symlink():
        continue
    short = file.relative_to(root).as_posix()
    if not file.is_file() or file.is_symlink():
        issue(short, "Missing or nonregular path")
        continue
    if any(v.startswith(".") and v not in (".gitignore", ".gitattributes", ".nojekyll") for v in PurePosixPath(short).parts) or file.suffix in {".pem", ".key", ".pfx", ".log", ".p12"}:
        issue(short, "Unexpected resource name")
        continue
    inspect(short, file.read_bytes())
kit = root / "docs" / "downloads"
version = json.loads((root / "package.json").read_text())["version"]
release = json.loads((root / "tools" / "npm" / "release.json").read_text())
# Modern releases use npm by name. Inspect local publication inputs and keep
# testing the three historical URLs that are still used in old lockfiles.
current = root / "dist/npm/manifest.json"
if not current.is_file():
    issue(current.name, "Missing current distribution manifest")
listed = set()
for path in [*sorted(kit.glob("veyra-*-manifest.json")), current]:
    if not path.is_file():
        continue
    local = path == current
    edition = path.name.removesuffix("-manifest.json")
    manifest = json.loads(path.read_text())
    names = {p["name"] for p in manifest}
    initial = ["veyra", "typescript", "vite", "tools", "net", "react"]
    expected_members = initial if edition in ("veyra-0.1.1","veyra-0.1.2","veyra-0.1.3") else release.get("past",{}).get(edition, release["members"])
    if names != {"@veyra-lang/" + p for p in expected_members} or len(manifest) != len(expected_members):
        issue(path.name, "Incorrect package list")
    if not local and not (edition in ("veyra-0.1.1","veyra-0.1.2","veyra-0.1.3") or edition in release.get("past",{})):
        issue(path.name, "New packages must be published through npm")
    bundle = kit / (edition + "-packages.zip")
    digest = None if local else (kit / (edition + "-SHA256SUMS.txt")).read_text()
    expected = []
    with (nullcontext(None) if local else zipfile.ZipFile(bundle)) as archive:
        if archive and archive.read("manifest.json") != path.read_bytes():
            issue(bundle.name, "Embedded manifest differs from public manifest")
        for item in manifest:
            name = item["name"].split("/")[-1]
            filename = item["archive"]
            if filename != "veyra-lang-" + name + "-" + item["version"] + ".tgz" or Path(filename).name != filename:
                issue(path.name, "Unexpected package archive path")
                continue
            if not local:
                listed.add(filename)
            raw = (path.parent / filename).read_bytes()
            if local:
                inspect("dist/npm/" + filename, raw)
            expected.append(hashlib.sha256(raw).hexdigest() + "  " + filename)
            if archive and raw != archive.read(filename):
                issue(filename, "Bundled and individual packages do not match")
            if item["integrity"] != "sha512-" + base64.b64encode(hashlib.sha512(raw).digest()).decode():
                issue(filename, "Distribution digest mismatch")
            if current == path and item["version"] != release["packages"].get(name, version):
                issue(filename, "Wrong package version for this kit")
            with tarfile.open(fileobj=io.BytesIO(raw)) as package:
                meta = json.loads(package.extractfile("package/package.json").read())
                if (meta["name"], meta["version"]) != (item["name"], item["version"]):
                    issue(filename, "Incorrect embedded package identity")
                source = root if name == "veyra" else root / "packages" / name
                if sorted("package/" + f for f in item["files"]) != sorted(package.getnames()):
                    issue(filename, "Published file list differs from manifest")
                if current != path:
                    continue
                for part in package:
                    key = part.name.removeprefix("package/")
                    if key == "package.json":
                        continue
                    target = root / "LICENSE" if key == "LICENSE" else source / key
                    if name == "veyra" and key == "README.md":
                        target = root / "tools/npm/README.md"
                    if target.is_file() and target.read_bytes() != package.extractfile(part).read():
                        issue(item["name"] + "/" + key, "Published bytes differ from source")
                    elif not target.is_file() and not (name == "tools" and key.endswith(".d.mts")):
                        issue(item["name"] + "/" + key, "Missing source file")
        if local:
            continue
        expected.append(hashlib.sha256(bundle.read_bytes()).hexdigest() + "  " + bundle.name)
        if expected != digest.splitlines():
            issue(path.name, "Release checksums differ from the public files")
for package in kit.glob("*.tgz"):
    if package.name not in listed:
        issue(package.name, "Unlisted npm package")
print(f"{inspected} files and archive entries inspected, {len(errors)} findings")
for file, reason in errors:
    print(file, reason)
if errors:
    sys.exit(1)
